from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.cards import router as cards_router
from app.api.checks import router as checks_router
from app.api.price_check import router as price_check_router
from app.config import get_settings

app = FastAPI(title="Deal Checker API", version="0.1.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=get_settings().cors_origin_list,
    allow_methods=["GET", "POST"],
    allow_headers=["Content-Type", "Authorization"],
)
app.include_router(price_check_router)
app.include_router(cards_router)
app.include_router(checks_router)


@app.get("/api/v1/health")
def health() -> dict:
    return {"status": "ok"}
