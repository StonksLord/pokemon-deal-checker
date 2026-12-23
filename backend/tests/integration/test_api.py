"""HTTP-level tests: validation, and the endpoint wired to fake providers (RECORDED FIXTURES)."""

import pytest
from fastapi.testclient import TestClient

from app.api.price_check import get_deps
from app.main import app

GOOD = {"product_type": "raw", "language": "en", "tcgdex_id": "me02-125", "condition": "NM",
        "asking_price": "1800", "price_basis": "total", "currency": "MYR"}


@pytest.fixture
def client(make_deps):
    app.dependency_overrides[get_deps] = lambda: make_deps()
    yield TestClient(app)
    app.dependency_overrides.clear()


def test_endpoint_prices_a_card(client):
    r = client.post("/api/v1/price-check", json=GOOD)
    assert r.status_code == 200
    assert r.json()["status"] == "priced"


@pytest.mark.parametrize("bad", [
    {"asking_price": 1800.5},          # float money rejected
    {"asking_price": "18.005"},        # more than 2 decimals
    {"asking_price": "-5"},
    {"currency": "USD"},               # only MYR and AUD
    {"quantity": 0},
    {"tcgdex_id": None},               # raw needs a card ID
    {"price_basis": None},             # never assume total vs each
    {"tcgdex_id": "../../etc"},        # ID pattern
])
def test_validation_rejects(client, bad):
    r = client.post("/api/v1/price-check", json=GOOD | bad)
    assert r.status_code == 422


def test_graded_requires_company_and_grade(client):
    r = client.post("/api/v1/price-check", json=GOOD | {"product_type": "graded"})
    assert r.status_code == 422


def test_health():
    assert TestClient(app).get("/api/v1/health").json() == {"status": "ok"}
