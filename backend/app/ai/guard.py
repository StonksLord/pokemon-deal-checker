"""Guards on model-written text (SPEC §6 "the most important rule").

- The explanation may only contain numbers that appear in the facts the backend gave it.
- No text may claim a card is authentic.
If a guard fails, the app uses a plain template instead of the model's text.
"""

import json
import re
from decimal import Decimal, InvalidOperation

NUMBER = re.compile(r"(?<![A-Za-z])\d[\d,]*(?:\.\d+)?")
AUTHENTICITY = re.compile(
    r"\b(is|are|looks|appears|seems|definitely|100%)\s+(to be\s+)?(authentic|genuine|real|legit)\b"
    r"|\bauthenticity (is )?confirmed\b|\bnot (a )?fake\b",
    re.I,
)

DEFAULT_CHECKS = {
    "raw": [
        "Ask for clear photos of the front, back and all four corners.",
        "Check the edges and surface for whitening, scratches or dents.",
        "Compare the font, colours and holo pattern with a card you know is real.",
        "Use a payment method with buyer protection.",
    ],
    "graded": [
        "Look up the certificate number on the grading company's website.",
        "Check the slab for cracks, tampering or a mismatched label.",
        "Ask for photos of the front and back of the slab.",
        "Use a payment method with buyer protection.",
    ],
    "sealed": [
        "Check the shrink wrap for tears, loose folds or signs of resealing.",
        "Ask for photos of all sides of the box.",
        "Compare the packaging with official product photos.",
        "Use a payment method with buyer protection.",
    ],
}


def _num(s: str) -> Decimal | None:
    try:
        return Decimal(s.replace(",", ""))
    except InvalidOperation:
        return None


def allowed_numbers(facts: dict) -> set[Decimal]:
    text = json.dumps(facts, ensure_ascii=False)
    return {n for n in (_num(m) for m in NUMBER.findall(text)) if n is not None}


def numbers_ok(text: str, facts: dict) -> bool:
    allowed = allowed_numbers(facts)
    for m in NUMBER.findall(text):
        n = _num(m.rstrip(".,"))
        if n is None or n not in allowed:
            return False
    return True


def claims_authentic(text: str) -> bool:
    return bool(AUTHENTICITY.search(text))


CURRENCY_SYMBOL = re.compile(r"(?<![A-Za-z])(RM|A\$|AU\$|US\$|\$)\s?\d")


def repeats_headline(text: str, facts: dict) -> bool:
    """The verdict figures are shown large above the summary; repeating them is noise (critique F15)."""
    shown = {_num(facts[k]) for k in ("market_price", "total_cost", "deal_pct") if facts.get(k)}
    shown = {abs(n) for n in shown if n is not None and n != 0}
    return any((n := _num(m.rstrip(".,"))) is not None and abs(n) in shown for m in NUMBER.findall(text))


def safe_summary(summary: str, facts: dict) -> tuple[str, bool]:
    """-> (text, used_model_text)."""
    s = summary.strip()
    if (s and numbers_ok(s, facts) and not claims_authentic(s) and not repeats_headline(s, facts)
            and not CURRENCY_SYMBOL.search(s)):
        return s, True
    return template_summary(facts), False


AUTHENTICITY_FIRST = {
    "raw": ["Compare the holo pattern, font and card edges with a card you know is real.",
            "Check the seller's history and reviews before paying."],
    "graded": ["Look up the certificate number on the grader's website and compare the photo there.",
               "Check the seller's history and reviews before paying."],
    "sealed": ["Check the shrink wrap and seals for signs of resealing.",
               "Check the seller's history and reviews before paying."],
}


def safe_checks(items: list[str], product_type: str, verdict_code: str | None = None) -> list[str]:
    kept = [i.strip() for i in items if i.strip() and not NUMBER.search(i) and not claims_authentic(i)]
    checks = kept[:5] if len(kept) >= 2 else DEFAULT_CHECKS.get(product_type, DEFAULT_CHECKS["raw"])
    if verdict_code == "suspiciously_cheap":
        # critique F6: a too-good price leads with authenticity checks, not the same list as a good deal
        first = AUTHENTICITY_FIRST.get(product_type, AUTHENTICITY_FIRST["raw"])
        checks = first + [c for c in checks if c not in first][: 5 - len(first)]
    return checks


def template_summary(facts: dict) -> str:
    """Fallback when the model's text fails a guard: reasoning only, no repeated figures."""
    conf = facts.get("confidence", "")
    level, _, reason = conf.partition(": ")
    text = f"Based on the {facts.get('price_source', 'market price')}, updated {facts.get('price_updated', '')}."
    if level:
        text += f" Confidence is {level}: {reason}" if reason else f" Confidence is {level}."
    return text
