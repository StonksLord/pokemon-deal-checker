"""Find sealed products by name via Pokemon Price Tracker (TCGdex has no sealed products).

Credit cost: PPT bills on `limit`, so each NEW search costs settings.ppt_sealed_search_limit
credits. Searches are cached for 24 hours, and every product in the results is also cached
under its own ID, so the price check after the user picks one costs no extra credits.
"""

import json
import re
import tomllib
from dataclasses import dataclass, field
from datetime import timedelta
from functools import lru_cache
from pathlib import Path

from sqlalchemy import select

from app.core.money import loads_decimal
from app.db.models import ApiCache
from app.providers.base import ProviderError
from app.services.cache import cached_fetch
from app.services.price_check import Deps

ABBR_FILE = Path(__file__).resolve().parents[2] / "config" / "sealed_abbreviations.toml"


@lru_cache
def sealed_abbreviations() -> dict[str, str]:
    return {k.upper(): v for k, v in tomllib.loads(ABBR_FILE.read_text())["abbreviations"].items()}


def normalise_query(q: str) -> str:
    abbr = sealed_abbreviations()
    words = [abbr.get(w.upper(), w) for w in q.split()]
    return re.sub(r"\s+", " ", " ".join(words)).strip()


@dataclass
class SealedCandidate:
    tcgplayer_id: str
    name: str
    set_name: str | None


@dataclass
class SealedSearchResult:
    query_used: str
    candidates: list[SealedCandidate] = field(default_factory=list)
    notes: list[str] = field(default_factory=list)


def _seed_product_cache(d: Deps, language: str, product: dict, fetched_at) -> None:
    """Cache each product under its own ID so picking it needs no extra PPT call."""
    key = f"sealed:{language}:{product['tcgPlayerId']}"
    body = json.dumps({"data": [product]}, default=str)  # Decimal -> exact string
    row = d.session.scalar(select(ApiCache).where(ApiCache.source == "ppt", ApiCache.cache_key == key))
    if row is None:
        d.session.add(ApiCache(source="ppt", cache_key=key, body=body, fetched_at=fetched_at))
    elif row.fetched_at <= fetched_at:
        row.body, row.fetched_at = body, fetched_at


def search_sealed(d: Deps, language: str, q: str) -> SealedSearchResult:
    query = normalise_query(q)
    res = SealedSearchResult(query_used=query)
    if len(query) < 3:
        res.notes.append("Type the product name, e.g. phantasmal flames ETB or 30th celebration booster bundle.")
        return res
    limit = d.settings.ppt_sealed_search_limit
    try:
        c = cached_fetch(d.session, source="ppt", key=f"sealed-search:{language}:{query.lower()}:{limit}",
                         ttl=timedelta(hours=d.settings.price_cache_ttl_hours), now=d.now,
                         fetch=lambda: d.ppt.sealed_search_text(query, language, limit))
    except ProviderError as exc:
        res.notes.append(exc.user_message)
        return res

    payload = loads_decimal(c.text)
    products = payload.get("data") or []
    if c.from_network:
        res.notes.append(f"This search used {limit} of your 100 free daily Pokemon Price Tracker credits. "
                         "Searching the same thing again today is free.")
        for p in products:
            _seed_product_cache(d, language, p, c.fetched_at)
        d.session.commit()
    total = (payload.get("metadata") or {}).get("total")
    if isinstance(total, int) and total > len(products):
        res.notes.append(f"{total} products match, but only the first {len(products)} are shown. "
                         "Add more words to narrow it down (e.g. ETB, booster box, booster bundle).")
    if not products:
        res.notes.append(f"No sealed product found for '{query}'. Try the name as it's printed on the box.")
    for p in products:
        res.candidates.append(SealedCandidate(str(p["tcgPlayerId"]), p.get("name", ""), p.get("setName")))
    return res
