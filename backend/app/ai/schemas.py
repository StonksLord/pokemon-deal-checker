"""Strict output schemas for the model (SPEC §6 "Details to extract").

Every field is required-but-nullable: null means "the listing doesn't say".
The model only READS the listing. It never supplies a market price, exchange rate or
percentage; asking price/shipping are copied from the listing as digits and then
validated by the backend before use.
"""

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field


class Strict(BaseModel):
    model_config = ConfigDict(extra="forbid")


class ExtractedDeal(Strict):
    is_pokemon_tcg_listing: bool = Field(description="False if this is not a Pokemon trading card listing at all.")
    is_bundle_of_different_items: bool = Field(
        description="True if the listing sells several DIFFERENT cards/products together for one price "
        "(a lot, binder, collection). False for one item, or several copies of the same item.")
    product_type: Literal["raw", "graded", "sealed", "unknown"] = Field(
        description="raw = ungraded single card; graded = card in a grading slab (PSA, CGC, BGS...); "
        "sealed = unopened product (ETB, booster box, bundle, pack...).")
    card_or_product_name: str | None = Field(
        description="Official English name with slang expanded (e.g. 'zard' -> 'Charizard', 'greninja ex' -> "
        "'Greninja ex'; keep 'Mega' and 'ex'). For sealed: the product name, e.g. 'Phantasmal Flames Elite "
        "Trainer Box'. Null if not stated.")
    set_name: str | None = Field(description="Set name as stated (e.g. 'Chaos Rising', '151', 'Inferno X'), including "
                                 "anniversary or celebration sets ('30th Anniversary', 'Celebrations'). Null if not stated.")
    set_code: str | None = Field(description="Set code printed on the card if stated (e.g. 'CRI', 'MEW', 'M2'). Null if not stated.")
    card_number: str | None = Field(description="Card number as written, e.g. '116/086' or '116'. Null if not stated.")
    rarity: str | None = Field(description="Rarity or its abbreviation as written, e.g. 'SIR', 'IR', 'SAR'. Null if not stated.")
    language: Literal["en", "ja", "other", "unknown"] = Field(
        description="Card language if stated or clearly implied ('JP', 'Japanese' -> ja; 'EN', 'English' -> en). "
        "Any other card language (Thai, Korean, Chinese, Indonesian, German...) -> other. Otherwise unknown.")
    variant: str | None = Field(description="Finish/printing if stated: holo, reverse holo, full art, 1st edition... Null if not.")
    condition: Literal["NM", "LP", "MP", "HP", "DMG", "unknown"] = Field(
        description="Raw card condition if stated ('mint', 'near mint' -> NM; 'light play' -> LP). Otherwise unknown.")
    grading_company: Literal["PSA", "CGC", "BGS", "SGC", "TAG", "ACE", "other"] | None = Field(
        description="Grading company for graded cards. Null if not graded or not stated.")
    grade: str | None = Field(description="Grade number only, e.g. '10' or '9.5'. Null if not stated.")
    cert_number: str | None = Field(description="Grading certificate number if stated. Null if not.")
    asking_price: str | None = Field(
        description="The seller's asking price as plain digits with optional decimals, no currency or words "
        "(e.g. 'RM130 nego' -> '130', '1.2k' -> '1200'). Null if no price is stated.")
    currency_as_written: str | None = Field(
        description="The currency marker exactly as written next to the price, e.g. 'RM', 'MYR', '$', 'A$', "
        "'AUD', 'USD', 'US$'. Null if none is written.")
    price_is_per_item: bool | None = Field(
        description="For quantity > 1: true if the price is for each item ('each', 'ea', '/pc'), false if for all. "
        "Null if quantity is 1 or it's not clear.")
    shipping_cost: str | None = Field(
        description="Shipping cost as plain digits if stated (free shipping -> '0'). Null if not stated.")
    quantity: int | None = Field(description="Number of identical items for sale. Null if not stated (means 1).")


class Explanation(Strict):
    summary: str = Field(
        description="1-2 plain sentences on WHY the verdict came out this way. Do not restate the market price, "
        "total cost or percentage (they are shown above). Use ONLY numbers that appear in the facts given, "
        "written exactly as given. Never say a card is authentic, genuine or real.")
    checks_before_buying: list[str] = Field(
        description="3-5 short, practical things to check before buying this kind of item (e.g. photos of "
        "front/back and corners, slab and cert lookup for graded, shrink wrap for sealed). No numbers. "
        "Never claim anything is authentic.")
