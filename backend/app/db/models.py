"""Tables: provider response cache, exchange rates, cross-source ID map (Stage 2);
deal checks, their messages and AI usage (Stage 3). Users, collection and wishlist: Stage 5.
"""

from datetime import date, datetime
from decimal import Decimal

from sqlalchemy import Date, ForeignKey, String, Text, UniqueConstraint
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column

from app.db.types import DecimalString, UTCDateTime


class Base(DeclarativeBase):
    pass


class ApiCache(Base):
    """Raw provider responses with fetch time. Prices are extracted from these on read,
    so extraction logic can change without refetching (and without spending credits)."""

    __tablename__ = "api_cache"
    __table_args__ = (UniqueConstraint("source", "cache_key"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    source: Mapped[str] = mapped_column(String(32))  # tcgdex | ppt
    cache_key: Mapped[str] = mapped_column(String(255))
    body: Mapped[str] = mapped_column(Text)
    fetched_at: Mapped[datetime] = mapped_column(UTCDateTime())


class FxRate(Base):
    __tablename__ = "fx_rates"
    __table_args__ = (UniqueConstraint("base", "quote"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    base: Mapped[str] = mapped_column(String(3))
    quote: Mapped[str] = mapped_column(String(3))
    rate: Mapped[Decimal] = mapped_column(DecimalString())
    rate_date: Mapped[date] = mapped_column(Date)
    fetched_at: Mapped[datetime] = mapped_column(UTCDateTime())


class SourceIdMap(Base):
    """Links a TCGdex card to IDs used by other sources. Filled only from IDs a source
    itself returned for that exact card, never by name matching."""

    __tablename__ = "source_id_map"
    __table_args__ = (UniqueConstraint("tcgdex_id", "language", "source", "variant"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    tcgdex_id: Mapped[str] = mapped_column(String(64))
    language: Mapped[str] = mapped_column(String(8))
    source: Mapped[str] = mapped_column(String(32))  # tcgplayer | cardmarket
    source_id: Mapped[str] = mapped_column(String(64))
    variant: Mapped[str] = mapped_column(String(64), default="")
    how: Mapped[str] = mapped_column(String(64))  # e.g. "tcgdex pricing.tcgplayer.holofoil.productId"
    created_at: Mapped[datetime] = mapped_column(UTCDateTime())


class DealCheck(Base):
    """One deal check = one short conversation. `state_json` holds what's been resolved so far
    (validated values only); `extracted_json` is the model's raw reading of the listing."""

    __tablename__ = "deal_checks"

    id: Mapped[int] = mapped_column(primary_key=True)
    title: Mapped[str] = mapped_column(String(120))
    input_text: Mapped[str] = mapped_column(Text)
    status: Mapped[str] = mapped_column(String(32))  # awaiting_answer | priced | unpriceable | rejected | error
    extracted_json: Mapped[str | None] = mapped_column(Text, nullable=True)
    state_json: Mapped[str] = mapped_column(Text, default="{}")
    pending_json: Mapped[str | None] = mapped_column(Text, nullable=True)  # the open question, if any
    result_json: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(UTCDateTime())
    updated_at: Mapped[datetime] = mapped_column(UTCDateTime())


class CheckMessage(Base):
    __tablename__ = "check_messages"

    id: Mapped[int] = mapped_column(primary_key=True)
    check_id: Mapped[int] = mapped_column(ForeignKey("deal_checks.id", ondelete="CASCADE"), index=True)
    role: Mapped[str] = mapped_column(String(16))  # user | assistant
    kind: Mapped[str] = mapped_column(String(16))  # text | question | result | error
    text: Mapped[str] = mapped_column(Text)
    payload_json: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(UTCDateTime())


class AiUsageLog(Base):
    __tablename__ = "ai_usage_log"

    id: Mapped[int] = mapped_column(primary_key=True)
    check_id: Mapped[int | None] = mapped_column(ForeignKey("deal_checks.id", ondelete="SET NULL"), nullable=True)
    step: Mapped[str] = mapped_column(String(16))  # extract | explain
    model: Mapped[str] = mapped_column(String(64))
    input_tokens: Mapped[int]
    cached_tokens: Mapped[int]
    output_tokens: Mapped[int]
    reasoning_tokens: Mapped[int]
    est_cost_usd: Mapped[Decimal] = mapped_column(DecimalString())
    created_at: Mapped[datetime] = mapped_column(UTCDateTime(), index=True)
