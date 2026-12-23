"""TCGdex: catalogue, images, EN raw prices (TCGplayer) and JA raw prices (Cardmarket).

Docs: https://tcgdex.dev (checked 2026-12-23). Free, no key; asks for caching.
Fetching lives in TCGdexClient; everything else here is pure extraction from the
parsed JSON so it can be tested against recorded responses.
"""

from dataclasses import dataclass, field
from datetime import datetime

from urllib.parse import quote

import httpx

from app.core.money import to_decimal
from app.providers.base import NeedsChoice, PriceMissing, PriceQuote
from app.providers.http import get_text

BASE_URL = "https://api.tcgdex.net/v2"
SOURCE_NAME = "TCGdex"

# TCGplayer variant keys documented by TCGdex, mapped to display names.
TCGPLAYER_VARIANTS = {
    "normal": "Normal",
    "holofoil": "Holofoil",
    "reverse-holofoil": "Reverse Holofoil",
    "1st-edition": "1st Edition",
    "1st-edition-holofoil": "1st Edition Holofoil",
    "unlimited": "Unlimited",
    "unlimited-holofoil": "Unlimited Holofoil",
}


class TCGdexClient:
    def __init__(self, http: httpx.Client):
        self.http = http

    def card_text(self, language: str, card_id: str) -> str:
        if language not in ("en", "ja"):
            raise ValueError("language must be en or ja")
        return get_text(self.http, SOURCE_NAME, f"{BASE_URL}/{language}/cards/{card_id}")

    def set_text(self, language: str, set_id: str) -> str:
        if language not in ("en", "ja"):
            raise ValueError("language must be en or ja")
        return get_text(self.http, SOURCE_NAME, f"{BASE_URL}/{language}/sets/{quote(set_id, safe='')}")


@dataclass(frozen=True)
class CardInfo:
    tcgdex_id: str
    language: str
    name: str
    set_id: str
    set_name: str
    number: str
    rarity: str | None
    image_url: str | None  # None -> show the placeholder (PLAN decision 15)
    tcgplayer_ids: dict[str, str] = field(default_factory=dict)  # variant key or "card" -> id
    cardmarket_id: str | None = None


def _parse_dt(value) -> datetime | None:
    if not value:
        return None
    return datetime.fromisoformat(str(value).replace("Z", "+00:00"))


def card_info(card: dict, language: str) -> CardInfo:
    tcg_ids: dict[str, str] = {}
    tcgplayer = (card.get("pricing") or {}).get("tcgplayer") or {}
    for key in TCGPLAYER_VARIANTS:
        pid = (tcgplayer.get(key) or {}).get("productId")
        if pid:
            tcg_ids[key] = str(pid)
    top = card.get("thirdParty") or {}
    if top.get("tcgplayer"):
        tcg_ids.setdefault("card", str(top["tcgplayer"]))
    for vd in card.get("variants_detailed") or []:
        tp = (vd.get("thirdParty") or {}).get("tcgplayer")
        if tp:
            tcg_ids.setdefault("card", str(tp))
    cm = top.get("cardmarket") or ((card.get("pricing") or {}).get("cardmarket") or {}).get("idProduct")

    image = card.get("image")
    return CardInfo(
        tcgdex_id=card["id"],
        language=language,
        name=card["name"],
        set_id=(card.get("set") or {}).get("id", ""),
        set_name=(card.get("set") or {}).get("name", ""),
        number=str(card.get("localId", "")),
        rarity=card.get("rarity"),
        image_url=f"{image}/high.webp" if image else None,
        tcgplayer_ids=tcg_ids,
        cardmarket_id=str(cm) if cm else None,
    )


def tcgplayer_variants(card: dict) -> list[str]:
    tcgplayer = (card.get("pricing") or {}).get("tcgplayer") or {}
    return [k for k in TCGPLAYER_VARIANTS if isinstance(tcgplayer.get(k), dict)]


def choose_variant(card: dict, variant: str | None) -> str:
    """Pick the TCGplayer printing. Never guesses between several (SPEC §6: ask instead)."""
    available = tcgplayer_variants(card)
    if variant:
        if variant not in available:
            raise PriceMissing(
                f"TCGdex has no TCGplayer price for the '{TCGPLAYER_VARIANTS.get(variant, variant)}' printing of this card."
            )
        return variant
    if not available:
        raise PriceMissing("TCGdex has no TCGplayer price for this card.")
    if len(available) > 1:
        raise NeedsChoice("This card has more than one printing. Which one is it?", available)
    return available[0]


def tcgplayer_id_for(info: CardInfo, variant: str | None) -> str | None:
    if variant and variant in info.tcgplayer_ids:
        return info.tcgplayer_ids[variant]
    return info.tcgplayer_ids.get("card") or (
        next(iter(info.tcgplayer_ids.values())) if len(info.tcgplayer_ids) == 1 else None
    )


def en_raw_price(card: dict, variant: str | None) -> PriceQuote:
    """English raw: TCGplayer marketPrice (PLAN decision 14)."""
    key = choose_variant(card, variant)
    block = card["pricing"]["tcgplayer"]
    market = block[key].get("marketPrice")
    if market is None or market <= 0:
        raise PriceMissing(f"TCGdex has no TCGplayer market price for the {TCGPLAYER_VARIANTS[key]} printing.")
    return PriceQuote(
        amount=to_decimal(market),
        currency=block.get("unit") or "USD",
        source="TCGplayer market price (via TCGdex)",
        field=f"pricing.tcgplayer.{key}.marketPrice",
        updated_at=_parse_dt(block.get("updated")),
        condition_basis="general",
        notes=[f"Printing: {TCGPLAYER_VARIANTS[key]}."],
    )


def ja_raw_price(card: dict) -> PriceQuote:
    """Japanese raw: Cardmarket `avg` (PLAN decision 14), always low confidence."""
    block = (card.get("pricing") or {}).get("cardmarket")
    if not block:
        raise PriceMissing("TCGdex has no Cardmarket price for this Japanese card.")
    avg = block.get("avg")
    if avg is None or avg <= 0:
        raise PriceMissing("TCGdex's Cardmarket data for this Japanese card has no average price.")
    notes = [
        "Cardmarket's average sale price. Cardmarket's other price fields for this card can differ a lot from it."
    ]
    v = card.get("variants") or {}
    if sum(1 for k in ("normal", "reverse", "holo", "firstEdition") if v.get(k)) > 1:
        notes.append("This card has more than one printing, and Cardmarket's price doesn't separate them.")
    return PriceQuote(
        amount=to_decimal(avg),
        currency=block.get("unit") or "EUR",
        source="Cardmarket average price (via TCGdex)",
        field="pricing.cardmarket.avg",
        updated_at=_parse_dt(block.get("updated")),
        condition_basis="general",
        notes=notes,
    )
