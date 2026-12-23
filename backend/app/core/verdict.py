"""Verdict maths (SPEC §7). Pure functions: no I/O, no AI, Decimal only.

Total cost = asking price + shipping + extra fees
Deal %     = (market total - total cost) / market total x 100
Cutoffs are compared against the unrounded deal %; rounding happens only for display.
"""

import tomllib
from dataclasses import dataclass
from decimal import Decimal
from enum import StrEnum
from functools import lru_cache
from pathlib import Path

from app.core.money import to_decimal

CONFIG_PATH = Path(__file__).resolve().parents[2] / "config" / "verdict.toml"


class Verdict(StrEnum):
    SUSPICIOUS = "suspiciously_cheap"
    GOOD = "good_deal"
    FAIR = "fair"
    OVERPRICED = "overpriced"


VERDICT_LABELS = {
    Verdict.SUSPICIOUS: "Suspiciously cheap: check authenticity first",
    Verdict.GOOD: "Good deal",
    Verdict.FAIR: "Fair",
    Verdict.OVERPRICED: "Overpriced",
}


@dataclass(frozen=True)
class Cutoffs:
    suspicious_min: Decimal
    good_min: Decimal
    overpriced_max: Decimal

    def __post_init__(self) -> None:
        if not (self.overpriced_max < self.good_min < self.suspicious_min):
            raise ValueError("cutoffs must satisfy overpriced_max < good_min < suspicious_min")


@dataclass(frozen=True)
class VerdictConfig:
    cutoffs: Cutoffs
    high_max_hours: int
    medium_max_days: int
    unpriceable_after_days: int
    min_weekly_sales: Decimal


def load_config(path: Path = CONFIG_PATH) -> VerdictConfig:
    raw = tomllib.loads(path.read_text())
    c = raw["cutoffs"]
    return VerdictConfig(
        cutoffs=Cutoffs(
            suspicious_min=to_decimal(c["suspicious_min"]),
            good_min=to_decimal(c["good_min"]),
            overpriced_max=to_decimal(c["overpriced_max"]),
        ),
        high_max_hours=int(raw["freshness"]["high_max_hours"]),
        medium_max_days=int(raw["freshness"]["medium_max_days"]),
        unpriceable_after_days=int(raw["freshness"]["unpriceable_after_days"]),
        min_weekly_sales=to_decimal(raw["volume"]["min_weekly_sales"]),
    )


@lru_cache
def default_config() -> VerdictConfig:
    return load_config()


@dataclass(frozen=True)
class DealMaths:
    total_cost: Decimal
    market_total: Decimal
    deal_pct: Decimal
    verdict: Verdict


def total_cost(asking_total: Decimal, shipping: Decimal, extra_fees: Decimal) -> Decimal:
    for name, v in (("asking price", asking_total), ("shipping", shipping), ("extra fees", extra_fees)):
        if v < 0:
            raise ValueError(f"{name} cannot be negative")
    return asking_total + shipping + extra_fees


def classify(deal_pct: Decimal, cutoffs: Cutoffs) -> Verdict:
    if deal_pct >= cutoffs.suspicious_min:
        return Verdict.SUSPICIOUS
    if deal_pct >= cutoffs.good_min:
        return Verdict.GOOD
    if deal_pct > cutoffs.overpriced_max:
        return Verdict.FAIR
    return Verdict.OVERPRICED


def evaluate(
    *,
    market_unit_price: Decimal,
    quantity: int,
    asking_total: Decimal,
    shipping: Decimal,
    extra_fees: Decimal,
    cutoffs: Cutoffs,
) -> DealMaths:
    """All amounts must already be in the deal's currency.

    market_unit_price is the market price of ONE item; asking_total is the price
    for ALL units (callers convert a per-unit asking price before calling).
    """
    if quantity < 1:
        raise ValueError("quantity must be at least 1")
    if market_unit_price <= 0:
        raise ValueError("market price must be positive")
    cost = total_cost(asking_total, shipping, extra_fees)
    market_total = market_unit_price * quantity
    deal_pct = (market_total - cost) / market_total * 100
    return DealMaths(cost, market_total, deal_pct, classify(deal_pct, cutoffs))
