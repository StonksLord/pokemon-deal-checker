"""The Alembic migrations must build the same schema as the models, and money must round-trip exactly."""

from datetime import UTC, date, datetime
from decimal import Decimal

from alembic import command
from alembic.config import Config
from alembic.autogenerate import compare_metadata
from alembic.runtime.migration import MigrationContext
from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session

from app.config import BACKEND_DIR, get_settings
from app.db.models import Base, FxRate


def test_migrations_match_models(tmp_path, monkeypatch):
    url = f"sqlite:///{tmp_path / 'm.db'}"
    monkeypatch.setenv("DATABASE_URL", url)
    get_settings.cache_clear()
    try:
        cfg = Config(str(BACKEND_DIR / "alembic.ini"))
        cfg.set_main_option("script_location", str(BACKEND_DIR / "alembic"))
        command.upgrade(cfg, "head")
        engine = create_engine(url)
        with engine.connect() as conn:
            diff = compare_metadata(MigrationContext.configure(conn), Base.metadata)
        assert diff == []

        with Session(engine) as s:
            s.add(FxRate(base="USD", quote="MYR", rate=Decimal("4.18010000001"), rate_date=date(2026, 12, 23),
                         fetched_at=datetime(2026, 12, 23, tzinfo=UTC)))
            s.commit()
            row = s.scalar(select(FxRate))
            assert row.rate == Decimal("4.18010000001")  # exact, no float rounding
            assert row.fetched_at.tzinfo is not None
    finally:
        get_settings.cache_clear()
