"""Stage 1 probe: Frankfurter exchange rates (v2 API, no key).

Fetches the pairs the app needs and saves the raw responses to
docs/stage1-samples/ so we can see the real response shape.

Run: cd backend && uv run python scripts/probe_frankfurter.py
"""

import json
from pathlib import Path

import httpx

BASE = "https://api.frankfurter.dev/v2"
OUT = Path(__file__).resolve().parents[2] / "docs" / "stage1-samples"
PAIRS = [("usd", "myr"), ("usd", "aud"), ("eur", "myr"), ("eur", "aud")]


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    with httpx.Client(timeout=10, headers={"User-Agent": "deal-checker-stage1-probe"}) as client:
        for base, quote in PAIRS:
            url = f"{BASE}/rate/{base}/{quote}"
            resp = client.get(url)
            print(f"{url} -> HTTP {resp.status_code}")
            body = resp.json()
            print("  ", json.dumps(body))
            (OUT / f"frankfurter_{base}_{quote}.json").write_text(json.dumps(body, indent=2))
        # One multi-quote call, to see the /rates shape too.
        resp = client.get(f"{BASE}/rates", params={"base": "usd", "quotes": "myr,aud"})
        print(f"{resp.request.url} -> HTTP {resp.status_code}")
        print("  ", resp.text[:500])
        (OUT / "frankfurter_rates_usd.json").write_text(resp.text)


if __name__ == "__main__":
    main()
