"""Request schema for the Stage 2 price check (no AI: the item is identified by ID)."""

import re
from decimal import Decimal
from typing import Annotated, Literal

from pydantic import BaseModel, BeforeValidator, Field, model_validator

MONEY_RE = re.compile(r"^\d{1,9}(\.\d{1,2})?$")


def _money(v):
    # Money must arrive as a string like "130" or "130.50", so it never passes through float.
    if not isinstance(v, str) or not MONEY_RE.match(v.strip()):
        raise ValueError('money must be a string like "130" or "130.50"')
    return Decimal(v.strip())


Money = Annotated[Decimal, BeforeValidator(_money)]

GRADING_COMPANIES = ("PSA", "CGC", "BGS", "SGC", "TAG", "ACE")


class PriceCheckRequest(BaseModel):
    product_type: Literal["raw", "graded", "sealed"]
    language: Literal["en", "ja"]

    tcgdex_id: str | None = Field(None, max_length=64, pattern=r"^[A-Za-z0-9.\-]+$")
    tcgplayer_id: str | None = Field(None, max_length=16, pattern=r"^\d+$")  # sealed only
    variant: str | None = Field(None, max_length=32)

    condition: Literal["NM", "LP", "MP", "HP", "DMG", "unknown"] = "unknown"
    grading_company: Literal[GRADING_COMPANIES] | None = None  # type: ignore[valid-type]
    grade: str | None = Field(None, pattern=r"^(10|[1-9](\.5)?)$")

    asking_price: Money
    price_basis: Literal["total", "each"]
    currency: Literal["MYR", "AUD"]
    shipping: Money = Decimal("0")
    extra_fees: Money = Decimal("0")
    quantity: int = Field(1, ge=1, le=100)

    @model_validator(mode="after")
    def _check_ids(self):
        if self.product_type in ("raw", "graded") and not self.tcgdex_id:
            raise ValueError("tcgdex_id is required for raw and graded cards")
        if self.product_type == "sealed" and not self.tcgplayer_id:
            raise ValueError("tcgplayer_id is required for sealed products")
        if self.product_type == "graded" and not (self.grading_company and self.grade):
            raise ValueError("grading_company and grade are required for graded cards")
        return self
