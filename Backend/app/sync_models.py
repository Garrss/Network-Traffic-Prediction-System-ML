"""Register the immutable model references used by saved simulations."""
from hashlib import sha256

from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert

from app.artifacts import FILES, model_checks
from app.config import load_settings
from app.database import build_engine
from app.models import models

SOURCES = ("fusion", "xgboost", "lstm", "previous_hour", "train_p99")


def version(root):
    return sha256((root / FILES["configuration"]).read_bytes()).hexdigest()


def register(conn, root):
    if not all(model_checks(root).values()):
        raise ValueError("Verify model artifacts before registration")
    digest = version(root)
    rows = [dict(name=name, version=digest, configuration={
        "configuration": FILES["configuration"].as_posix(), "unit": "bytes",
        "horizonHours": 1, "baseline": name in ("previous_hour", "train_p99"),
    }) for name in SOURCES]
    result = conn.execute(insert(models).values(rows).on_conflict_do_nothing(
        index_elements=["name", "version"]).returning(models.c.id))
    added = len(result.all())
    registered = dict(conn.execute(select(models.c.name, models.c.configuration)
                                   .where(models.c.version == digest)).all())
    if any(registered.get(row["name"]) != row["configuration"] for row in rows):
        raise ValueError("Unexpected existing model metadata")
    return added


if __name__ == "__main__":
    settings = load_settings()
    engine = build_engine(settings, direct=True)
    if engine is None:
        raise RuntimeError("Database not configured")
    try:
        with engine.begin() as conn:
            added = register(conn, settings.artifact_root)
        print(f"{settings.env}: {added} added, {len(SOURCES)} verified")
    finally:
        engine.dispose()
