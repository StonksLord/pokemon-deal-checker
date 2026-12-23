"""App settings from environment / backend/.env. Secrets are SecretStr so they never print."""

from functools import lru_cache
from typing import Literal
from pathlib import Path

from pydantic import SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict

BACKEND_DIR = Path(__file__).resolve().parents[1]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=BACKEND_DIR / ".env", extra="ignore")

    database_url: str = f"sqlite:///{BACKEND_DIR / 'data' / 'app.db'}"
    pokemonpricetracker_api_key: SecretStr = SecretStr("")
    openai_api_key: SecretStr = SecretStr("")

    # Decision 29: what a bare "$" means. The owner's listings are mostly Australian, so AUD; shown in the chat
    # as an answered question that can be changed. Empty = always ask.
    bare_dollar_currency: Literal["AUD", "MYR", ""] = "AUD"

    # Comma-separated list of frontend origins allowed by CORS.
    cors_origins: str = "http://localhost:5173"

    http_timeout_seconds: float = 10.0
    price_cache_ttl_hours: int = 24
    catalogue_cache_ttl_hours: int = 24 * 7
    fx_cache_ttl_hours: int = 24

    # PPT bills a search on its `limit`, so each new sealed search costs this many credits
    # (free plan: 100 a day). Repeat searches within the cache time are free.
    ppt_sealed_search_limit: int = 10

    @property
    def cors_origin_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]


@lru_cache
def get_settings() -> Settings:
    return Settings()
