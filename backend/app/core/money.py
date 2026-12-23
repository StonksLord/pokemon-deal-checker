"""Money helpers. All money is Decimal; floats never enter the price path."""

import json
from decimal import ROUND_HALF_UP, Decimal, InvalidOperation
from typing import Any

CENT = Decimal("0.01")
TENTH = Decimal("0.1")


def to_decimal(value: Any) -> Decimal:
    """Convert str/int/Decimal to Decimal. Floats are rejected to stop precision leaks."""
    if isinstance(value, bool):
        raise TypeError("bool is not money")
    if isinstance(value, float):
        raise TypeError("floats are not allowed for money; parse JSON with parse_float=Decimal")
    if isinstance(value, Decimal):
        return value
    try:
        return Decimal(str(value))
    except InvalidOperation as exc:
        raise ValueError(f"not a number: {value!r}") from exc


def money_display(value: Decimal) -> str:
    """Round only for display: 2 decimal places, half up."""
    return str(value.quantize(CENT, rounding=ROUND_HALF_UP))


def pct_display(value: Decimal) -> str:
    """Round only for display: 1 decimal place, half up."""
    return str(value.quantize(TENTH, rounding=ROUND_HALF_UP))


def loads_decimal(text: str) -> Any:
    """Parse JSON so every non-integer number becomes Decimal instead of float."""
    return json.loads(text, parse_float=Decimal)
