"""Frankfurter v2 exchange rates. Docs: https://frankfurter.dev (checked 2026-12-23).
GET /v2/rate/{base}/{quote} -> {"date", "base", "quote", "rate"}. Free, no key.
"""

from datetime import date

import httpx

from app.providers.base import FxQuote, ProviderUnavailable
from app.providers.http import get_text, parse

BASE_URL = "https://api.frankfurter.dev/v2"
SOURCE_NAME = "Frankfurter"


class FrankfurterClient:
    def __init__(self, http: httpx.Client):
        self.http = http

    def get_rate(self, base: str, quote: str) -> FxQuote:
        body = parse(get_text(self.http, SOURCE_NAME, f"{BASE_URL}/rate/{base.lower()}/{quote.lower()}"))
        try:
            rate = body["rate"]
            if not rate > 0:
                raise ValueError
            return FxQuote(base=body["base"].upper(), quote=body["quote"].upper(), rate=rate,
                           rate_date=date.fromisoformat(body["date"]))
        except (KeyError, TypeError, ValueError) as exc:
            raise ProviderUnavailable("Frankfurter returned an exchange rate in an unexpected format.") from exc
