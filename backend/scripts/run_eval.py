"""Stage 3 evaluation: run every listing in eval/listings.csv through the REAL AI extraction and
the deterministic card lookup, compare with the expected answers, report accuracy per field.

Cost: one gpt-6-luna extraction per listing (about US$0.0001 each, logged against the daily
budget). Card lookups use TCGdex (free). Sealed products are NOT searched (each search costs
10 PPT credits); only the extracted name is shown for them. No prices are fetched.

Run: cd backend && uv run python scripts/run_eval.py            (all rows except EXAMPLE-*)
     cd backend && uv run python scripts/run_eval.py --examples (include the EXAMPLE-* rows)
Writes a report to eval/results/<timestamp>.md (git-ignored).
"""

import csv
import re
import sys

sys.path.insert(0, str(__import__('pathlib').Path(__file__).resolve().parents[1]))  # make `app` importable
from collections import Counter
from datetime import UTC, datetime
from decimal import Decimal
from pathlib import Path

import httpx
from sqlalchemy.orm import sessionmaker

from app.ai.client import AiError, OpenAIClient
from app.config import get_settings
from app.core.verdict import default_config
from app.db.session import get_engine
from app.providers.frankfurter import FrankfurterClient
from app.providers.ppt import PPTClient
from app.providers.tcgdex import TCGdexClient
from app.services import card_search
from app.services.chat import card_candidates, currency_from_marker, deal_currency, log_usage, state_from_extraction
from app.services.price_check import Deps

ROOT = Path(__file__).resolve().parents[2]
CSV = ROOT / "eval" / "listings.csv"
OUT = ROOT / "eval" / "results"

FIELDS = ["behaviour", "product_type", "card", "language", "condition_or_grade", "price", "currency",
          "shipping", "quantity"]


def norm(s: str | None) -> str:
    return (s or "").strip()


def money_eq(a: str | None, b: str | None) -> bool:
    if not norm(a) and not norm(b):
        return True
    try:
        return Decimal(norm(a)) == Decimal(norm(b))
    except Exception:
        return False


def main() -> None:
    include_examples = "--examples" in sys.argv
    rows = [r for r in csv.DictReader(CSV.open()) if include_examples or not r["id"].startswith("EXAMPLE")]
    if not rows:
        sys.exit("No listings to evaluate yet (EXAMPLE rows are skipped; use --examples to include them).")

    s = get_settings()
    session = sessionmaker(get_engine(), expire_on_commit=False)()
    http = httpx.Client(timeout=s.http_timeout_seconds, headers={"User-Agent": "deal-checker-eval/0.1"})
    now = datetime.now(UTC)
    d = Deps(session=session, tcgdex=TCGdexClient(http), ppt=PPTClient(http, s.pokemonpricetracker_api_key
             .get_secret_value()), fx=FrankfurterClient(http), settings=s, cfg=default_config(), now=now)
    ai = OpenAIClient(s.openai_api_key.get_secret_value())

    score: Counter = Counter()
    total: Counter = Counter()
    card_outcomes: Counter = Counter()
    lines = []
    for r in rows:
        try:
            x, usage = ai.extract(r["listing_text"])
        except AiError as exc:
            lines.append(f"| {r['id']} | AI error: {exc.user_message} |")
            continue
        log_usage(session, None, "extract", usage, now)
        st = state_from_extraction(x)
        got: dict[str, str] = {}
        exp: dict[str, str] = {}

        # behaviour (refusals)
        got["behaviour"] = ("refuse: bundle" if x.is_bundle_of_different_items else
                            "refuse: not pokemon" if not x.is_pokemon_tcg_listing else
                            "refuse: other language" if st["language_other"] else "check")
        eb = norm(r["expected_behaviour"]).lower()
        exp["behaviour"] = ("refuse: bundle" if "bundle" in eb else "refuse: not pokemon" if "not pokemon" in eb
                            else "refuse: other language" if "other language" in eb else "check")
        refused = exp["behaviour"] != "check"

        got["product_type"], exp["product_type"] = st["product_type"] or "unknown", norm(r["expected_product_type"])
        got["language"] = "other" if st["language_other"] else st["language"] or "unknown"
        exp["language"] = norm(r["expected_language"]) or "unknown"
        if st["product_type"] == "graded":
            got["condition_or_grade"] = f"{st['grading_company'] or '?'} {st['grade'] or '?'}"
        else:
            got["condition_or_grade"] = st["condition"] or "unknown"
        exp["condition_or_grade"] = norm(r["expected_condition_or_grade"]) or "unknown"
        got["price"], exp["price"] = st["asking_price"] or "", norm(r["expected_price"])
        # the same rule the chat uses (decision 29: bare $ -> the owner's default)
        c, _assumed = deal_currency(x.currency_as_written, s.bare_dollar_currency)
        c = c or currency_from_marker(x.currency_as_written)
        got["currency"] = c if c in ("MYR", "AUD", "USD") else "unclear"
        exp["currency"] = norm(r["expected_currency"]) or "unclear"
        got["shipping"] = st["shipping"] if st["shipping"] != "0" or x.shipping_cost else ""
        exp["shipping"] = norm(r["expected_shipping"])
        got["quantity"], exp["quantity"] = str(st["quantity"]), norm(r["expected_quantity"]) or "1"

        # card identification (raw/graded only)
        code = norm(r["expected_card_code_or_product"])
        if exp["product_type"] in ("raw", "graded") and code and not refused:
            lang = exp["language"] if exp["language"] in ("en", "ja") else "en"
            if code.startswith("tcgdex:"):  # exact card ID, for codes the app's lookup can't resolve yet
                truth_id = code.removeprefix("tcgdex:").strip()
            else:
                truth = card_search.search_cards(d, lang, code)
                truth_id = truth.candidates[0].tcgdex_id if len(truth.candidates) == 1 else None
            st["language"] = st["language"] or lang  # the chat would ask; assume the right answer here
            res = card_candidates(d, st)
            ids = [c.tcgdex_id for c in res.candidates] if res else []
            if truth_id is None:
                outcome = f"? expected code '{code}' didn't resolve"
            elif ids == [truth_id]:
                outcome = "correct"
            elif truth_id in ids:
                outcome = f"asked, right card among {len(ids)}"
            elif not ids:
                outcome = "asked for the code (no match)"
            elif len(ids) == 1:
                outcome = f"WRONG CARD: {ids[0]}"
            else:
                outcome = f"right card missing from {len(ids)} options: {', '.join(ids[:3])}"
            card_outcomes[re.sub(r"\d+", "N", outcome.split(":")[0])] += 1
            got["card"], exp["card"] = outcome, truth_id or code
        elif exp["product_type"] == "sealed":
            got["card"], exp["card"] = f"(sealed, not searched) {st['name'] or ''}", code

        cells = []
        for f in FIELDS:
            if f not in exp:
                cells.append("–")
                continue
            if refused and f not in ("behaviour",):
                cells.append("–")
                continue
            if f == "card":
                if exp["card"] and not got["card"].startswith("(sealed"):
                    ok = got["card"] == "correct" or got["card"].startswith("asked, right")
                    total[f] += 1
                    score[f] += ok
                    cells.append(("✅ " if got["card"] == "correct" else "🟡 " if ok else "❌ ") + got["card"])
                else:
                    cells.append(got.get("card", "–"))
                continue
            if f == "language" and got[f] == "unknown" and exp[f] != "unknown":
                # not stated in the listing: the chat asks, which is the right behaviour
                total[f] += 1
                score[f] += 1
                cells.append("🟡 asks")
                continue
            ok = money_eq(got[f], exp[f]) if f in ("price", "shipping") else got[f].lower() == exp[f].lower()
            total[f] += 1
            score[f] += ok
            cells.append(("✅ " if ok else f"❌ got {got[f] or '∅'}, want ") + (exp[f] or "∅") if not ok else "✅")
        lines.append(f"| {r['id']} | " + " | ".join(cells) + " |")
    session.commit()

    report = [f"# Evaluation run {now:%Y-%m-%d %H:%M} UTC", "",
              f"Model: gpt-6-luna (extraction only). Listings: {len(rows)}.", "",
              "## Accuracy per field", "", "| Field | Correct | Total | Accuracy |", "|---|---|---|---|"]
    for f in FIELDS:
        if total[f]:
            report.append(f"| {f} | {score[f]} | {total[f]} | {100 * score[f] / total[f]:.0f}% |")
    report += ["", "## Card identification outcomes (wrong-card matches matter most)", ""]
    report += [f"- {k}: {v}" for k, v in card_outcomes.most_common()] or ["- none"]
    report += ["", "## Per listing", "", "| id | " + " | ".join(FIELDS) + " |", "|" + "---|" * (len(FIELDS) + 1)]
    report += lines
    OUT.mkdir(parents=True, exist_ok=True)
    path = OUT / f"{now:%Y%m%d-%H%M%S}.md"
    path.write_text("\n".join(report) + "\n")
    print("\n".join(report[:12 + len(FIELDS)]))
    print(f"\nFull report: {path}")


if __name__ == "__main__":
    main()
