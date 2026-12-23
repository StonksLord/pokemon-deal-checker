"""End-to-end price checks against RECORDED FIXTURES (tests/fixtures/README.md).

Expected numbers are recomputed here from the fixture values, so the tests check the
maths path rather than copying the code's own output.
"""

from datetime import UTC, datetime, timedelta
from decimal import ROUND_HALF_UP, Decimal as D

import httpx

from app.api.schemas import PriceCheckRequest
from app.services.price_check import MARKET_NOTE, run_price_check
from tests.conftest import NOW, derived

USD_MYR, USD_AUD, EUR_AUD, EUR_MYR = D("4.1801"), D("1.5417"), D("1.6493"), D("4.4721")


def req(**kw) -> PriceCheckRequest:
    base = dict(product_type="raw", language="en", tcgdex_id="me02-125", condition="NM",
                asking_price="1800", price_basis="total", currency="MYR")
    return PriceCheckRequest(**(base | kw))


def m2(x: D) -> str:
    return str(x.quantize(D("0.01"), rounding=ROUND_HALF_UP))


# ---------- English raw ----------

def test_en_raw_myr_full_result(make_deps):
    r = run_price_check(req(), make_deps())
    assert r["status"] == "priced"
    market = D("521.01") * USD_MYR
    pct = (market - D("1800")) / market * 100
    assert r["verdict"]["deal_pct"] == str(pct)
    assert r["verdict"]["code"] == "good_deal"  # ~17.3%
    assert r["verdict"]["cutoffs"] == {"suspicious_min": "40", "good_min": "10", "overpriced_max": "-10"}
    assert r["market_price"]["unit"] == m2(market)
    assert r["total_cost"]["total"] == "1800.00"
    assert r["exchange_rate"] == {"from": "USD", "to": "MYR", "rate": "4.1801", "date": "2026-12-23",
                                  "source": "Frankfurter"}
    assert r["price_source"]["field"] == "pricing.tcgplayer.holofoil.marketPrice"
    assert r["price_source"]["updated_at"].startswith("2026-12-22T09:54")
    assert r["item"]["name"] == "Mega Charizard X ex" and r["item"]["number"] == "125"
    assert r["item"]["image_url"].endswith("/me02/125/high.webp")
    assert r["confidence"]["level"] == "high"
    assert MARKET_NOTE in r["notes"]
    # TCGdex price is general, so the result must say so even for NM
    assert any("general market price" in n for n in r["notes"])


def test_en_raw_aud(make_deps):
    r = run_price_check(req(currency="AUD", asking_price="900"), make_deps())
    market = D("521.01") * USD_AUD
    assert r["market_price"]["unit"] == m2(market)
    assert r["currency"] == "AUD"
    assert r["verdict"]["code"] == "overpriced"  # 900 vs ~803 -> about -12%


def test_condition_unknown_assumes_nm_and_is_low(make_deps):
    r = run_price_check(req(condition="unknown"), make_deps())
    assert r["confidence"]["level"] == "low"
    assert "assumes Near Mint" in r["notes"][0]


def test_lp_card_gets_no_invented_discount(make_deps):
    nm = run_price_check(req(condition="NM"), make_deps())
    lp = run_price_check(req(condition="LP"), make_deps())
    assert lp["market_price"]["unit"] == nm["market_price"]["unit"]
    assert "No condition adjustment" in lp["notes"][0]


def test_shipping_and_fees_included(make_deps):
    r = run_price_check(req(asking_price="1700", shipping="50", extra_fees="50"), make_deps())
    assert r["total_cost"] == {"total": "1800.00", "asking_total": "1700.00", "shipping": "50.00",
                               "extra_fees": "50.00"}


def test_quantity_each_vs_total(make_deps):
    each = run_price_check(req(quantity=2, asking_price="900", price_basis="each"), make_deps())
    total = run_price_check(req(quantity=2, asking_price="1800", price_basis="total"), make_deps())
    assert each["total_cost"]["total"] == total["total_cost"]["total"] == "1800.00"
    market_total = D("521.01") * USD_MYR * 2
    assert each["market_price"]["total"] == m2(market_total)
    assert each["verdict"]["deal_pct"] == total["verdict"]["deal_pct"]


def test_cache_prevents_second_network_call(make_deps, net):
    run_price_check(req(), make_deps())
    n = len(net.calls)
    run_price_check(req(), make_deps())
    assert len(net.calls) == n  # TCGdex card and FX rate both served from the DB


def test_multiple_printings_asks_instead_of_guessing(make_deps, net):
    def add_reverse(d):  # DERIVED FIXTURE: give the card a second printing
        d["pricing"]["tcgplayer"]["reverse-holofoil"] = {"productId": 1, "marketPrice": 10}
    net.routes["api.tcgdex.net/v2/en/cards/me02-125"] = derived("tcgdex_en_me02-125.json", add_reverse)
    r = run_price_check(req(), make_deps())
    assert r["status"] == "needs_choice"
    assert [o["value"] for o in r["options"]] == ["holofoil", "reverse-holofoil"]
    picked = run_price_check(req(variant="holofoil"), make_deps())
    assert picked["status"] == "priced"


def test_missing_tcgplayer_price_falls_back_to_ppt(make_deps, net):
    def drop_market(d):  # DERIVED FIXTURE: TCGdex has the card but no market price
        d["pricing"]["tcgplayer"]["holofoil"]["marketPrice"] = None
    net.routes["api.tcgdex.net/v2/en/cards/me02-125"] = derived("tcgdex_en_me02-125.json", drop_market)
    r = run_price_check(req(), make_deps())
    assert r["status"] == "priced"
    assert r["price_source"]["field"] == "prices.market"
    assert r["market_price"]["unit_source"]["amount"] == "517.59"
    assert any("Used Pokemon Price Tracker instead" in n for n in r["notes"])


# ---------- Japanese raw ----------

def test_ja_raw_uses_cardmarket_avg_and_is_low(make_deps):
    r = run_price_check(req(language="ja", tcgdex_id="M2-110", currency="AUD", asking_price="550"), make_deps())
    assert r["market_price"]["unit"] == m2(D("376.85") * EUR_AUD)
    assert r["exchange_rate"]["from"] == "EUR"
    assert r["confidence"]["level"] == "low"
    assert "Japanese" in r["confidence"]["reason"]
    assert r["item"]["image_placeholder"] is True  # no image on TCGdex for this set yet


# ---------- Graded ----------

def graded(**kw):
    return req(product_type="graded", grading_company="PSA", grade="10", **kw)


def test_en_psa10_uses_smart_price_not_average(make_deps):
    r = run_price_check(graded(asking_price="4500"), make_deps())
    assert r["market_price"]["unit_source"]["amount"] == "1109.5"
    assert r["price_source"]["field"] == "ebay.salesByGrade.psa10.smartMarketPrice.price"
    assert r["confidence"]["level"] == "high"


def test_graded_uses_tcgplayer_id_from_tcgdex(make_deps, net):
    run_price_check(graded(asking_price="4500"), make_deps())
    ppt_calls = [c for c in net.calls if "pokemonpricetracker" in c.url.host]
    assert ppt_calls[0].url.params["tcgPlayerId"] == "662184"
    assert ppt_calls[0].url.params["includeEbay"] == "true"


def test_ja_psa8_low_volume_is_low(make_deps):
    r = run_price_check(req(product_type="graded", language="ja", tcgdex_id="M2-110", grading_company="PSA",
                            grade="8", currency="AUD", asking_price="400"), make_deps())
    assert r["status"] == "priced"
    assert r["confidence"]["level"] == "low"


def test_grade_with_no_sales_is_unpriceable(make_deps):
    r = run_price_check(req(product_type="graded", grading_company="SGC", grade="9", asking_price="100"),
                        make_deps())
    assert r["status"] == "unpriceable"
    assert "SGC 9" in r["reason"]


# ---------- Sealed ----------

def test_sealed_etb(make_deps):
    r = run_price_check(req(product_type="sealed", tcgdex_id=None, tcgplayer_id="704143",
                            currency="AUD", asking_price="170"), make_deps())
    assert r["item"]["name"] == "30th Celebration Elite Trainer Box"  # not the Case (709036)
    assert r["market_price"]["unit_source"]["amount"] == "121.49"
    # older of updatedAt / lastScrapedAt
    assert r["price_source"]["updated_at"].startswith("2026-12-22T12:13")


# ---------- Failures and staleness ----------

def test_price_older_than_30_days_is_unpriceable(make_deps):
    r = run_price_check(req(), make_deps(now=NOW + timedelta(days=40)))
    assert r["status"] == "unpriceable"
    assert "too old" in r["reason"]


def test_price_3_days_old_is_medium(make_deps):
    r = run_price_check(req(), make_deps(now=datetime(2026, 12, 25, 12, tzinfo=UTC)))
    assert r["confidence"]["level"] == "medium"


def test_source_down_with_no_cache_is_unpriceable(make_deps, net):
    net.routes["api.tcgdex.net/v2/en/cards/me02-125"] = httpx.ConnectTimeout("boom")
    r = run_price_check(req(), make_deps())
    assert r["status"] == "unpriceable"
    assert "TCGdex took too long" in r["reason"]


def test_source_down_serves_saved_copy_with_age(make_deps, net):
    run_price_check(req(), make_deps())  # fills the cache
    net.routes["api.tcgdex.net/v2/en/cards/me02-125"] = 503
    later = NOW + timedelta(hours=30)  # cache expired, refetch fails
    r = run_price_check(req(), make_deps(now=later))
    assert r["status"] == "priced"
    assert r["price_source"]["from_saved_copy"] is True
    assert any("Showing a saved copy" in n for n in r["notes"])


def test_ppt_out_of_credits_message(make_deps, net):
    net.routes["www.pokemonpricetracker.com/api/v2/cards?662184"] = 429
    r = run_price_check(graded(asking_price="4500"), make_deps())
    assert r["status"] == "unpriceable"
    assert "daily credits" in r["reason"]


def test_no_exchange_rate_is_unpriceable(make_deps, net):
    net.routes["api.frankfurter.dev/v2/rate/usd/myr"] = 500
    r = run_price_check(req(), make_deps())
    assert r["status"] == "unpriceable"
    assert "exchange rate" in r["reason"]


def test_unknown_card_is_unpriceable(make_deps):
    r = run_price_check(req(tcgdex_id="me02-999"), make_deps())
    assert r["status"] == "unpriceable"


def test_ids_recorded_from_tcgdex(make_deps, session):
    from sqlalchemy import select

    from app.db.models import SourceIdMap
    run_price_check(req(), make_deps())
    rows = {(r.source, r.source_id) for r in session.scalars(select(SourceIdMap))}
    assert ("tcgplayer", "662184") in rows and ("cardmarket", "857700") in rows


def test_result_says_what_was_priced(make_deps):
    # critique F2: a PSA 10 result must say PSA 10; a raw result its condition
    g = run_price_check(graded(asking_price="4500"), make_deps())
    assert g["item"]["priced_as"] == "PSA 10" and g["item"]["product_type"] == "graded"
    r = run_price_check(req(condition="LP"), make_deps())
    assert r["item"]["priced_as"] == "Lightly Played" and r["item"]["condition"] == "LP"
    u = run_price_check(req(condition="unknown"), make_deps())
    assert u["item"]["priced_as"] == "Condition not given"


def test_graded_results_carry_the_set_release_year(make_deps):
    # decision 28: the slab label starts with the year (TCGdex set releaseDate 2025-11-14)
    r = run_price_check(graded(asking_price="4500"), make_deps())
    assert r["item"]["release_year"] == "2025" and r["item"]["rarity"]
    assert r["item"]["set_code"] == "PFL"  # TCGdex abbreviation.official, as printed on the card
    raw = run_price_check(req(), make_deps())
    assert "release_year" not in raw["item"]  # only graded results need it


def test_missing_set_details_only_drop_the_year(make_deps, net):
    net.routes["api.tcgdex.net/v2/en/sets/me02"] = 503
    r = run_price_check(graded(asking_price="4500"), make_deps())
    assert r["status"] == "priced" and r["item"]["release_year"] is None and r["item"]["set_code"] is None
