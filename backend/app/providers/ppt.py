"""Pokemon Price Tracker: graded (eBay/Fanatics sales), sealed, EN raw fallback.

Docs: https://www.pokemonpricetracker.com/api-reference and the OpenAPI spec
(checked 2026-12-23). Free plan: 100 credits/day.

CREDIT RULE: requests are billed on the requested `limit` (default 50!), not on
results. Every request here is a tcgPlayerId lookup with limit=1.
"""

from datetime import datetime
from decimal import Decimal

from app.core.money import to_decimal

import httpx

from app.providers.base import AuthFailed, NotFound, PriceMissing, PriceQuote
from app.providers.http import get_text

BASE_URL = "https://www.pokemonpricetracker.com/api/v2"
SOURCE_NAME = "Pokemon Price Tracker"

LANG = {"en": "english", "ja": "japanese"}


class PPTClient:
    def __init__(self, http: httpx.Client, api_key: str):
        self.http = http
        self.api_key = api_key

    def _get(self, path: str, params: dict, max_limit: int = 1) -> str:
        if not self.api_key:
            raise AuthFailed("Pokemon Price Tracker API key is missing in backend/.env.")
        # PPT bills on `limit`, not results: every call must set it explicitly and small.
        limit = params.get("limit")
        if not (isinstance(limit, int) and 1 <= limit <= max_limit):
            raise ValueError(f"PPT limit must be an int from 1 to {max_limit}, got {limit!r}")
        return get_text(
            self.http, SOURCE_NAME, BASE_URL + path, params=params,
            headers={"Authorization": f"Bearer {self.api_key}"},
        )

    def card_text(self, tcgplayer_id: str, language: str, include_ebay: bool) -> str:
        params = {"tcgPlayerId": tcgplayer_id, "language": LANG[language], "limit": 1}
        if include_ebay:
            params["includeEbay"] = "true"
        return self._get("/cards", params)

    def sets_text(self, language: str, offset: int) -> str:
        """Sets cost 1 credit per request however many come back (PPT docs), so limit=200 is safe."""
        return self._get("/sets", {"language": LANG[language], "limit": 200, "offset": offset}, max_limit=200)

    def sealed_search_text(self, query: str, language: str, limit: int) -> str:
        """Costs `limit` credits (billed on limit, not results)."""
        return self._get("/sealed-products", {"search": query, "language": LANG[language], "limit": limit},
                         max_limit=limit)

    def sealed_text(self, tcgplayer_id: str, language: str) -> str:
        return self._get("/sealed-products", {"tcgPlayerId": tcgplayer_id, "language": LANG[language], "limit": 1})


def _parse_dt(value) -> datetime | None:
    if not value:
        return None
    return datetime.fromisoformat(str(value).replace("Z", "+00:00"))


def single_item(payload: dict, tcgplayer_id: str) -> dict:
    """Return the one item for this ID, and check the ID really matches (no name matching)."""
    data = payload.get("data")
    items = data if isinstance(data, list) else ([data] if data else [])
    matches = [i for i in items if str(i.get("tcgPlayerId")) == str(tcgplayer_id)]
    if not matches:
        raise NotFound(f"Pokemon Price Tracker has no item with TCGplayer ID {tcgplayer_id}.")
    return matches[0]


def grade_key(company: str, grade: str) -> str:
    """('PSA', '10') -> 'psa10'; ('CGC', '9.5') -> 'cgc9_5' (keys seen in real responses)."""
    return f"{company.strip().lower()}{grade.strip().replace('.', '_')}"


def graded_price(card: dict, company: str, grade: str) -> PriceQuote:
    """Graded: smartMarketPrice for that grade. Never `averagePrice` (all-time; +72% in Stage 1)."""
    key = grade_key(company, grade)
    sales = ((card.get("ebay") or {}).get("salesByGrade") or {}).get(key)
    label = f"{company.upper()} {grade}"
    if not sales:
        raise PriceMissing(f"Pokemon Price Tracker has no recorded {label} sales for this card.")
    smart = sales.get("smartMarketPrice") or {}
    price = smart.get("price")
    if price is None or to_decimal(price) <= 0:
        raise PriceMissing(f"Pokemon Price Tracker has no recent market price for {label}.")
    daily = sales.get("dailyVolume7Day")
    weekly = (to_decimal(daily) * 7) if daily is not None else None
    days_used = smart.get("daysUsed")
    return PriceQuote(
        amount=to_decimal(price),
        currency="USD",
        source=f"{label} recent sales on eBay and Fanatics Collect (via Pokemon Price Tracker)",
        field=f"ebay.salesByGrade.{key}.smartMarketPrice.price",
        updated_at=_parse_dt(sales.get("lastMarketUpdate")),
        condition_basis="graded",
        source_confidence=smart.get("confidence"),
        weekly_sales=weekly,
        notes=[f"Based on sales from the last {days_used} days."] if days_used else [],
    )


def raw_price_fallback(card: dict) -> PriceQuote:
    prices = card.get("prices") or {}
    market = prices.get("market")
    if market is None or to_decimal(market) <= 0:
        raise PriceMissing("Pokemon Price Tracker has no market price for this card.")
    return PriceQuote(
        amount=to_decimal(market),
        currency="USD",
        source="TCGplayer Near Mint market price (via Pokemon Price Tracker)",
        field="prices.market",
        updated_at=_parse_dt(prices.get("lastUpdated")),
        condition_basis="near_mint",
    )


def sealed_price(product: dict) -> PriceQuote:
    price = product.get("unopenedPrice")
    if price is None or to_decimal(price) <= 0:
        raise PriceMissing("Pokemon Price Tracker has no price for this sealed product.")
    # Unconfirmed which date is the price date; use the older so freshness is never overstated.
    dates = [d for d in (_parse_dt(product.get("updatedAt")), _parse_dt(product.get("lastScrapedAt"))) if d]
    return PriceQuote(
        amount=to_decimal(price),
        currency="USD",
        source="TCGplayer sealed market price (via Pokemon Price Tracker)",
        field="unopenedPrice",
        updated_at=min(dates) if dates else None,
        condition_basis="sealed",
    )
