"""Shared types for price and FX providers.

Every provider error carries a user_message: a plain sentence the app can show as-is
when it has to say "I can't price this one".
"""

from dataclasses import dataclass, field
from datetime import date, datetime
from decimal import Decimal
from typing import Protocol


class ProviderError(Exception):
    def __init__(self, user_message: str):
        super().__init__(user_message)
        self.user_message = user_message


class ProviderUnavailable(ProviderError):
    """Timeout, connection failure or 5xx."""


class RateLimited(ProviderError):
    """429, e.g. PPT daily credits used up."""


class AuthFailed(ProviderError):
    """401/403, e.g. missing or wrong API key."""


class NotFound(ProviderError):
    """The source has no such item."""


class PriceMissing(ProviderError):
    """The item exists but the source has no usable price for it."""


class NeedsChoice(ProviderError):
    """More than one printing fits; the user must pick (SPEC §6)."""

    def __init__(self, user_message: str, options: list[str]):
        super().__init__(user_message)
        self.options = options


@dataclass(frozen=True)
class PriceQuote:
    amount: Decimal  # one item, in `currency`
    currency: str  # USD | EUR
    source: str  # human-readable, e.g. "TCGplayer market price (via TCGdex)"
    field: str  # exact field path used, for transparency
    updated_at: datetime | None  # when the source says the price was updated
    condition_basis: str  # near_mint | general | graded | sealed
    source_confidence: str | None = None
    weekly_sales: Decimal | None = None
    notes: list[str] = field(default_factory=list)


@dataclass(frozen=True)
class FxQuote:
    base: str
    quote: str
    rate: Decimal
    rate_date: date
    source: str = "Frankfurter"


class FxProvider(Protocol):
    def get_rate(self, base: str, quote: str) -> FxQuote: ...
