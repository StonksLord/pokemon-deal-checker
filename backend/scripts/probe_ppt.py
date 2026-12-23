"""Stage 1 probe: Pokemon Price Tracker (needs POKEMONPRICETRACKER_API_KEY in backend/.env).

Credit warning (from the official OpenAPI spec, 2026-12-23): requests are billed on the
requested `limit` (default 50), not on results returned. Every call here sets `limit`.
Planned spend: about 14 of the 100 free daily credits for all probes.

Saves raw responses to docs/stage1-samples/ and prints the credits each call used.
The API key is never printed.

Run all:      cd backend && uv run python scripts/probe_ppt.py
Run some:     cd backend && uv run python scripts/probe_ppt.py 4      (probe numbers, 1-based)
"""

import json
import os
import sys
from pathlib import Path

import httpx
from dotenv import load_dotenv

BACKEND = Path(__file__).resolve().parents[1]
OUT = BACKEND.parent / "docs" / "stage1-samples"
BASE = "https://www.pokemonpricetracker.com/api/v2"

# (label, path, params). Every request sets an explicit small limit, except the
# tcgPlayerId lookup, which the spec says defaults to limit 1.
PROBES = [
    (
        "EN Mega Charizard X ex #125 (raw + eBay graded), by TCGplayer ID from TCGdex",
        "/cards",
        {"tcgPlayerId": "662184", "includeEbay": "true", "limit": 1},
    ),
    (
        "JA Mega Charizard X ex #110 Inferno X (raw + eBay graded)",
        "/cards",
        {"language": "japanese", "search": "Mega Charizard X ex 110", "includeEbay": "true", "limit": 3},
    ),
    (
        "EN 30th Celebration Elite Trainer Box (sealed)",
        "/sealed-products",
        {"search": "30th Celebration Elite Trainer Box", "limit": 5},
    ),
    (
        "EN #125 with condition=Lightly Played: are non-NM prices returned?",
        "/cards",
        {"tcgPlayerId": "662184", "condition": "Lightly Played", "limit": 1},
    ),
]


def main() -> None:
    load_dotenv(BACKEND / ".env")
    key = os.getenv("POKEMONPRICETRACKER_API_KEY", "").strip()
    if not key:
        sys.exit("POKEMONPRICETRACKER_API_KEY is missing or empty in backend/.env. Nothing was sent.")
    print(f"Key found ({len(key)} characters). Not printing it.\n")

    OUT.mkdir(parents=True, exist_ok=True)
    headers = {"Authorization": f"Bearer {key}", "User-Agent": "deal-checker-stage1-probe"}
    with httpx.Client(timeout=20, headers=headers) as client:
        wanted = {int(a) for a in sys.argv[1:]}
        for i, (label, path, params) in enumerate(PROBES, start=1):
            if wanted and i not in wanted:
                continue
            resp = client.get(BASE + path, params=params)
            print(f"[{i}] {label}")
            print(f"    GET {path} {params} -> HTTP {resp.status_code}")
            print(
                "    credits used:", resp.headers.get("X-API-Calls-Consumed"),
                "| daily remaining:", resp.headers.get("X-RateLimit-Daily-Remaining"),
            )
            (OUT / f"ppt_probe_{i}.json").write_text(resp.text)
            try:
                print("    body preview:", json.dumps(resp.json())[:600], "\n")
            except ValueError:
                print("    non-JSON body:", resp.text[:300], "\n")
            if resp.status_code in (401, 403, 429):
                sys.exit("Stopping early so no more credits are spent.")


if __name__ == "__main__":
    main()
