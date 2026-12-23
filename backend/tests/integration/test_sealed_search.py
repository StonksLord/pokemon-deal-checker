"""Sealed product search, against RECORDED FIXTURES (tests/fixtures/README.md)."""

import pytest

from app.api.schemas import PriceCheckRequest
from app.providers.ppt import PPTClient
from app.services.price_check import run_price_check
from app.services.sealed_search import normalise_query, search_sealed


def test_abbreviations_expanded():
    assert normalise_query("phantasmal flames ETB") == "phantasmal flames Elite Trainer Box"
    assert normalise_query("30th  celebration bb") == "30th celebration Booster Box"


def test_search_lists_products_and_explains_cost_and_truncation(make_deps):
    r = search_sealed(make_deps(), "en", "Phantasmal Flames")
    assert len(r.candidates) == 10
    assert r.candidates[-1].tcgplayer_id == "654135"
    assert "used 10 of your 100" in r.notes[0]
    assert "23 products match" in r.notes[1]


def test_repeat_search_is_free(make_deps, net):
    search_sealed(make_deps(), "en", "Phantasmal Flames")
    n = len(net.calls)
    r = search_sealed(make_deps(), "en", "Phantasmal Flames")
    assert len(net.calls) == n
    assert not any("used 10" in x for x in r.notes)


def test_price_check_after_pick_costs_no_credits(make_deps, net):
    search_sealed(make_deps(), "en", "Phantasmal Flames")
    n = len(net.calls)
    req = PriceCheckRequest(product_type="sealed", language="en", tcgplayer_id="654135",
                            asking_price="900", price_basis="total", currency="MYR")
    r = run_price_check(req, make_deps())
    assert r["status"] == "priced"
    assert r["item"]["name"] == "Phantasmal Flames Pokemon Center Elite Trainer Box (Exclusive)"
    assert r["market_price"]["unit_source"]["amount"] == "225.9208"
    ppt_calls = [c for c in net.calls[n:] if "pokemonpricetracker" in c.url.host]
    assert ppt_calls == []


def test_no_results(make_deps, net):
    net.routes["www.pokemonpricetracker.com/api/v2/sealed-products?language=english&limit=10&search=zzz zzz"] = \
        '{"data": [], "metadata": {"total": 0}}'
    r = search_sealed(make_deps(), "en", "zzz zzz")
    assert r.candidates == [] and any("No sealed product found" in x for x in r.notes)


def test_out_of_credits(make_deps, net):
    net.routes["www.pokemonpricetracker.com/api/v2/sealed-products?language=english&limit=10&search=Phantasmal Flames"] = 429
    r = search_sealed(make_deps(), "en", "Phantasmal Flames")
    assert r.candidates == [] and "daily credits" in r.notes[0]


@pytest.mark.parametrize("limit", [0, 11, "10"])
def test_client_refuses_bad_limits(net, limit):
    client = PPTClient(net.client(), "k")
    with pytest.raises(ValueError):
        client._get("/sealed-products", {"search": "x", "limit": limit}, max_limit=10)
