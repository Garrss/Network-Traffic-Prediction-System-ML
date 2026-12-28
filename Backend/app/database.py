from collections.abc import Iterator

from fastapi import HTTPException, Request
from sqlalchemy import Engine, create_engine
from sqlalchemy.engine import make_url
from sqlalchemy.orm import Session

import logging

from alembic.migration import MigrationContext
from alembic.script import ScriptDirectory
from sqlalchemy import inspect
from sqlalchemy.exc import SQLAlchemyError

from app.config import BACKEND, Settings
from app.models import metadata

EXPECTED_HEADS = set(ScriptDirectory(str(BACKEND / "migrations")).get_heads())


def build_engine(settings: Settings) -> Engine | None:
    if settings.database_url is None:
        return None
    url = make_url(settings.database_url.get_secret_value())
    if url.drivername != "postgresql+psycopg" or not url.database:
        raise ValueError("Expected a postgresql+psycopg URL with database name")
    return create_engine(url, pool_pre_ping=True, pool_size=5, max_overflow=5,
                         pool_timeout=3, hide_parameters=True,
                         connect_args={"connect_timeout": 3, "options": "-c timezone=UTC"})


def get_session(request: Request) -> Iterator[Session]:
    engine = request.app.state.engine
    if engine is None:
        raise HTTPException(503, "Database not configured")
    with Session(engine) as session:
        # Write services explicitly commit. Closing rolls back unfinished work.
        yield session

def database_ready(engine: Engine | None) -> bool:
    if engine is None:
        return False
    try:
        with engine.connect() as conn:
            current = MigrationContext.configure(conn).get_current_heads()
            return (set(current) == EXPECTED_HEADS
                    and metadata.tables.keys() <= set(inspect(conn).get_table_names()))
    except SQLAlchemyError as exc:
        logging.getLogger("cesnet.api").warning("Database unavailable (%s)", type(exc).__name__)
        return False
