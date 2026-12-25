"""Shared test setup: in-memory DB and a fake HTTP transport serving recorded fixtures.

FIXTURES ARE RECORDED TEST DATA (see tests/fixtures/README.md), not live prices.
"""

import json
from collections.abc import Callable
from datetime import UTC, datetime
from pathlib import Path

import httpx
import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from app.config import Settings
from app.core.verdict import default_config
from app.db.models import Base
from app.providers.frankfurter import FrankfurterClient
from app.providers.ppt import PPTClient
from app.providers.tcgdex import TCGdexClient
from app.services.price_check import Deps

FIX = Path(__file__).parent / "fixtures" / "recorded_2026-12-23"
NOW = datetime(2026, 12, 23, 12, 0, tzinfo=UTC)  # the day the fixtures were recorded


def fixture_text(name: str) -> str:
    return (FIX / name).read_text()


def default_routes() -> dict[str, str]:
    """(host + path [+ ?tcgPlayerId]) -> fixture body."""
    return {
        "api.tcgdex.net/v2/en/cards/me02-125": fixture_text("tcgdex_en_me02-125.json"),
        "api.tcgdex.net/v2/ja/cards/M2-110": fixture_text("tcgdex_ja_M2-110.json"),
        "api.tcgdex.net/v2/en/cards/me04-116": fixture_text("tcgdex_en_me04-116.json"),
        "www.pokemonpricetracker.com/api/v2/cards?662184": fixture_text("ppt_probe_1.json"),
        "www.pokemonpricetracker.com/api/v2/cards?655886": fixture_text("ppt_probe_2.json"),
        "www.pokemonpricetracker.com/api/v2/sealed-products?704143": fixture_text("ppt_probe_3.json"),
        "api.frankfurter.dev/v2/rate/usd/myr": fixture_text("frankfurter_usd_myr.json"),
        "api.frankfurter.dev/v2/rate/usd/aud": fixture_text("frankfurter_usd_aud.json"),
        "api.frankfurter.dev/v2/rate/eur/myr": fixture_text("frankfurter_eur_myr.json"),
        "api.frankfurter.dev/v2/rate/eur/aud": fixture_text("frankfurter_eur_aud.json"),
        # card search (recorded 2026-12-23)
        "api.tcgdex.net/v2/en/sets": fixture_text("tcgdex_en_sets.json"),
        "api.tcgdex.net/v2/ja/sets": fixture_text("tcgdex_ja_sets.json"),
        "api.tcgdex.net/v2/en/sets?abbreviation.official=eq:CRI": fixture_text("tcgdex_en_sets_abbr_CRI.json"),
        "api.tcgdex.net/v2/en/sets/me04": fixture_text("tcgdex_en_set_me04.json"),
        "api.tcgdex.net/v2/en/sets/me02": fixture_text("tcgdex_en_set_me02.json"),
        "api.tcgdex.net/v2/ja/sets/M2": fixture_text("tcgdex_ja_set_M2.json"),
        "api.tcgdex.net/v2/en/cards?name=mega greninja ex": fixture_text("tcgdex_en_search_mega_greninja_ex.json"),
        "api.tcgdex.net/v2/en/cards?name=mega greninja ex&rarity=eq:Special illustration rare":
            fixture_text("tcgdex_en_search_mega_greninja_ex_SIR.json"),
        "api.tcgdex.net/v2/en/series/tcgp": fixture_text("tcgdex_en_series_tcgp.json"),
        "api.tcgdex.net/v2/en/cards?name=greninja": fixture_text("tcgdex_en_search_greninja.json"),
        "api.tcgdex.net/v2/en/cards?name=greninja&rarity=eq:Special illustration rare":
            fixture_text("tcgdex_en_search_greninja_SIR.json"),
        "api.tcgdex.net/v2/en/cards?name=charizard": fixture_text("tcgdex_en_search_charizard.json"),
        "api.tcgdex.net/v2/en/cards?name=moltres": fixture_text("tcgdex_en_search_moltres.json"),
        "api.tcgdex.net/v2/en/cards?name=articuno": fixture_text("tcgdex_en_search_articuno.json"),
        "api.tcgdex.net/v2/en/cards?name=charizard ex": fixture_text("tcgdex_en_search_charizard_ex.json"),
        # Stage 3 evaluation lookup fixes (recorded 2026-12-23)
        "raw.githubusercontent.com/PokeAPI/pokeapi/master/data/v2/csv/pokemon_species_names.csv":
            fixture_text("pokeapi_pokemon_species_names.csv"),
        "api.tcgdex.net/v2/ja/cards?name=リザードン": fixture_text("tcgdex_ja_search_charizard_katakana.json"),
        "api.tcgdex.net/v2/en/cards?name=magikarp": fixture_text("tcgdex_en_search_magikarp.json"),
        "api.tcgdex.net/v2/en/cards?name=magikarp&rarity=eq:Illustration rare": fixture_text("tcgdex_en_search_magikarp_IR.json"),
        "api.tcgdex.net/v2/en/sets?abbreviation.official=eq:CRZ": fixture_text("tcgdex_en_sets_abbr_CRZ.json"),
        "api.tcgdex.net/v2/en/sets?abbreviation.official=eq:30C": fixture_text("tcgdex_en_sets_abbr_30C.json"),
        "api.tcgdex.net/v2/en/sets/swsh12.5": fixture_text("tcgdex_en_set_swsh12.5.json"),
        "api.tcgdex.net/v2/en/sets/swsh12.5gg": fixture_text("tcgdex_en_set_swsh12.5gg.json"),
        "api.tcgdex.net/v2/en/sets/30th": fixture_text("tcgdex_en_set_30th.json"),
        "api.tcgdex.net/v2/en/sets/30th-c": fixture_text("tcgdex_en_set_30th-c.json"),
        "api.tcgdex.net/v2/en/sets/smp": fixture_text("tcgdex_en_set_smp.json"),
        "api.tcgdex.net/v2/en/sets/sv02": fixture_text("tcgdex_en_set_sv02.json"),
        "api.tcgdex.net/v2/ja/sets/ADV4": fixture_text("tcgdex_ja_set_ADV4.json"),
        "api.tcgdex.net/v2/ja/sets/XY2": fixture_text("tcgdex_ja_set_XY2.json"),
        "api.tcgdex.net/v2/ja/sets/XY9": fixture_text("tcgdex_ja_set_XY9.json"),
        "api.tcgdex.net/v2/ja/sets/M3": fixture_text("tcgdex_ja_set_M3.json"),
        "api.tcgdex.net/v2/ja/sets/MC": fixture_text("tcgdex_ja_set_MC.json"),
        "www.pokemonpricetracker.com/api/v2/sets?language=japanese&limit=200&offset=0":
            fixture_text("ppt_sets_japanese.json"),
        "www.pokemonpricetracker.com/api/v2/sets?language=japanese&limit=200&offset=200":
            fixture_text("ppt_sets_japanese_offset200.json"),
        "www.pokemonpricetracker.com/api/v2/sets?language=japanese&limit=200&offset=400":
            fixture_text("ppt_sets_japanese_offset400.json"),
        "www.pokemonpricetracker.com/api/v2/sealed-products?language=english&limit=10&search=Phantasmal Flames":
            fixture_text("ppt_sealed_search_phantasmal_flames.json"),
    }


class FakeNet:
    """Fake HTTP layer. `routes` values may be a body string, an int status, or an exception."""

    def __init__(self):
        self.routes: dict[str, object] = default_routes()
        self.calls: list[httpx.Request] = []

    def key(self, req: httpx.Request) -> str:
        k = f"{req.url.host}{req.url.path}"
        tid = req.url.params.get("tcgPlayerId")
        if tid:
            return f"{k}?{tid}"
        if req.url.params:
            return k + "?" + "&".join(f"{a}={b}" for a, b in sorted(req.url.params.multi_items()))
        return k

    def handler(self, req: httpx.Request) -> httpx.Response:
        self.calls.append(req)
        if "pokemonpricetracker" in req.url.host:
            # PPT bills on limit: lookups must use 1; only sealed name searches may go up to 10.
            # (sets cost 1 credit per request whatever the limit, per PPT docs)
            max_limit = 200 if req.url.path.endswith("/sets") else 10 if "search" in req.url.params else 1
            assert 1 <= int(req.url.params.get("limit", "0")) <= max_limit, "PPT limit too high"
        target = self.routes.get(self.key(req))
        if target is None:
            return httpx.Response(404, text="{}")
        if isinstance(target, Exception):
            raise target
        if isinstance(target, int):
            return httpx.Response(target, text="{}")
        return httpx.Response(200, text=target)

    def client(self) -> httpx.Client:
        return httpx.Client(transport=httpx.MockTransport(self.handler))


@pytest.fixture
def session() -> Session:
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    Base.metadata.create_all(engine)
    with sessionmaker(engine, expire_on_commit=False)() as s:
        yield s


@pytest.fixture
def net() -> FakeNet:
    return FakeNet()


@pytest.fixture
def make_deps(session, net) -> Callable[..., Deps]:
    def _make(now: datetime = NOW) -> Deps:
        http = net.client()
        return Deps(
            session=session, tcgdex=TCGdexClient(http), ppt=PPTClient(http, "test-key"),
            fx=FrankfurterClient(http), settings=Settings(_env_file=None), cfg=default_config(), now=now,
        )
    return _make


def derived(name: str, mutate: Callable[[dict], None]) -> str:
    """DERIVED FIXTURE: a recorded fixture changed in code for one test."""
    data = json.loads(fixture_text(name))
    mutate(data)
    return json.dumps(data)
