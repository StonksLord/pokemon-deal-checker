"""Card lookup by printed code or by name, against RECORDED FIXTURES (tests/fixtures/README.md)."""

import pytest

from app.services.card_search import parse_code, search_cards


@pytest.mark.parametrize("q, expected", [
    ("CRI EN 116/086", ("CRI", "116", "086")),
    ("cri 116/086", ("cri", "116", "086")),
    ("CRI EN 116 / 086", ("CRI", "116", "086")),
    ("116/086 CRI EN", ("CRI", "116", "086")),
    ("M2 110/080", ("M2", "110", "080")),
    ("SVP EN TG05/TG30", ("SVP", "TG05", "TG30")),
    ("mega greninja ex SIR", None),
    ("mega charizard x ex 125", None),
])
def test_parse_code(q, expected):
    assert parse_code(q) == expected


def ids(r):
    return [c.tcgdex_id for c in r.candidates]


def test_owner_example_code(make_deps):
    r = search_cards(make_deps(), "en", "CRI EN 116/086")
    assert ids(r) == ["me04-116"]
    c = r.candidates[0]
    assert (c.name, c.set_name, c.number) == ("Mega Greninja ex", "Chaos Rising", "116")
    assert c.image_url.endswith("/me04/116/high.webp")
    assert r.notes == []


def test_code_with_wrong_total_warns(make_deps):
    r = search_cards(make_deps(), "en", "CRI EN 116/099")
    assert ids(r) == ["me04-116"]
    assert "86 official cards" in r.notes[0]


def test_code_unknown_number(make_deps):
    r = search_cards(make_deps(), "en", "CRI EN 999/086")
    assert r.candidates == [] and "no card numbered 999" in r.notes[0]


def test_code_unknown_set(make_deps, net):
    net.routes["api.tcgdex.net/v2/en/sets?abbreviation.official=eq:XYZ"] = "[]"
    r = search_cards(make_deps(), "en", "XYZ EN 1/100")
    assert r.candidates == [] and "No English set has the code 'XYZ'" in r.notes[0]


def test_japanese_code_uses_set_id(make_deps):
    r = search_cards(make_deps(), "ja", "M2 110/080")
    assert ids(r) == ["M2-110"]
    assert r.candidates[0].image_url is None  # no image on TCGdex yet -> placeholder


def test_owner_example_name_with_rarity(make_deps):
    r = search_cards(make_deps(), "en", "mega greninja ex SIR")
    assert ids(r) == ["me04-116"]
    assert r.candidates[0].set_name == "Chaos Rising"


def test_name_without_rarity_lists_all_printings(make_deps):
    r = search_cards(make_deps(), "en", "mega greninja ex")
    assert len(r.candidates) == 5 and "me04-116" in ids(r)


def test_name_with_number_narrows(make_deps):
    r = search_cards(make_deps(), "en", "mega greninja ex 122")
    assert ids(r) == ["me04-122"]


def test_name_too_short(make_deps):
    r = search_cards(make_deps(), "en", "SIR")
    assert r.candidates == [] and "Type a card name" in r.notes[0]


def test_search_endpoint(make_deps):
    from fastapi.testclient import TestClient

    from app.api.price_check import get_deps
    from app.main import app
    app.dependency_overrides[get_deps] = lambda: make_deps()
    try:
        r = TestClient(app).get("/api/v1/cards/search", params={"q": "CRI EN 116/086", "language": "en"})
        assert r.status_code == 200
        assert r.json()["candidates"][0]["tcgdex_id"] == "me04-116"
    finally:
        app.dependency_overrides.clear()
