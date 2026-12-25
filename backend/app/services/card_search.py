"""Find TCGdex cards from what's printed on the card or from a name. No AI, no guessing:
a code lookup returns one exact card (or explains why not); a name search returns
candidates for the user to tap (SPEC §6: show images, let the user pick).

Code examples:  "CRI EN 116/086", "CRI 116/086", "M2 110/080", "116/086 CRI"
Name examples:  "mega greninja ex SIR", "mega charizard x ex 125"
"""

import re
import tomllib
from dataclasses import dataclass, field
from datetime import timedelta
from functools import lru_cache
from pathlib import Path
from urllib.parse import quote

from app.core.money import loads_decimal
from app.providers.base import NotFound, ProviderError
from app.providers.http import get_text
from app.providers.tcgdex import BASE_URL, SOURCE_NAME
from app.services.cache import cached_fetch
from app.services.price_check import Deps

RARITY_FILE = Path(__file__).resolve().parents[2] / "config" / "rarity_abbreviations.toml"
ALIASES_FILE = Path(__file__).resolve().parents[2] / "config" / "set_aliases.toml"
MAX_RESULTS = 24

_NUM = r"[A-Za-z]{0,3}\d{1,4}"
CODE_FIRST = re.compile(rf"^\s*([A-Za-z0-9]{{1,8}})\s+(?:(?:EN|JP|JA)\s+)?({_NUM})\s*/\s*({_NUM})\s*$", re.I)
NUMBER_FIRST = re.compile(rf"^\s*({_NUM})\s*/\s*({_NUM})\s+([A-Za-z0-9]{{1,8}})(?:\s+(?:EN|JP|JA))?\s*$", re.I)


@lru_cache
def rarity_abbreviations() -> dict[str, str]:
    return {k.upper(): v for k, v in tomllib.loads(RARITY_FILE.read_text())["abbreviations"].items()}


@lru_cache
def set_aliases() -> dict[str, str]:
    """Seller's set name (normalised) -> TCGdex set ID, for names that differ from TCGdex's."""
    return {_norm(k): v for k, v in tomllib.loads(ALIASES_FILE.read_text())["aliases"].items()}


def rarity_token(rarity: str | None) -> str | None:
    """A rarity as a search word: its abbreviation ('Illustration Rare' -> 'IR', 'SIR' -> 'SIR'), or None
    for rarities we don't know, which would otherwise be searched as if they were part of the card name."""
    if not rarity:
        return None
    r = rarity.strip()
    abbr = rarity_abbreviations()
    if r.upper() in abbr:
        return r.upper()
    return next((k for k, v in abbr.items() if v.lower() == r.lower()), None)


@dataclass
class Candidate:
    tcgdex_id: str
    name: str
    set_id: str
    set_name: str
    number: str
    image_url: str | None


@dataclass
class SearchResult:
    query_type: str  # code | name
    candidates: list[Candidate] = field(default_factory=list)
    notes: list[str] = field(default_factory=list)
    # True when the match rests on the number alone (the name couldn't be checked): even a single
    # candidate must be shown for the user to confirm, never picked automatically.
    confirm: bool = False


def parse_code(q: str) -> tuple[str, str, str] | None:
    """-> (set_code, number, total) or None if q isn't a card code."""
    if m := CODE_FIRST.match(q):
        return m.group(1), m.group(2), m.group(3)
    if m := NUMBER_FIRST.match(q):
        return m.group(3), m.group(1), m.group(2)
    return None


def _same_number(a: str, b: str) -> bool:
    """'022' == '22'; 'TG01' == 'TG1'. Letter prefixes must match exactly."""
    ma, mb = re.match(r"^([A-Za-z]*)(\d+)$", a), re.match(r"^([A-Za-z]*)(\d+)$", b)
    if not (ma and mb):
        return a.lower() == b.lower()
    return ma.group(1).lower() == mb.group(1).lower() and int(ma.group(2)) == int(mb.group(2))


def _get_json(d: Deps, key: str, url: str, ttl_hours: int, params: dict | None = None):
    c = cached_fetch(d.session, source="tcgdex", key=key, ttl=timedelta(hours=ttl_hours), now=d.now,
                     fetch=lambda: get_text(d.tcgdex.http, SOURCE_NAME, url, params=params))
    return loads_decimal(c.text)


def _set_names(d: Deps, lang: str) -> dict[str, str]:
    sets = _get_json(d, f"sets:{lang}", f"{BASE_URL}/{lang}/sets", d.settings.catalogue_cache_ttl_hours)
    return {s["id"]: s["name"] for s in sets}


def pocket_set_ids(d: Deps, lang: str) -> set[str]:
    """TCG Pocket is a digital-only game; its cards must never be offered as matches.
    TCGdex groups its sets under the `tcgp` series (English only; Japanese returns 404)."""
    try:
        serie = _get_json(d, f"series:{lang}:tcgp", f"{BASE_URL}/{lang}/series/tcgp", d.settings.catalogue_cache_ttl_hours)
    except NotFound:
        return set()
    return {s["id"] for s in serie.get("sets", [])}


def _image(card: dict) -> str | None:
    return f"{card['image']}/high.webp" if card.get("image") else None


def _get_set(d: Deps, lang: str, set_id: str) -> dict:
    return _get_json(d, f"set:{lang}:{set_id}", f"{BASE_URL}/{lang}/sets/{quote(set_id, safe='')}",
                     d.settings.catalogue_cache_ttl_hours)


def _resolve_sets(d: Deps, lang: str, code: str) -> list[dict]:
    """Every set printed with this code. Usually one; some codes are shared (30C is on both 30th sets)."""
    ttl = d.settings.catalogue_cache_ttl_hours
    if lang == "en":
        found = _get_json(d, f"set-abbr:en:{code.upper()}", f"{BASE_URL}/en/sets", ttl,
                          params={"abbreviation.official": f"eq:{code.upper()}"})
        return [_get_set(d, lang, f["id"]) for f in found[:4]]
    # Japanese sets have no abbreviation field; their IDs are the printed codes (e.g. M2, SV2a).
    ids = {i.lower(): i for i in _set_names(d, lang)}
    set_id = ids.get(code.lower())
    return [_get_set(d, lang, set_id)] if set_id else []


def _resolve_set(d: Deps, lang: str, code: str) -> dict | None:
    sets = _resolve_sets(d, lang, code)
    return sets[0] if len(sets) == 1 else None


GALLERY = re.compile(r"^(GG|TG)\d", re.I)


def _card_in_set_or_gallery(d: Deps, lang: str, s: dict, number: str, total: str | None, label: str) -> SearchResult:
    """Galarian Gallery (GG..) and Trainer Gallery (TG..) cards live in separate TCGdex sets
    ('swsh12.5' -> 'swsh12.5gg', 'swsh9' -> 'swsh9tg'), so look there when the main set lacks the number."""
    res = card_in_set(s, number, total, label)
    if res.candidates or not (m := GALLERY.match(number)):
        return res
    try:
        sub = _get_set(d, lang, f"{s['id']}{m.group(1).lower()}")
    except NotFound:
        return res
    sub_res = card_in_set(sub, number, None, label)
    return sub_res if sub_res.candidates else res


def search_by_code(d: Deps, lang: str, set_code: str, number: str, total: str | None) -> SearchResult:
    sets = _resolve_sets(d, lang, set_code)
    lang_name = "English" if lang == "en" else "Japanese"
    if not sets:
        res = SearchResult("code")
        res.notes.append(f"No {lang_name} set has the code '{set_code.upper()}'. Check the code, or search by name.")
        return res
    results = [_card_in_set_or_gallery(d, lang, s, number, total, set_code.upper()) for s in sets]
    if len(results) == 1:
        return results[0]
    hits = [r for r in results if r.candidates]
    if len(hits) == 1:
        return hits[0]
    merged = SearchResult("code")  # shared code: the number exists in several sets, so the user picks
    for r in hits or results:
        merged.candidates += r.candidates
        merged.notes += [] if hits else r.notes
    return merged


def search_in_set_id(d: Deps, lang: str, set_id: str, number: str, total: str | None = None) -> SearchResult:
    s = _get_set(d, lang, set_id)
    return _card_in_set_or_gallery(d, lang, s, number, total, s.get("name", set_id))


# Black Star promos: the code printed on the card -> TCGdex promo set. SM/SWSH/XY/BW keep their letters in
# the card number ("SM210"); SVP and MEP number plainly ("085").
PROMO_SETS = {"SM": "smp", "SWSH": "swshp", "XY": "xyp", "BW": "bwp", "SVP": "svp", "MEP": "mep"}
PROMO_CODE = re.compile(r"^\s*(SWSH|SVP|MEP|SM|XY|BW)\s*[-#]?\s*(\d{1,4})\s*$", re.I)


def search_promo(d: Deps, prefix: str, num: str) -> SearchResult:
    p = prefix.upper()
    number = num if p in ("SVP", "MEP") else f"{p}{num}"
    return search_in_set_id(d, "en", PROMO_SETS[p], number)


def search_ja_by_number(d: Deps, number: str, total: str | None) -> SearchResult:
    """Japanese card from its number when only an English name is known (TCGdex names Japanese cards in
    Japanese, so the name can't be checked). Looks in the Japanese sets whose official count matches the
    /total, or that are big enough for the number. Always returned for the user to confirm."""
    res = SearchResult("code", confirm=True)
    if not number.isdigit():
        return res
    sets = _get_json(d, "sets:ja", f"{BASE_URL}/ja/sets", d.settings.catalogue_cache_ttl_hours)
    if total and total.isdigit():
        pool = [s for s in sets if (s.get("cardCount") or {}).get("official") == int(total)]
    else:
        pool = [s for s in sets if ((s.get("cardCount") or {}).get("total") or 0) >= int(number)]
    if not pool or len(pool) > 12:  # too many sets to be useful: ask for the code instead
        return res
    for s in pool:
        res.candidates += card_in_set(_get_set(d, "ja", s["id"]), number, None, s["id"]).candidates
    return res


def card_in_set(s: dict, number: str, total: str | None, label: str) -> SearchResult:
    res = SearchResult("code")
    match = [c for c in s.get("cards", []) if _same_number(c["localId"], number)]
    if not match:
        res.notes.append(f"{s['name']} ({label}) has no card numbered {number}.")
        return res
    official = (s.get("cardCount") or {}).get("official")
    if official and total and total.isdigit() and int(total) != int(official):
        res.notes.append(f"The card says /{total}, but {s['name']} has {official} official cards. "
                         "Please check this is the right card.")
    c = match[0]
    res.candidates.append(Candidate(c["id"], c["name"], s["id"], s["name"], c["localId"], _image(c)))
    return res


NUMBER_TOKEN = re.compile(r"^#?([A-Za-z]{0,5}\d{1,4}[A-Za-z]?)(?:/[A-Za-z]{0,5}\d{1,4})?$")
STOPWORDS = {"and", "card", "cards"}


def _name_tokens(text: str) -> list[str]:
    """'Moltres, Zapdos & Articuno-GX' -> ['moltres', 'zapdos', 'articuno', 'gx'] (punctuation ignored)."""
    return [t for t in re.findall(r"[^\W_]+", text.lower()) if t not in STOPWORDS]


def search_by_name(d: Deps, lang: str, q: str, only_set_id: str | None = None) -> SearchResult:
    """Word-based name search. TCGdex's own name filter matches one phrase exactly, so a listing's
    'Moltres, Zapdos & Articuno' or 'mega charizard ex' would miss 'Moltres & Zapdos & Articuno GX' and
    'Mega Charizard X ex'. Instead: ask TCGdex for the most distinctive word, then keep the cards whose
    names contain the most of the user's words. Card numbers (125, SM210, TG05) narrow the result."""
    res = SearchResult("name")
    rarities = rarity_abbreviations()
    rarity, numbers, words = None, [], []
    for w in q.split():
        if w.upper() in rarities:
            rarity = rarity or rarities[w.upper()]
        elif (m := NUMBER_TOKEN.match(w)) and any(ch.isdigit() for ch in m.group(1)):
            numbers.append(m.group(1))
        else:
            words.append(w)
    tokens = _name_tokens(" ".join(words))
    lookup = max((t for t in tokens if len(t) >= 3), key=len, default=None)
    if lookup is None:
        res.notes.append("Type a card name (e.g. mega greninja ex) or the code at the bottom of the card "
                         "(e.g. CRI EN 116/086).")
        return res
    name = " ".join(words).strip()

    ttl = d.settings.price_cache_ttl_hours
    params = {"name": lookup}
    if rarity:
        params["rarity"] = f"eq:{rarity}"
    cards = _get_json(d, f"search:{lang}:{lookup}:{rarity or ''}", f"{BASE_URL}/{lang}/cards", ttl, params=params)
    if rarity and not cards:
        res.notes.append(f"No '{name}' card with rarity {rarity}. Showing all rarities instead.")
        cards = _get_json(d, f"search:{lang}:{lookup}:", f"{BASE_URL}/{lang}/cards", ttl, params={"name": lookup})

    pocket = pocket_set_ids(d, lang)
    cards = [c for c in cards if c["id"].rsplit("-", 1)[0] not in pocket]
    # Keep the cards matching the most of the user's words (extra words like "gold" don't zero it out).
    if cards and len(tokens) > 1:
        scored = [(sum(t in set(_name_tokens(c["name"])) for t in tokens), c) for c in cards]
        best = max(score for score, _ in scored)
        cards = [c for score, c in scored if score == best]
    if only_set_id:
        in_set = [c for c in cards if c["id"].rsplit("-", 1)[0] == only_set_id]
        if in_set:
            cards = in_set
    if numbers:
        narrowed = [c for c in cards if any(_same_number(c["localId"], n) for n in numbers)]
        if narrowed:
            cards = narrowed
    if not cards and lang == "ja":
        res.notes.append("Japanese cards are named in Japanese on TCGdex, so English names won't match. "
                         "Try the code at the bottom of the card instead (e.g. M2 110/080).")
    elif not cards:
        res.notes.append(f"No card found for '{name}'.")
    if len(cards) > MAX_RESULTS:
        res.notes.append(f"{len(cards)} cards match. Showing the first {MAX_RESULTS}. "
                         "Add the rarity (e.g. SIR) or card number to narrow it down.")
    set_names = _set_names(d, lang)
    for c in cards[:MAX_RESULTS]:
        set_id = c["id"].rsplit("-", 1)[0]
        res.candidates.append(Candidate(c["id"], c["name"], set_id, set_names.get(set_id, set_id),
                                        c["localId"], _image(c)))
    return res


def search_cards(d: Deps, lang: str, q: str) -> SearchResult:
    try:
        if lang == "en" and (m := PROMO_CODE.match(q)):  # "SM210", "SWSH 050", "SVP 085"
            return search_promo(d, m.group(1), m.group(2))
        if code := parse_code(q):
            return search_by_code(d, lang, *code)
        return search_by_name(d, lang, q)
    except NotFound:
        return SearchResult("code" if parse_code(q) else "name", notes=["TCGdex has nothing matching that."])
    except ProviderError as exc:
        return SearchResult("code" if parse_code(q) else "name", notes=[exc.user_message])


def _norm(name: str) -> str:
    return re.sub(r"[^a-z0-9]", "", name.lower())


def _name_variants(name: str):
    """Ways sellers write a set name: as is, with a series in front ('Scarlet & Violet – Paldea Evolved',
    'SV Obsidian Flames', 'Crown Zenith: Galarian Gallery'), so also the part after the separator and the
    name with leading words dropped. Each variant must still match a whole set name exactly."""
    yield name
    parts = [p for p in re.split(r"\s*[\u2013\u2014:|]\s*|\s+-\s+", name) if p.strip()]
    if len(parts) > 1:
        yield parts[-1]
        yield parts[0]
    words = name.split()
    for i in range(1, len(words)):
        yield " ".join(words[i:])


def en_set_id_by_name(d: Deps, name: str) -> str | None:
    """English set name -> TCGdex set ID. Exact (normalised) matches only, no fuzzy guessing: tries the
    owner's alias list, then the name variants above, and stops at the first variant naming one set."""
    names = _set_names(d, "en")
    for variant in _name_variants(name):
        if (alias := set_aliases().get(_norm(variant))) and alias in names:
            return alias
        target = _norm(variant)
        hits = [sid for sid, sname in names.items() if _norm(sname) == target]
        if len(hits) == 1:
            return hits[0]
        if len(hits) > 1:
            return None
    return None


def ja_set_id_by_english_name(d: Deps, name: str) -> str | None:
    """English name of a Japanese set -> TCGdex JA set ID, via PPT's Japanese set list, whose names
    carry the printed code ("M2: Inferno X"). Costs 3 PPT credits per week (cached 7 days).
    PPT's list ends at Dec 2025 (PLAN decision 26), so newer sets return None."""
    sets: list[dict] = []
    for offset in (0, 200, 400):
        c = cached_fetch(d.session, source="ppt", key=f"sets:ja:{offset}",
                         ttl=timedelta(hours=d.settings.catalogue_cache_ttl_hours), now=d.now,
                         fetch=lambda o=offset: d.ppt.sets_text("ja", o))
        sets += loads_decimal(c.text).get("data") or []
    target = _norm(name)
    codes = set()
    for s in sets:
        m = re.match(r"^([A-Za-z0-9+\-]+):\s*(.+)$", s.get("name", ""))
        if m and (_norm(m.group(2)) == target or _norm(m.group(1)) == target):
            codes.add(m.group(1).lower())
    if len(codes) != 1:
        return None
    ids = {i.lower(): i for i in _set_names(d, "ja")}
    return ids.get(codes.pop())
