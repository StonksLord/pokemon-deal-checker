"""Chat endpoints: start a deal check from listing text, answer its questions, reopen past checks."""

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from app.ai.client import AiClient, AiError, OpenAIClient
from app.api.price_check import get_deps
from app.config import get_settings
from app.db.models import DealCheck
from app.services import chat
from app.services.price_check import Deps

router = APIRouter(prefix="/api/v1")


def get_ai() -> AiClient | None:
    try:
        return OpenAIClient(get_settings().openai_api_key.get_secret_value())
    except AiError:
        return None


class StartIn(BaseModel):
    text: str = Field(..., min_length=2, max_length=4000)


class AnswerIn(BaseModel):
    value: str = Field(..., min_length=1, max_length=200)


def _get(deps: Deps, check_id: int) -> DealCheck:
    check = deps.session.get(DealCheck, check_id)
    if check is None:
        raise HTTPException(404, "No such check.")
    return check


@router.post("/checks")
def start(body: StartIn, deps: Deps = Depends(get_deps), ai: AiClient | None = Depends(get_ai)) -> dict:
    check = chat.start_check(deps, ai, body.text, defer_explain=True)
    return chat.check_out(deps.session, check)


@router.post("/checks/{check_id}/answer")
def answer(check_id: int, body: AnswerIn, deps: Deps = Depends(get_deps),
           ai: AiClient | None = Depends(get_ai)) -> dict:
    check = _get(deps, check_id)
    try:
        chat.answer(deps, ai, check, body.value, defer_explain=True)
    except chat.AnswerError as exc:
        raise HTTPException(422, str(exc)) from exc
    return chat.check_out(deps.session, check)


class ChangeIn(BaseModel):
    field: str = Field(..., min_length=1, max_length=40)


@router.post("/checks/{check_id}/change")
def change(check_id: int, body: ChangeIn, deps: Deps = Depends(get_deps),
           ai: AiClient | None = Depends(get_ai)) -> dict:
    check = _get(deps, check_id)
    try:
        chat.change_answer(deps, ai, check, body.field, defer_explain=True)
    except chat.AnswerError as exc:
        raise HTTPException(422, str(exc)) from exc
    return chat.check_out(deps.session, check)


@router.post("/checks/{check_id}/explain")
def explain(check_id: int, deps: Deps = Depends(get_deps), ai: AiClient | None = Depends(get_ai)) -> dict:
    """The AI explanation for a priced check, fetched after the numbers are on screen (Doherty, 2A)."""
    return chat.check_out(deps.session, chat.explain_check(deps, ai, _get(deps, check_id)))


@router.get("/checks")
def list_checks(deps: Deps = Depends(get_deps)) -> dict:
    return {"checks": chat.list_checks(deps.session), "ai_usage_today": chat.usage_today(deps.session, deps.now)}


@router.get("/checks/{check_id}")
def get_check(check_id: int, deps: Deps = Depends(get_deps)) -> dict:
    return chat.check_out(deps.session, _get(deps, check_id))
