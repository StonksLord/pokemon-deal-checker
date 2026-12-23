"""Confidence rules (PLAN decision 18). Pure function, no I/O.

Low:    JA raw; PPT confidence low; grade sells < 1/week; price > 7 days old; condition "not sure".
Medium: PPT confidence medium; price 2-7 days old.
High:   everything else.
The first reason of the worst level becomes the one-line reason shown to the user.
"""

from dataclasses import dataclass, field
from datetime import timedelta
from decimal import Decimal
from enum import IntEnum

from app.core.verdict import VerdictConfig


class Level(IntEnum):
    LOW = 0
    MEDIUM = 1
    HIGH = 2

    @property
    def label(self) -> str:
        return self.name.lower()


@dataclass
class ConfidenceInput:
    product_type: str  # raw | graded | sealed
    language: str  # en | ja
    price_age: timedelta
    condition_unknown: bool = False
    source_confidence: str | None = None  # PPT smartMarketPrice.confidence, graded only
    weekly_sales: Decimal | None = None  # graded only


@dataclass
class Confidence:
    level: Level
    reason: str
    reasons: list[tuple[Level, str]] = field(default_factory=list)


def assess(inp: ConfidenceInput, cfg: VerdictConfig) -> Confidence:
    found: list[tuple[Level, str]] = []

    if inp.product_type == "raw" and inp.language == "ja":
        found.append((Level.LOW, "Japanese prices vary a lot between sources."))

    if inp.condition_unknown:
        found.append((Level.LOW, "Condition not known, so this assumes Near Mint."))

    if inp.source_confidence is not None:
        sc = inp.source_confidence.lower()
        if sc == "medium":
            found.append((Level.MEDIUM, "The price source rates this grade's price as medium confidence."))
        elif sc != "high":
            # "low" or any value we have not seen documented
            found.append((Level.LOW, f"The price source rates this grade's price as '{inp.source_confidence}'."))

    if inp.weekly_sales is not None and inp.weekly_sales < cfg.min_weekly_sales:
        found.append((Level.LOW, "This grade sells less than once a week, so its price is less reliable."))

    days = inp.price_age.total_seconds() / 86400
    if inp.price_age > timedelta(days=cfg.medium_max_days):
        found.append((Level.LOW, f"The price is {days:.0f} days old."))
    elif inp.price_age > timedelta(hours=cfg.high_max_hours):
        found.append((Level.MEDIUM, f"The price is {days:.0f} days old."))

    if not found:
        return Confidence(Level.HIGH, "Recent price from a source with plenty of sales data.", [])
    worst = min(level for level, _ in found)
    reason = next(text for level, text in found if level == worst)
    return Confidence(worst, reason, found)
