from dataclasses import asdict
from typing import Literal

from fastapi import APIRouter, Depends, Query

from app.api.price_check import get_deps
from app.services.card_search import search_cards
from app.services.sealed_search import search_sealed
from app.services.price_check import Deps

router = APIRouter(prefix="/api/v1")


@router.get("/cards/search")
def card_search(
    q: str = Query(..., min_length=2, max_length=80),
    language: Literal["en", "ja"] = "en",
    deps: Deps = Depends(get_deps),
) -> dict:
    return asdict(search_cards(deps, language, q))


@router.get("/sealed/search")
def sealed_search(
    q: str = Query(..., min_length=2, max_length=80),
    language: Literal["en", "ja"] = "en",
    deps: Deps = Depends(get_deps),
) -> dict:
    return asdict(search_sealed(deps, language, q))
