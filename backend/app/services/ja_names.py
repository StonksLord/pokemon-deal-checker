"""English card name -> Japanese cards (PLAN decision 30). TCGdex names Japanese cards in Japanese, so a
listing's "mega charizard x ex japanese inferno x" can't be matched directly. The Pokémon's Japanese name
comes from PokéAPI's species-names data file (one static CSV from its open-source repository, BSD licence;
downloaded once and cached, no API calls). Plain lookup, no AI, no guessing: if no Pokémon name is found
in the listing's card name, nothing is returned and the chat asks for the card number instead."""

import csv
import io
import re
from datetime import timedelta
from urllib.parse import quote

from app.providers.http import get_text
from app.providers.tcgdex import BASE_URL
from app.services import card_search
from app.services.cache import cached_fetch
from app.services.card_search import Candidate, SearchResult
from app.services.price_check import Deps

SOURCE_NAME = "PokéAPI species names"
NAMES_URL = "https://raw.githubusercontent.com/PokeAPI/pokeapi/master/data/v2/csv/pokemon_species_names.csv"
LANG_EN, LANG_JA_KANA = "9", "1"  # languages.csv: 9 = en, 1 = ja-hrkt (katakana, as printed on cards)
# Words in English card names with a fixed Japanese form on Japanese cards; others (ex, GX, V, X, Y) stay Latin.
JA_WORDS = {"mega": "メガ"}


def _norm(s: str) -> str:
    return " ".join(re.findall(r"[a-z0-9]+", s.lower().replace("'", "").replace("\u2019", "")))


def species_names(d: Deps) -> dict[str, str]:
    """English species name (normalised) -> Japanese katakana name, e.g. 'charizard' -> 'リザードン'."""
    c = cached_fetch(d.session, source="pokeapi", key="species-names", now=d.now,
                     ttl=timedelta(hours=d.settings.catalogue_cache_ttl_hours),
                     fetch=lambda: get_text(d.tcgdex.http, SOURCE_NAME, NAMES_URL))
    en: dict[str, str] = {}
    ja: dict[str, str] = {}
    for row in csv.DictReader(io.StringIO(c.text)):
        if row["local_language_id"] == LANG_EN:
            en[row["pokemon_species_id"]] = row["name"]
        elif row["local_language_id"] == LANG_JA_KANA:
            ja[row["pokemon_species_id"]] = row["name"]
    return {_norm(en[i]): ja[i] for i in en if i in ja and _norm(en[i])}


def search_ja_by_english_name(d: Deps, english: str, only_set_id: str | None = None) -> SearchResult:
    """Japanese cards for an English card name, optionally within one Japanese set. For the user to confirm."""
    res = SearchResult("name", confirm=True)
    name = f" {_norm(english)} "
    names = species_names(d)
    # the longest Pokémon name appearing as whole words ("mr mime" before "mime")
    species = max((s for s in names if f" {s} " in name), key=len, default=None)
    if species is None:
        return res
    katakana = names[species]
    extra = [w for w in name.replace(f" {species} ", " ").split() if w not in ("japanese", "jp", "ja", "card")]
    cards = card_search._get_json(d, f"search:ja:{katakana}", f"{BASE_URL}/ja/cards",
                                  d.settings.price_cache_ttl_hours, params={"name": katakana})
    if only_set_id:
        cards = [c for c in cards if c["id"].rsplit("-", 1)[0] == only_set_id]
    if cards and extra:
        # keep the cards whose names carry the most of the other words (Mega -> メガ, ex/X stay Latin)
        def score(c: dict) -> int:
            n = c["name"].lower()
            return sum(JA_WORDS.get(w, w) in n for w in extra)
        best = max(score(c) for c in cards)
        cards = [c for c in cards if score(c) == best]
    set_names = card_search._set_names(d, "ja")
    for c in cards[:card_search.MAX_RESULTS]:
        set_id = c["id"].rsplit("-", 1)[0]
        res.candidates.append(Candidate(c["id"], c["name"], set_id, set_names.get(set_id, set_id), c["localId"],
                                        card_search._image(c)))
    if len(cards) > card_search.MAX_RESULTS:
        res.notes.append(f"{len(cards)} Japanese cards match. Add the set or the card number to narrow it down.")
    return res
