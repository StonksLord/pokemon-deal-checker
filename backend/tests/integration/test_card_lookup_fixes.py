"""Stage 3 evaluation: the card-lookup gaps found on the owner's 30 listings (eval/listings.csv).
Recorded TCGdex fixtures only; no AI, no network."""
from app.services import card_search
from app.services import chat
from tests.integration.test_chat import FakeAI, reading, run


def test_full_rarity_names_become_abbreviations_or_are_left_out():
    assert card_search.rarity_token("Illustration Rare") == "IR"
    assert card_search.rarity_token("sir") == "SIR"
    assert card_search.rarity_token("Full Art Holo") is None  # unknown: never searched as part of the name


def test_set_names_with_a_series_prefix_or_alias(make_deps):
    d = make_deps()
    assert card_search.en_set_id_by_name(d, "Scarlet & Violet \u2013 Paldea Evolved") == "sv02"  # eval L16
    assert card_search.en_set_id_by_name(d, "Crown Zenith: Galarian Gallery") == "swsh12.5gg"  # L27
    assert card_search.en_set_id_by_name(d, "SV Obsidian Flames") == "sv03"  # L17's title
    assert card_search.en_set_id_by_name(d, "30th Anniversary") == "30th"  # alias (L11, L26)
    assert card_search.en_set_id_by_name(d, "Evolved") is None  # partial words never match


def test_galarian_gallery_numbers_are_found_in_the_gallery_set(make_deps):
    r = card_search.search_by_code(make_deps(), "en", "CRZ", "GG44", "GG70")  # eval L25
    assert [c.tcgdex_id for c in r.candidates] == ["swsh12.5gg-GG44"]


def test_a_code_shared_by_two_sets_finds_the_card_in_the_right_one(make_deps):
    r = card_search.search_by_code(make_deps(), "en", "30C", "150", "128")  # eval L26
    assert [c.tcgdex_id for c in r.candidates] == ["30th-150"]


def test_promo_codes_typed_alone(make_deps):
    d = make_deps()
    assert [c.tcgdex_id for c in card_search.search_cards(d, "en", "SM210").candidates] == ["smp-SM210"]  # L15
    assert [c.tcgdex_id for c in card_search.search_cards(d, "en", "sm 210").candidates] == ["smp-SM210"]


def test_japanese_cards_by_number_are_offered_for_confirmation(make_deps):
    d = make_deps()
    r = card_search.search_ja_by_number(d, "764", None)  # eval L21: MC is the only set that big
    assert [c.tcgdex_id for c in r.candidates] == ["MC-764"] and r.confirm
    r = card_search.search_ja_by_number(d, "110", "080")  # eval L10: two Mega-era sets have 80 cards
    assert {"M2-110", "M3-110"} <= {c.tcgdex_id for c in r.candidates}


def test_magikarp_listing_finds_its_card(make_deps):
    # eval L16: full rarity name + series-prefixed set name used to find nothing
    st = {"language": "en", "name": "Magikarp", "set_name": "Scarlet & Violet \u2013 Paldea Evolved", "set_code": None,
          "number": "203", "total": "193", "rarity": "Illustration Rare"}
    assert [c.tcgdex_id for c in chat.card_candidates(make_deps(), st).candidates] == ["sv02-203"]


def test_a_japanese_card_found_by_number_is_never_picked_automatically(make_deps, session):
    ai = FakeAI(reading(card_or_product_name="Pikachu", language="ja", card_number="764", set_name=None,
                        set_code=None, product_type="graded", grading_company="PSA", grade="10",
                        asking_price="2200", currency_as_written="$"))
    _, _, out = run(make_deps, session, ai, "2025 POKÉMON MC JAPANESE PIKACHU #764 PSA 10 $2,200")
    assert out["pending"]["field"] == "tcgdex_id"
    assert out["pending"]["question"].startswith("Is this the card?")
    assert [o["value"] for o in out["pending"]["options"]] == ["MC-764"]


def test_a_japanese_card_number_typed_alone_finds_it(make_deps, session):
    # owner's test: "mega charizard x ex japanese inferno x PSA 10" has no number, so the chat asks;
    # answering with just "764" (or "110/080") must work, not only the full code
    # no Pokémon name the app can translate, and no number: it has to ask
    ai = FakeAI(reading(card_or_product_name="Mystery promo", language="ja", card_number=None, set_name=None,
                        set_code=None, product_type="graded", grading_company="PSA", grade="10",
                        asking_price="2200", currency_as_written="AUD"))
    d, c, out = run(make_deps, session, ai, "japanese mystery promo PSA 10 2200aud")
    assert out["pending"]["field"] == "lookup_text" and "just 110/080" in out["pending"]["question"]
    chat.answer(d, ai, c, "764")
    out = chat.check_out(session, c)
    assert out["pending"]["field"] == "tcgdex_id" and [o["value"] for o in out["pending"]["options"]] == ["MC-764"]


def test_english_pokemon_names_translate_to_japanese(make_deps):
    from app.services import ja_names
    names = ja_names.species_names(make_deps())
    assert names["charizard"] == "\u30ea\u30b6\u30fc\u30c9\u30f3"  # リザードン
    assert "mr mime" in names and "pikachu" in names


def test_owners_listing_japanese_name_and_set_without_a_number(make_deps, session):
    # "mega charizard x ex japanese inferno x PSA 10 NM $1200aud" used to dead-end asking for the code
    ai = FakeAI(reading(card_or_product_name="Mega Charizard X ex", language="ja", set_name="Inferno X",
                        set_code=None, card_number=None, product_type="graded", grading_company="PSA",
                        grade="10", asking_price="1200", currency_as_written="AUD"))
    _, _, out = run(make_deps, session, ai, "mega charizard x ex japanese inferno x PSA 10 NM $1200aud")
    assert out["pending"]["field"] == "tcgdex_id"
    assert [o["value"] for o in out["pending"]["options"]] == ["M2-013", "M2-094", "M2-110", "M2-116"]


def test_no_pokemon_name_means_no_guess(make_deps):
    from app.services import ja_names
    assert ja_names.search_ja_by_english_name(make_deps(), "mystery promo card").candidates == []
