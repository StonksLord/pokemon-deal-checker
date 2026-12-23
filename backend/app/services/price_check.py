"""Stage 2 price check: item ID in -> verdict out. No AI anywhere in this path.

Returns one of three result shapes:
  {"status": "priced", ...}        full result card data (SPEC §7 "Every result must show")
  {"status": "needs_choice", ...}  several printings fit; the user must pick
  {"status": "unpriceable", ...}   "I can't price this one" plus the reason
"""

from dataclasses import dataclass
from datetime import UTC, datetime, timedelta

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.schemas import PriceCheckRequest
from app.config import Settings
from app.core.confidence import ConfidenceInput, assess
from app.core.money import loads_decimal, money_display, pct_display
from app.core.verdict import VERDICT_LABELS, VerdictConfig, evaluate
from app.db.models import SourceIdMap
from app.providers import ppt, tcgdex
from app.providers.base import NeedsChoice, PriceMissing, PriceQuote, ProviderError
from app.providers.frankfurter import FrankfurterClient
from app.services.cache import Cached, cached_fetch, cached_fx

MARKET_NOTE = (
    "Market prices come from US and EU marketplaces, so local prices in Malaysia and Australia can differ."
)
CONDITION_NAMES = {"NM": "Near Mint", "LP": "Lightly Played", "MP": "Moderately Played",
                   "HP": "Heavily Played", "DMG": "Damaged"}


@dataclass
class Deps:
    session: Session
    tcgdex: tcgdex.TCGdexClient
    ppt: ppt.PPTClient
    fx: FrankfurterClient
    settings: Settings
    cfg: VerdictConfig
    now: datetime


class Unpriceable(Exception):
    def __init__(self, reason: str):
        super().__init__(reason)
        self.reason = reason


def _unpriceable(reason: str, item: dict | None = None) -> dict:
    return {"status": "unpriceable", "message": "I can't price this one.", "reason": reason, "item": item}


def _record_ids(session: Session, info: tcgdex.CardInfo, now: datetime) -> None:
    """Store IDs TCGdex itself gave for this exact card (never matched by name)."""
    pairs = [("tcgplayer", v, "" if k == "card" else k, f"tcgdex id field ({k})") for k, v in info.tcgplayer_ids.items()]
    if info.cardmarket_id:
        pairs.append(("cardmarket", info.cardmarket_id, "", "tcgdex cardmarket id"))
    for source, sid, variant, how in pairs:
        exists = session.scalar(select(SourceIdMap).where(
            SourceIdMap.tcgdex_id == info.tcgdex_id, SourceIdMap.language == info.language,
            SourceIdMap.source == source, SourceIdMap.variant == variant))
        if exists is None:
            session.add(SourceIdMap(tcgdex_id=info.tcgdex_id, language=info.language, source=source,
                                    source_id=sid, variant=variant, how=how, created_at=now))
    session.commit()


def _tcgdex_card(d: Deps, language: str, card_id: str) -> tuple[dict, Cached]:
    c = cached_fetch(d.session, source="tcgdex", key=f"card:{language}:{card_id}",
                     ttl=timedelta(hours=d.settings.price_cache_ttl_hours), now=d.now,
                     fetch=lambda: d.tcgdex.card_text(language, card_id))
    return loads_decimal(c.text), c


def _ppt_card(d: Deps, tid: str, language: str, ebay: bool) -> tuple[dict, Cached]:
    c = cached_fetch(d.session, source="ppt", key=f"card:{language}:{tid}:ebay={ebay}",
                     ttl=timedelta(hours=d.settings.price_cache_ttl_hours), now=d.now,
                     fetch=lambda: d.ppt.card_text(tid, language, ebay))
    return ppt.single_item(loads_decimal(c.text), tid), c


def _item_from_card(info: tcgdex.CardInfo, variant: str | None) -> dict:
    return {
        "name": info.name, "set_name": info.set_name, "set_id": info.set_id, "number": info.number,
        "language": info.language, "rarity": info.rarity,
        "variant": tcgdex.TCGPLAYER_VARIANTS.get(variant, variant) if variant else None,
        "image_url": info.image_url, "image_placeholder": info.image_url is None,
        "tcgdex_id": info.tcgdex_id,
    }


def _set_details(d: Deps, language: str, set_id: str) -> tuple[str | None, str | None]:
    """The set's release year and printed code (e.g. PFL), for the graded slab's label (decision 28).
    Cached catalogue data; a failure only drops them from the label, never the price check."""
    try:
        c = cached_fetch(d.session, source="tcgdex", key=f"set:{language}:{set_id}",
                         ttl=timedelta(hours=d.settings.catalogue_cache_ttl_hours), now=d.now,
                         fetch=lambda: d.tcgdex.set_text(language, set_id))
    except ProviderError:
        return None, None
    s = loads_decimal(c.text)
    date = str(s.get("releaseDate") or "")
    year = date[:4] if len(date) >= 4 and date[:4].isdigit() else None
    code = (s.get("abbreviation") or {}).get("official")
    return year, (str(code) if code else None)


def _resolve(req: PriceCheckRequest, d: Deps) -> tuple[dict, PriceQuote, list[Cached], list[str]]:
    """Find the item and its market price. Returns (item, quote, caches used, extra notes)."""
    notes: list[str] = []
    if req.product_type == "sealed":
        c = cached_fetch(d.session, source="ppt", key=f"sealed:{req.language}:{req.tcgplayer_id}",
                         ttl=timedelta(hours=d.settings.price_cache_ttl_hours), now=d.now,
                         fetch=lambda: d.ppt.sealed_text(req.tcgplayer_id, req.language))
        product = ppt.single_item(loads_decimal(c.text), req.tcgplayer_id)
        item = {"name": product.get("name"), "set_name": product.get("setName"), "number": None,
                "language": req.language, "variant": None, "image_url": None, "image_placeholder": True,
                "tcgplayer_id": req.tcgplayer_id}
        return item, ppt.sealed_price(product), [c], notes

    card, c1 = _tcgdex_card(d, req.language, req.tcgdex_id)
    info = tcgdex.card_info(card, req.language)
    _record_ids(d.session, info, d.now)

    variants = tcgdex.tcgplayer_variants(card)
    if req.variant is None and len(variants) > 1:
        raise NeedsChoice("This card has more than one printing. Which one is it?", variants)
    variant = req.variant or (variants[0] if len(variants) == 1 else None)
    item = _item_from_card(info, variant)
    if req.product_type == "graded":
        item["release_year"], item["set_code"] = _set_details(d, req.language, info.set_id)

    if req.product_type == "raw" and req.language == "ja":
        return item, tcgdex.ja_raw_price(card), [c1], notes

    if req.product_type == "raw":
        try:
            return item, tcgdex.en_raw_price(card, variant), [c1], notes
        except NeedsChoice:
            raise
        except PriceMissing as exc:
            tid = tcgdex.tcgplayer_id_for(info, variant)
            if not tid:
                raise
            notes.append(f"{exc.user_message} Used Pokemon Price Tracker instead.")
            pcard, c2 = _ppt_card(d, tid, "en", ebay=False)
            return item, ppt.raw_price_fallback(pcard), [c1, c2], notes

    # graded
    tid = tcgdex.tcgplayer_id_for(info, variant)
    if not tid:
        raise Unpriceable("TCGdex has no TCGplayer ID for this card, so its graded prices can't be looked up "
                          "without matching on the name, which this app doesn't do.")
    pcard, c2 = _ppt_card(d, tid, req.language, ebay=True)
    return item, ppt.graded_price(pcard, req.grading_company, req.grade), [c1, c2], notes


def run_price_check(req: PriceCheckRequest, d: Deps) -> dict:
    item = None
    try:
        item, quote, caches, notes = _resolve(req, d)
    except NeedsChoice as exc:
        return {"status": "needs_choice", "question": exc.user_message,
                "options": [{"value": o, "label": tcgdex.TCGPLAYER_VARIANTS.get(o, o)} for o in exc.options]}
    except (Unpriceable, ProviderError) as exc:
        return _unpriceable(getattr(exc, "reason", None) or exc.user_message)

    # Price age, from the source's own timestamp. If the source gives none, fall back to
    # when we fetched it and say so.
    price_cache = caches[-1]
    if quote.updated_at is None:
        updated_at = price_cache.fetched_at
        notes.append("The source doesn't say when this price was updated; showing when it was fetched instead.")
    else:
        updated_at = quote.updated_at
    age = d.now - updated_at
    if age > timedelta(days=d.cfg.unpriceable_after_days):
        return _unpriceable(f"The only stored price is {age.days} days old, which is too old to trust.", item)
    for c in caches:
        if c.stale:
            notes.append(f"Couldn't refresh the price ({c.stale_reason}) Showing a saved copy from "
                         f"{c.fetched_at:%Y-%m-%d %H:%M} UTC.")

    # Exchange rate
    try:
        fxc = cached_fx(d.session, base=quote.currency, quote=req.currency,
                        ttl=timedelta(hours=d.settings.fx_cache_ttl_hours), now=d.now,
                        fetch=lambda: d.fx.get_rate(quote.currency, req.currency))
    except ProviderError as exc:
        return _unpriceable(f"No exchange rate available: {exc.user_message}", item)
    if fxc.stale:
        notes.append(f"Couldn't refresh the exchange rate ({fxc.stale_reason}) Using the rate from "
                     f"{fxc.quote.rate_date}.")

    market_unit = quote.amount * fxc.quote.rate
    asking_total = req.asking_price * req.quantity if req.price_basis == "each" else req.asking_price
    maths = evaluate(market_unit_price=market_unit, quantity=req.quantity, asking_total=asking_total,
                     shipping=req.shipping, extra_fees=req.extra_fees, cutoffs=d.cfg.cutoffs)

    conf = assess(ConfidenceInput(
        product_type=req.product_type, language=req.language, price_age=age,
        condition_unknown=req.product_type == "raw" and req.condition == "unknown",
        source_confidence=quote.source_confidence, weekly_sales=quote.weekly_sales), d.cfg)

    # Condition notes: state the basis plainly; never adjust the price (SPEC §7).
    if req.product_type == "raw":
        basis = "Near Mint" if quote.condition_basis == "near_mint" else "general market"
        if req.condition == "unknown":
            notes.insert(0, f"Condition not given, so this assumes Near Mint. The price used is a {basis} price.")
        elif quote.condition_basis == "general" or req.condition != "NM":
            notes.insert(0, f"Your card is {CONDITION_NAMES[req.condition]}, but the price used is a {basis} "
                            "price, not one for that condition. No condition adjustment is applied.")
    notes.extend(quote.notes)
    notes.append(MARKET_NOTE)

    # Say exactly what was priced (critique F2): "PSA 10", "Near Mint", "Sealed".
    if req.product_type == "graded":
        priced_as = f"{req.grading_company} {req.grade}"
    elif req.product_type == "sealed":
        priced_as = "Sealed"
    else:
        priced_as = CONDITION_NAMES.get(req.condition, "Condition not given")
    item = {**item, "product_type": req.product_type, "grade": req.grade if req.product_type == "graded" else None,
            "grading_company": req.grading_company if req.product_type == "graded" else None,
            "condition": req.condition if req.product_type == "raw" else None, "priced_as": priced_as}

    cur = req.currency
    return {
        "status": "priced",
        "item": item,
        "verdict": {"code": maths.verdict.value, "label": VERDICT_LABELS[maths.verdict],
                    "deal_pct": str(maths.deal_pct), "deal_pct_display": pct_display(maths.deal_pct),
                    # sent so the UI can draw its gauge from the real cutoffs (verdict.toml), not copies
                    "cutoffs": {"suspicious_min": str(d.cfg.cutoffs.suspicious_min),
                                "good_min": str(d.cfg.cutoffs.good_min),
                                "overpriced_max": str(d.cfg.cutoffs.overpriced_max)}},
        "currency": cur,
        "market_price": {
            "unit_source": {"amount": str(quote.amount), "currency": quote.currency},
            "unit": money_display(market_unit), "total": money_display(maths.market_total),
            "quantity": req.quantity,
        },
        "total_cost": {
            "total": money_display(maths.total_cost), "asking_total": money_display(asking_total),
            "shipping": money_display(req.shipping), "extra_fees": money_display(req.extra_fees),
        },
        "price_source": {
            "name": quote.source, "field": quote.field,
            "updated_at": updated_at.isoformat(), "age_hours": int(age.total_seconds() // 3600),
            "fetched_at": price_cache.fetched_at.isoformat(), "from_saved_copy": any(c.stale for c in caches),
            "condition_basis": quote.condition_basis,
        },
        "exchange_rate": {"from": fxc.quote.base, "to": fxc.quote.quote, "rate": str(fxc.quote.rate),
                          "date": fxc.quote.rate_date.isoformat(), "source": fxc.quote.source},
        "confidence": {"level": conf.level.label, "reason": conf.reason,
                       "all_reasons": [t for _, t in conf.reasons]},
        "notes": notes,
        # Filled in by later stages: "already owned" (Stage 5), "things to check" (Stage 3).
        "not_yet_available": ["already_owned", "things_to_check"],
    }


def utc_now() -> datetime:
    return datetime.now(UTC)

