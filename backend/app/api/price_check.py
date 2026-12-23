from collections.abc import Iterator

import httpx
from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.api.schemas import PriceCheckRequest
from app.config import get_settings
from app.core.verdict import default_config
from app.db.session import get_session
from app.providers.frankfurter import FrankfurterClient
from app.providers.ppt import PPTClient
from app.providers.tcgdex import TCGdexClient
from app.services.price_check import Deps, run_price_check, utc_now

router = APIRouter(prefix="/api/v1")


def get_http() -> Iterator[httpx.Client]:
    s = get_settings()
    with httpx.Client(timeout=s.http_timeout_seconds, headers={"User-Agent": "deal-checker/0.1"}) as client:
        yield client


def get_deps(session: Session = Depends(get_session), http: httpx.Client = Depends(get_http)) -> Deps:
    s = get_settings()
    return Deps(
        session=session,
        tcgdex=TCGdexClient(http),
        ppt=PPTClient(http, s.pokemonpricetracker_api_key.get_secret_value()),
        fx=FrankfurterClient(http),
        settings=s,
        cfg=default_config(),
        now=utc_now(),
    )


@router.post("/price-check")
def price_check(req: PriceCheckRequest, deps: Deps = Depends(get_deps)) -> dict:
    return run_price_check(req, deps)
