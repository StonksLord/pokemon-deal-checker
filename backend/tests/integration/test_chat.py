"""Chat flow with a FAKE AI (returns fixed readings) and RECORDED FIXTURES for the price data.
No real AI calls, no network, no credits."""

import json
from decimal import Decimal

import pytest
from sqlalchemy import select

from app.ai.client import AiError, Usage
from app.ai.schemas import Explanation, ExtractedDeal
from app.db.models import AiUsageLog
from app.services import chat

USAGE = Usage(model="gpt-6-luna", input_tokens=1000, cached_tokens=0, output_tokens=200, reasoning_tokens=50)


def reading(**kw) -> ExtractedDeal:
    base = dict(is_pokemon_tcg_listing=True, is_bundle_of_different_items=False, product_type="raw",
                card_or_product_name=None, set_name=None, set_code=None, card_number=None, rarity=None,
                language="unknown", variant=None, condition="unknown", grading_company=None, grade=None,
                cert_number=None, asking_price=None, currency_as_written=None, price_is_per_item=None,
                shipping_cost=None, quantity=None)
    return ExtractedDeal(**(base | kw))


class FakeAI:
    def __init__(self, extracted: ExtractedDeal, summary: str | None = None, checks=None, fail_explain=False):
        self.extracted, self.summary, self.checks, self.fail_explain = extracted, summary, checks, fail_explain
        self.explain_facts = None

    def extract(self, text):
        return self.extracted, USAGE

    def explain(self, facts):
        if self.fail_explain:
            raise AiError("down")
        self.explain_facts = facts
        s = self.summary if self.summary is not None else (
            "The price used is a general market price, not one for this condition, so treat it as a guide.")
        return Explanation(summary=s, checks_before_buying=self.checks or [
            "Ask for photos of the back.", "Check the corners.", "Pay with buyer protection."]), USAGE


GRENINJA = dict(set_code="CRI", card_number="116/086", language="en", condition="NM",
                asking_price="500", currency_as_written="RM", card_or_product_name="Mega Greninja ex")


def last(check_out):
    return check_out["messages"][-1]


def run(make_deps, session, ai, text="listing"):
    d = make_deps()
    c = chat.start_check(d, ai, text)
    return d, c, chat.check_out(session, c)


def test_full_listing_goes_straight_to_result(make_deps, session):
    ai = FakeAI(reading(**GRENINJA))
    _, c, out = run(make_deps, session, ai, "Mega greninja ex SIR CRI EN 116/086 NM RM500")
    assert out["status"] == "priced" and out["pending"] is None
    res = last(out)["payload"]
    assert res["item"]["name"] == "Mega Greninja ex" and res["currency"] == "MYR"
    assert res["explanation"]["written_by_ai"] is True
    assert len(res["checks_before_buying"]) == 3
    # the explanation was given backend numbers only
    assert ai.explain_facts["total_cost"] == "500.00"


def test_invented_number_in_explanation_is_replaced(make_deps, session):
    ai = FakeAI(reading(**GRENINJA), summary="Great deal, this card is worth RM999 easily.")
    _, _, out = run(make_deps, session, ai)
    exp = last(out)["payload"]["explanation"]
    assert exp["written_by_ai"] is False
    assert "999" not in exp["summary"]


def test_authenticity_claim_is_replaced(make_deps, session):
    ai = FakeAI(reading(**GRENINJA), summary="Fair price and the card looks authentic.",
                checks=["It is genuine.", "Looks real to me.", "Check corners."])
    _, _, out = run(make_deps, session, ai)
    res = last(out)["payload"]
    assert res["explanation"]["written_by_ai"] is False
    assert not any("genuine" in x or "real to me" in x for x in res["checks_before_buying"])


def test_explain_failure_still_gives_result(make_deps, session):
    _, _, out = run(make_deps, session, FakeAI(reading(**GRENINJA), fail_explain=True))
    assert out["status"] == "priced"
    assert last(out)["payload"]["explanation"]["written_by_ai"] is False


def test_bare_dollar_reads_as_aud_and_can_be_changed(make_deps, session):
    # Decision 29: a bare "$" uses the owner's default (AUD), shown as an answered question
    ai = FakeAI(reading(**(GRENINJA | {"currency_as_written": "$", "asking_price": "120"})))
    d, c, out = run(make_deps, session, ai)
    assert out["status"] == "priced" and last(out)["payload"]["currency"] == "AUD"
    q = next(m for m in out["messages"] if m["kind"] == "question")
    assert q["text"] == "The listing says \u201c$\u201d. Reading it as AUD."  # typographic quotes (F24)
    assert q["payload"]["field"] == "currency"
    # Change re-asks properly instead of applying the default again
    chat.change_answer(d, ai, c, "currency")
    out = chat.check_out(session, c)
    assert out["pending"]["field"] == "currency" and "Which currency is it?" in out["pending"]["question"]
    assert [o["value"] for o in out["pending"]["options"]] == ["MYR", "AUD"]
    chat.answer(d, ai, c, "MYR")
    out = chat.check_out(session, c)
    assert out["status"] == "priced" and last(out)["payload"]["currency"] == "MYR"


def test_bare_dollar_asks_when_no_default_is_set(make_deps, session):
    from dataclasses import replace

    from app.config import Settings
    d = replace(make_deps(), settings=Settings(_env_file=None, bare_dollar_currency=""))
    ai = FakeAI(reading(**(GRENINJA | {"currency_as_written": "$", "asking_price": "120"})))
    c = chat.start_check(d, ai, "listing")
    out = chat.check_out(session, c)
    assert out["pending"]["field"] == "currency" and "\u201c$\u201d" in out["pending"]["question"]


def test_other_language_cards_stop_clearly_before_any_lookup(make_deps, session, net):
    # owner: a Thai card must be handled, not mispriced as the English one
    ai = FakeAI(reading(**(GRENINJA | {"language": "other"})))
    _, _, out = run(make_deps, session, ai, "RGB MEW RED 30th Aniversary (Thai) $1,000")
    assert out["status"] == "unpriceable" and out["pending"] is None
    assert "other than English or Japanese" in last(out)["text"]
    assert not [r for r in net.calls if "tcgdex" in str(r.url) or "pokemonpricetracker" in str(r.url)]


def test_usd_is_stated_as_unsupported(make_deps, session):
    _, _, out = run(make_deps, session, FakeAI(reading(**(GRENINJA | {"currency_as_written": "US$"}))))
    assert out["status"] == "unpriceable" and "US dollars" in last(out)["text"]


def test_missing_price_asks_and_validates(make_deps, session):
    ai = FakeAI(reading(**(GRENINJA | {"asking_price": None})))
    d, c, out = run(make_deps, session, ai)
    assert out["pending"]["field"] == "asking_price"
    with pytest.raises(chat.AnswerError):
        chat.answer(d, ai, c, "cheap")
    chat.answer(d, ai, c, "450")
    assert chat.check_out(session, c)["status"] == "priced"


def test_unknown_condition_offers_not_sure_and_assumes_nm(make_deps, session):
    ai = FakeAI(reading(**(GRENINJA | {"condition": "unknown"})))
    d, c, out = run(make_deps, session, ai)
    assert out["pending"]["field"] == "condition"
    assert "unknown" in [o["value"] for o in out["pending"]["options"]]
    chat.answer(d, ai, c, "unknown")
    res = last(chat.check_out(session, c))["payload"]
    assert res["confidence"]["level"] == "low"
    assert "assumes Near Mint" in res["notes"][0]


def test_unknown_language_asks(make_deps, session):
    ai = FakeAI(reading(**(GRENINJA | {"language": "unknown"})))
    d, c, out = run(make_deps, session, ai)
    assert out["pending"]["field"] == "language"
    chat.answer(d, ai, c, "en")
    assert chat.check_out(session, c)["status"] == "priced"


def test_name_with_several_matches_shows_images_to_tap(make_deps, session):
    ai = FakeAI(reading(card_or_product_name="Mega Greninja ex", language="en", condition="NM",
                        asking_price="500", currency_as_written="RM"))
    d, c, out = run(make_deps, session, ai)
    assert out["pending"]["field"] == "tcgdex_id"
    opts = out["pending"]["options"]
    assert len(opts) == 5 and all("image_url" in o for o in opts)
    chat.answer(d, ai, c, "me04-116")
    assert chat.check_out(session, c)["status"] == "priced"


def test_name_plus_rarity_finds_one(make_deps, session):
    ai = FakeAI(reading(card_or_product_name="Mega Greninja ex", rarity="SIR", language="en", condition="NM",
                        asking_price="500", currency_as_written="RM"))
    _, _, out = run(make_deps, session, ai)
    assert out["status"] == "priced"


def test_japanese_by_english_set_name_and_number(make_deps, session):
    ai = FakeAI(reading(card_or_product_name="Mega Charizard X ex", set_name="Inferno X", card_number="110/080",
                        language="ja", condition="NM", asking_price="550", currency_as_written="A$"))
    _, _, out = run(make_deps, session, ai)
    assert out["status"] == "priced"
    assert last(out)["payload"]["item"]["tcgdex_id"] == "M2-110"


def test_japanese_english_name_without_set_offers_the_japanese_cards(make_deps, session):
    ai = FakeAI(reading(card_or_product_name="Mega Charizard X ex", language="ja", condition="NM",
                        asking_price="550", currency_as_written="A$"))
    d, c, out = run(make_deps, session, ai)
    # decision 30: the English name is translated, so the Japanese printings are offered to tap
    assert out["pending"]["field"] == "tcgdex_id"
    assert "M2-110" in [o["value"] for o in out["pending"]["options"]]
    chat.answer(d, ai, c, "M2-110")
    assert chat.check_out(session, c)["status"] == "priced"


def test_graded_asks_grade(make_deps, session):
    ai = FakeAI(reading(**(GRENINJA | {"product_type": "graded", "grading_company": "PSA", "set_code": None,
                                         "card_number": None, "card_or_product_name": None})))
    d, c, out = run(make_deps, session, ai)
    assert out["pending"]["field"] == "grade"


def test_bundle_is_refused_kindly(make_deps, session):
    _, _, out = run(make_deps, session, FakeAI(reading(is_bundle_of_different_items=True)))
    assert out["status"] == "rejected" and "one card or product" in last(out)["text"]


def test_not_pokemon(make_deps, session):
    _, _, out = run(make_deps, session, FakeAI(reading(is_pokemon_tcg_listing=False)))
    assert out["status"] == "rejected"


def test_junk_values_from_model_are_not_trusted(make_deps, session):
    x = reading(**(GRENINJA | {"asking_price": "free!!", "grade": "11", "quantity": 5000}))
    st = chat.state_from_extraction(x)
    assert st["asking_price"] is None and st["grade"] is None and st["quantity"] == 1


@pytest.mark.parametrize("raw, expected", [("130", "130"), ("1,200", "1200"), ("1.2k", "1200"), ("RM130", None)])
def test_money_cleaning(raw, expected):
    assert chat._clean_money(raw) == expected


def test_usage_logged_with_cost(make_deps, session):
    run(make_deps, session, FakeAI(reading(**GRENINJA)))
    rows = session.scalars(select(AiUsageLog)).all()
    assert [r.step for r in rows] == ["extract", "explain"]
    # 1000 in * 0.10/M + 200 out * 0.50/M = 0.0002
    assert rows[0].est_cost_usd == Decimal("0.0002")


def test_budget_exhausted_stops_reading(make_deps, session, monkeypatch):
    monkeypatch.setattr(chat, "budget_left", lambda s, n: False)
    _, _, out = run(make_deps, session, FakeAI(reading(**GRENINJA)))
    assert out["status"] == "error" and "budget" in last(out)["text"]


def test_missing_key_message(make_deps, session):
    d = make_deps()
    c = chat.start_check(d, None, "listing")
    assert "API key is missing" in last(chat.check_out(session, c))["text"]


def test_history_lists_checks(make_deps, session):
    run(make_deps, session, FakeAI(reading(**GRENINJA)))
    items = chat.list_checks(session)
    assert items[0]["title"] == "Mega Greninja ex" and items[0]["verdict"]
    card = items[0]["card"]
    assert card["name"] == "Mega Greninja ex" and card["number"] == "116"
    assert card["image_url"].endswith("/me04/116/high.webp") and card["verdict_code"]
    assert card["currency"] == "MYR" and card["total_cost"] == "500.00"  # F14: shown in the history list
    assert card["grading_company"] is None and card["grade"] is None  # raw: shown as a plain card


def test_history_has_no_card_for_unpriced_checks(make_deps, session):
    run(make_deps, session, FakeAI(reading(is_bundle_of_different_items=True)))
    assert chat.list_checks(session)[0]["card"] is None


def test_api_endpoints(make_deps):
    from fastapi.testclient import TestClient

    from app.api.checks import get_ai
    from app.api.price_check import get_deps
    from app.main import app
    ai = FakeAI(reading(**(GRENINJA | {"currency_as_written": None})))  # no currency written: asks
    app.dependency_overrides[get_deps] = lambda: make_deps()
    app.dependency_overrides[get_ai] = lambda: ai
    try:
        client = TestClient(app)
        r = client.post("/api/v1/checks", json={"text": "greninja SIR $120"}).json()
        assert r["pending"]["field"] == "currency"
        bad = client.post(f"/api/v1/checks/{r['id']}/answer", json={"value": "EUR"})
        assert bad.status_code == 422
        r2 = client.post(f"/api/v1/checks/{r['id']}/answer", json={"value": "MYR"}).json()
        assert r2["status"] == "priced"
        assert client.get(f"/api/v1/checks/{r['id']}").json()["status"] == "priced"
        assert client.get("/api/v1/checks").json()["checks"][0]["id"] == r["id"]
        assert client.get("/api/v1/checks/9999").status_code == 404
    finally:
        app.dependency_overrides.clear()


def test_set_name_without_number_narrows_to_that_set(make_deps, session):
    # owner's example: "zard ex 151 NM RM130 nego"
    ai = FakeAI(reading(card_or_product_name="Charizard ex", set_name="151", language="en", condition="NM",
                        asking_price="130", currency_as_written="RM"))
    _, _, out = run(make_deps, session, ai)
    assert out["pending"]["field"] == "tcgdex_id"
    assert [o["value"] for o in out["pending"]["options"]] == ["sv03.5-006", "sv03.5-183", "sv03.5-199"]


def test_pocket_cards_never_offered(make_deps):
    from app.services.card_search import search_cards
    r = search_cards(make_deps(), "en", "charizard ex")
    assert r.candidates and not any(c.tcgdex_id.startswith(("A1", "A2", "A3", "A4", "B1", "B2", "P-A"))
                                    for c in r.candidates)


def test_summary_repeating_the_headline_figures_is_replaced(make_deps, session):
    # F15: the market price / total / % are shown large above the summary; repeating them is noise.
    ai = FakeAI(reading(**GRENINJA), summary="You would pay MYR 500.00, which is close to the market.")
    _, _, out = run(make_deps, session, ai)
    exp = last(out)["payload"]["explanation"]
    assert exp["written_by_ai"] is False
    assert "500.00" not in exp["summary"] and "Confidence is" in exp["summary"]


def test_currency_symbols_in_summary_are_replaced(make_deps, session):
    # F22: one currency style (codes, not RM / A$ / $).
    ai = FakeAI(reading(**GRENINJA), summary="Shipping of RM15 is included in the cost.")
    _, _, out = run(make_deps, session, ai)
    assert last(out)["payload"]["explanation"]["written_by_ai"] is False


def test_reasoning_summary_is_kept(make_deps, session):
    ai = FakeAI(reading(**GRENINJA), summary="It is a general market price, not specific to Near Mint.")
    _, _, out = run(make_deps, session, ai)
    assert last(out)["payload"]["explanation"]["written_by_ai"] is True


# ---- owner's failed case (2026-12-23): "PSA 10 Moltres, Zaptos & Articuno - SM210 650aud" ----

def test_promo_number_with_letters_finds_the_exact_card(make_deps, session):
    from app.services.card_search import search_by_name
    r = search_by_name(make_deps(), "en", "Moltres, Zapdos & Articuno SM210")
    assert [c.tcgdex_id for c in r.candidates] == ["smp-SM210"]


def test_punctuation_and_word_order_dont_hide_the_card(make_deps, session):
    from app.services.card_search import search_by_name
    ids = [c.tcgdex_id for c in search_by_name(make_deps(), "en", "Moltres, Zapdos & Articuno").candidates]
    assert "smp-SM210" in ids and all("-" in i for i in ids)
    assert len(ids) == 4  # the four "Moltres & Zapdos & Articuno GX" printings, not every Moltres


def test_missing_middle_word_still_matches(make_deps, session):
    # owner's "mega charizard ex gold card": TCGdex calls it "Mega Charizard X ex"
    from app.services.card_search import search_by_name
    names = {c.name for c in search_by_name(make_deps(), "en", "mega charizard ex gold").candidates}
    assert "Mega Charizard X ex" in names and "Charizard ex" not in names


def test_card_not_in_list_can_be_typed_as_a_code(make_deps, session, net):
    from tests.conftest import derived
    ai = FakeAI(reading(card_or_product_name="Mega Greninja ex", language="en", condition="NM",
                        asking_price="500", currency_as_written="RM"))
    d, c, out = run(make_deps, session, ai)
    assert out["pending"]["field"] == "tcgdex_id" and out["pending"]["allow_text"] is True
    chat.answer(d, ai, c, "CRI EN 116/086")  # typed instead of tapping
    assert chat.check_out(session, c)["status"] == "priced"


def test_change_an_earlier_answer_reasks_it(make_deps, session):
    # F8: picked the wrong currency; change it without starting over
    ai = FakeAI(reading(**(GRENINJA | {"currency_as_written": None, "asking_price": "120"})))
    d, c, out = run(make_deps, session, ai)
    chat.answer(d, ai, c, "MYR")
    assert chat.check_out(session, c)["status"] == "priced"
    chat.change_answer(d, ai, c, "currency")
    out = chat.check_out(session, c)
    assert out["status"] == "awaiting_answer" and out["pending"]["field"] == "currency"
    chat.answer(d, ai, c, "AUD")
    out = chat.check_out(session, c)
    assert out["status"] == "priced" and last(out)["payload"]["currency"] == "AUD"


def test_cannot_change_a_field_that_was_never_asked(make_deps, session):
    d, c, _ = run(make_deps, session, FakeAI(reading(**GRENINJA)))
    with pytest.raises(chat.AnswerError):
        chat.change_answer(d, None, c, "currency")  # came from the listing, not asked


def test_usage_reports_percent_of_budget(make_deps, session):
    run(make_deps, session, FakeAI(reading(**GRENINJA)))
    u = chat.usage_today(session, make_deps().now)
    assert u["percent_used"] == 0  # 0.0004 of 0.15


# ---- Doherty threshold (2A): numbers first, AI explanation as a follow-up ----

class CountingAI(FakeAI):
    def __init__(self, *a, **kw):
        super().__init__(*a, **kw)
        self.explain_calls = 0

    def explain(self, facts):
        self.explain_calls += 1
        return super().explain(facts)


def test_deferred_result_arrives_without_waiting_for_the_ai(make_deps, session):
    ai = CountingAI(reading(**GRENINJA))
    d = make_deps()
    c = chat.start_check(d, ai, "listing", defer_explain=True)
    out = chat.check_out(session, c)
    res = last(out)["payload"]
    assert out["status"] == "priced" and ai.explain_calls == 0
    assert res["explanation"]["pending"] is True and res["explanation"]["summary"] is None
    assert len(res["checks_before_buying"]) >= 2  # sensible defaults until the AI's list arrives
    chat.explain_check(d, ai, c)
    res = last(chat.check_out(session, c))["payload"]
    assert ai.explain_calls == 1 and res["explanation"]["written_by_ai"] is True
    assert "pending" not in res["explanation"]
    chat.explain_check(d, ai, c)  # idempotent: no second AI call
    assert ai.explain_calls == 1


def test_deferred_explanation_still_guarded(make_deps, session):
    ai = FakeAI(reading(**GRENINJA), summary="Worth RM999, a steal.")
    d = make_deps()
    c = chat.start_check(d, ai, "listing", defer_explain=True)
    chat.explain_check(d, ai, c)
    exp = last(chat.check_out(session, c))["payload"]["explanation"]
    assert exp["written_by_ai"] is False and "999" not in exp["summary"]


def test_no_budget_means_template_inline_not_pending(make_deps, session, monkeypatch):
    ai = FakeAI(reading(**GRENINJA))
    d = make_deps()
    c = chat.start_check(d, ai, "listing", defer_explain=True)  # extraction happens with budget
    monkeypatch.setattr(chat, "budget_left", lambda s, n: False)
    # a fresh priced step with no budget gives the template straight away
    st = json.loads(c.state_json)
    st.pop("explain_facts", None)
    c.state_json = json.dumps(st)
    chat.advance(d, c, ai, defer_explain=True)
    exp = last(chat.check_out(session, c))["payload"]["explanation"]
    assert not exp.get("pending")


def test_explain_endpoint(make_deps):
    from fastapi.testclient import TestClient

    from app.api.checks import get_ai
    from app.api.price_check import get_deps
    from app.main import app
    ai = FakeAI(reading(**GRENINJA))
    app.dependency_overrides[get_deps] = lambda: make_deps()
    app.dependency_overrides[get_ai] = lambda: ai
    try:
        client = TestClient(app)
        r = client.post("/api/v1/checks", json={"text": "greninja"}).json()
        assert r["messages"][-1]["payload"]["explanation"]["pending"] is True
        r2 = client.post(f"/api/v1/checks/{r['id']}/explain").json()
        assert r2["messages"][-1]["payload"]["explanation"]["written_by_ai"] is True
    finally:
        app.dependency_overrides.clear()


def test_suspicious_results_lead_with_authenticity_checks():
    # critique F6
    from app.ai.guard import safe_checks
    out = safe_checks(["Ask for photos.", "Check corners.", "Pay safely."], "raw", "suspiciously_cheap")
    assert out[0].startswith("Compare the holo pattern") and "seller" in out[1] and len(out) <= 5
    assert safe_checks(["Ask for photos.", "Check corners."], "raw", "good_deal")[0] == "Ask for photos."


def test_lookalike_cards_show_rarity(make_deps, session, net):
    # critique F23: three "Charizard ex" in 151 are told apart by rarity
    from tests.conftest import derived
    for cid, rar in (("006", "Double rare"), ("183", "Illustration rare"), ("199", "Special illustration rare")):
        net.routes[f"api.tcgdex.net/v2/en/cards/sv03.5-{cid}"] = derived(
            "tcgdex_en_me04-116.json", lambda d, cid=cid, rar=rar: d.update({"id": f"sv03.5-{cid}", "rarity": rar}))
    ai = FakeAI(reading(card_or_product_name="Charizard ex", set_name="151", language="en", condition="NM",
                        asking_price="130", currency_as_written="RM"))
    _, _, out = run(make_deps, session, ai)
    labels = [o["label"] for o in out["pending"]["options"]]
    assert labels == ["Charizard ex · 151 #006 · RR", "Charizard ex · 151 #183 · IR", "Charizard ex · 151 #199 · SIR"]
