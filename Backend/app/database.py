import logging
from collections.abc import Iterator

from alembic.script import ScriptDirectory
from fastapi import HTTPException, Request
from sqlalchemy import Engine, create_engine, text
from sqlalchemy.engine import make_url
from sqlalchemy.orm import Session
from sqlalchemy.exc import ArgumentError, SQLAlchemyError
from sqlalchemy.pool import NullPool

from app.config import BACKEND, Settings
from app.models import metadata

EXPECTED_HEADS = set(ScriptDirectory(str(BACKEND / "migrations")).get_heads())


def build_engine(settings: Settings, *, direct: bool = False) -> Engine | None:
    neon = settings.env == "neon"
    secret = settings.database_direct_url if neon and direct else settings.database_url
    if not secret:
        if neon:
            raise ValueError("Missing Neon database URL for selected connection type")
        return None
    try:
        url = make_url(secret.get_secret_value())
        port = url.port
    except (ValueError, ArgumentError):
        raise ValueError("Invalid database URL") from None
    if url.drivername not in ("postgresql", "postgresql+psycopg") or not url.database:
        raise ValueError("Expected a PostgreSQL URL with database name")
    url = url.set(drivername="postgresql+psycopg")
    host = (url.host or "").lower()
    if not neon:
        if host.endswith(".neon.tech"):
            raise ValueError("Set CESNET_ENV=neon for Neon connections")
        return create_engine(url, pool_pre_ping=True, pool_size=5, max_overflow=5,
                             pool_timeout=3, hide_parameters=True,
                             connect_args={"connect_timeout": 3, "options": "-c timezone=UTC"})

    if (not host.endswith(".neon.tech") or url.database != "cesnet"
            or port not in (None, 5432) or not url.username or not url.password
            or url.query.get("sslmode") not in ("require", "verify-full")
            or set(url.query) - {"sslmode", "channel_binding", "sslrootcert"}
            or host.split(".")[0].endswith("-pooler") == direct):
        raise ValueError("Expected a TLS Neon cesnet URL with the correct pooling mode")
    if not direct and url.username != "cesnet_app":
        raise ValueError("Neon runtime requires the restricted cesnet_app role")
    other = settings.database_url if direct else settings.database_direct_url
    if other:
        try:
            counterpart = make_url(other.get_secret_value())
        except (ValueError, ArgumentError):
            raise ValueError("Invalid counterpart URL") from None
        pooled, owner = (counterpart, url) if direct else (url, counterpart)
        if owner.host != (pooled.host or "").replace("-pooler.", ".") or owner.database != pooled.database:
            raise ValueError("Neon endpoints must refer to the same branch and database")
    # Keep TLS connections warm for FastAPI. Migrations use a short-lived direct connection.
    pool = ({"poolclass": NullPool} if direct else
            {"pool_size": 3, "max_overflow": 2, "pool_timeout": 5, "pool_pre_ping": True})
    return create_engine(url, **pool, hide_parameters=True,
                         connect_args={"connect_timeout": 15, "prepare_threshold": None})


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
            versions, tables = conn.execute(text("""
                SELECT ARRAY(SELECT version_num FROM alembic_version),
                       ARRAY(SELECT tablename FROM pg_catalog.pg_tables
                             WHERE schemaname = current_schema())
            """)).one()
            return set(versions) == EXPECTED_HEADS and metadata.tables.keys() <= set(tables)
    except SQLAlchemyError as exc:
        logging.getLogger("cesnet.api").warning("Database unavailable (%s)", type(exc).__name__)
        return False
