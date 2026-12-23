"""Stage 1 probe: TCGdex catalogue, images and prices (no key).

Test cards chosen by the owner on 2026-12-23. Saves raw responses to
docs/stage1-samples/ and prints a short summary of what came back.

Run: cd backend && uv run python scripts/probe_tcgdex.py
"""

import json
from pathlib import Path

import httpx

BASE = "https://api.tcgdex.net/v2"
OUT = Path(__file__).resolve().parents[2] / "docs" / "stage1-samples"

# (label, language, card id). IDs found via /sets?name=... on 2026-12-23:
#   en me02 = Phantasmal Flames, ja M2 = インフェルノX (Inferno X)
CARDS = [
    ("EN Mega Charizard X ex #125 Phantasmal Flames", "en", "me02-125"),
    ("JA Mega Charizard X ex #110 Inferno X", "ja", "M2-110"),
]


def summarise(card: dict) -> None:
    print(f"  name={card.get('name')!r} number={card.get('localId')} rarity={card.get('rarity')}")
    print(f"  variants={card.get('variants')}")
    print(f"  image={card.get('image') or 'MISSING'}")
    pricing = card.get("pricing") or {}
    for source in ("tcgplayer", "cardmarket"):
        block = pricing.get(source)
        if not block:
            print(f"  {source}: none")
            continue
        prices = {k: v for k, v in block.items() if k not in ("updated", "unit")}
        print(f"  {source} ({block.get('unit')}, updated {block.get('updated')}): {json.dumps(prices)}")


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    with httpx.Client(timeout=15, headers={"User-Agent": "deal-checker-stage1-probe"}) as client:
        for label, lang, card_id in CARDS:
            url = f"{BASE}/{lang}/cards/{card_id}"
            resp = client.get(url)
            print(f"{label}\n  {url} -> HTTP {resp.status_code}")
            (OUT / f"tcgdex_{lang}_{card_id}.json").write_text(resp.text)
            if resp.status_code == 200:
                summarise(resp.json())


if __name__ == "__main__":
    main()
