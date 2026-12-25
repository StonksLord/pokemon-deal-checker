# Test fixtures

**These are test fixtures, not live data.** Never show them to a user as real prices.

`recorded_2026-12-23/` holds real API responses recorded by the Stage 1 probe scripts on
2026-12-23 (copied from `docs/stage1-samples/`). Tests serve them through a fake HTTP
transport, so tests never call the network or spend Pokemon Price Tracker credits.

| File | Recorded from |
|---|---|
| `tcgdex_en_me02-125.json` | TCGdex `/v2/en/cards/me02-125` |
| `tcgdex_ja_M2-110.json` | TCGdex `/v2/ja/cards/M2-110` |
| `tcgdex_en_me04-116.json` | TCGdex `/v2/en/cards/me04-116` |
| `ppt_probe_1.json` | PPT `/cards?tcgPlayerId=662184&includeEbay=true&limit=1` |
| `ppt_probe_2.json` | PPT `/cards?language=japanese&search=...&includeEbay=true&limit=3` (contains 655886) |
| `ppt_probe_3.json` | PPT `/sealed-products?search=30th Celebration Elite Trainer Box&limit=5` (contains 704143) |
| `frankfurter_*.json` | Frankfurter `/v2/rate/{base}/{quote}` |
| `tcgdex_en_sets.json`, `tcgdex_ja_sets.json` | TCGdex `/v2/{lang}/sets` |
| `tcgdex_en_sets_abbr_CRI.json` | TCGdex `/v2/en/sets?abbreviation.official=eq:CRI` |
| `tcgdex_en_set_me04.json`, `tcgdex_en_set_me02.json`, `tcgdex_ja_set_M2.json` | TCGdex `/v2/{lang}/sets/{id}` |
| `tcgdex_en_search_mega_greninja_ex*.json` | TCGdex `/v2/en/cards?name=mega greninja ex` (with and without `rarity=eq:Special illustration rare`) |
| `tcgdex_en_search_{greninja,charizard,moltres,articuno}.json`, `..._greninja_SIR.json` | TCGdex `/v2/en/cards?name=<word>` (word-based search, owner's failed SM210 promo case) |
| `tcgdex_en_series_tcgp.json` | TCGdex `/v2/en/series/tcgp` (TCG Pocket sets, excluded from matches) |
| `tcgdex_en_search_charizard_ex.json` | TCGdex `/v2/en/cards?name=charizard ex` (36 results incl. 7 Pocket) |
| `ppt_sets_japanese*.json` | PPT `/sets?language=japanese&limit=200` (offsets 0, 200, 400) |
| `ppt_sealed_search_phantasmal_flames.json` | PPT `/sealed-products?search=Phantasmal Flames&language=english&limit=10` (23 matches, 10 returned) |

Any fixture a test *modifies* in code (for example, adding a second printing) is marked
"DERIVED FIXTURE" at the point of modification.

### Added for the Stage 3 evaluation lookup fixes (TCGdex, recorded 2026-12-23)

| File | Source |
|---|---|
| `tcgdex_en_set_{swsh12.5,swsh12.5gg,30th,30th-c,smp,sv02}.json` | TCGdex `/v2/en/sets/{id}` (Crown Zenith and its Galarian Gallery, both 30th sets, SM promos, Paldea Evolved) |
| `tcgdex_en_sets_abbr_{CRZ,30C}.json` | TCGdex `/v2/en/sets?abbreviation.official=eq:{code}` (30C matches two sets) |
| `tcgdex_ja_set_{ADV4,XY2,XY9,M3,MC}.json` | TCGdex `/v2/ja/sets/{id}` (the Japanese sets with 80 official cards, plus MC; ADV4/XY2/XY9 have no card lists) |
| `tcgdex_en_search_magikarp{,_IR}.json` | TCGdex `/v2/en/cards?name=magikarp` (and with `rarity=eq:Illustration rare`) |
| `pokeapi_pokemon_species_names.csv` | PokéAPI data file `data/v2/csv/pokemon_species_names.csv` from its GitHub repository (decision 30) |
| `tcgdex_ja_search_charizard_katakana.json` | TCGdex `/v2/ja/cards?name=リザードン` |

