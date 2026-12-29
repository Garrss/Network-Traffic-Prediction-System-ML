from alembic import context

from app.config import load_settings
from app.database import build_engine
from app.models import metadata


def migrate(connection):
    context.configure(connection=connection, target_metadata=metadata, compare_type=True)
    with context.begin_transaction():
        context.run_migrations()


provided = context.config.attributes.get("connection")
if provided is not None:
    migrate(provided)
else:
    engine = build_engine(load_settings(), direct=True)
    if engine is None:
        raise RuntimeError("Set CESNET_DATABASE_URL before running migrations")
    try:
        with engine.connect() as connection:
            migrate(connection)
    finally:
        engine.dispose()
