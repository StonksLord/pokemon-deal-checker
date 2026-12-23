"""Database-backed cache for provider responses and exchange rates.

Fresh cache -> use it. Expired -> refetch. Refetch fails -> serve the old copy and say
so (SPEC §8: "show it with its age"). Nothing cached and fetch fails -> raise.
"""

from collections.abc import Callable
from dataclasses import dataclass
from datetime import datetime, timedelta

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db.models import ApiCache, FxRate
from app.providers.base import FxQuote, NotFound, ProviderError


@dataclass(frozen=True)
class Cached:
    text: str
    fetched_at: datetime
    stale: bool = False
    stale_reason: str | None = None
    from_network: bool = False  # True only when this call actually fetched from the source


def cached_fetch(
    session: Session, *, source: str, key: str, ttl: timedelta, now: datetime, fetch: Callable[[], str]
) -> Cached:
    row = session.scalar(select(ApiCache).where(ApiCache.source == source, ApiCache.cache_key == key))
    if row and now - row.fetched_at < ttl:
        return Cached(row.body, row.fetched_at)
    try:
        text = fetch()
    except NotFound:
        raise  # the item is gone; an old copy would be misleading
    except ProviderError as exc:
        if row is None:
            raise
        return Cached(row.body, row.fetched_at, stale=True, stale_reason=exc.user_message)
    if row is None:
        row = ApiCache(source=source, cache_key=key, body=text, fetched_at=now)
        session.add(row)
    else:
        row.body, row.fetched_at = text, now
    session.commit()
    return Cached(text, now, from_network=True)


@dataclass(frozen=True)
class CachedFx:
    quote: FxQuote
    fetched_at: datetime
    stale: bool = False
    stale_reason: str | None = None


def cached_fx(
    session: Session, *, base: str, quote: str, ttl: timedelta, now: datetime, fetch: Callable[[], FxQuote]
) -> CachedFx:
    row = session.scalar(select(FxRate).where(FxRate.base == base, FxRate.quote == quote))

    def as_quote(r: FxRate) -> FxQuote:
        return FxQuote(base=r.base, quote=r.quote, rate=r.rate, rate_date=r.rate_date)

    if row and now - row.fetched_at < ttl:
        return CachedFx(as_quote(row), row.fetched_at)
    try:
        fx = fetch()
    except ProviderError as exc:
        if row is None:
            raise
        return CachedFx(as_quote(row), row.fetched_at, stale=True, stale_reason=exc.user_message)
    if row is None:
        row = FxRate(base=base, quote=quote, rate=fx.rate, rate_date=fx.rate_date, fetched_at=now)
        session.add(row)
    else:
        row.rate, row.rate_date, row.fetched_at = fx.rate, fx.rate_date, now
    session.commit()
    return CachedFx(fx, now)
