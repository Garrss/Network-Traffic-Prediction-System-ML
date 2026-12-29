from datetime import datetime, timedelta, timezone
from uuid import uuid4

import pytest
from alembic import command
from alembic.config import Config
from sqlalchemy import inspect, select
from sqlalchemy.exc import IntegrityError

from app import models as m
from app.config import BACKEND, load_settings
from app.database import build_engine, database_ready


def test_database_roundtrip():
    settings = load_settings()
    if settings.env == "neon":
        pytest.skip("DDL roundtrip is local only")
    engine = build_engine(settings)
    if engine is None:
        pytest.skip("CESNET_DATABASE_URL not configured")
    schema = "audit_" + uuid4().hex
    cfg = Config(str(BACKEND / "alembic.ini"))
    try:
        assert database_ready(engine)
        with engine.connect() as conn:
            # Transactional DDL. No public tables are selected or modified.
            conn.exec_driver_sql(f"CREATE SCHEMA {schema}")
            conn.exec_driver_sql(f"SET LOCAL search_path = {schema}")
            assert conn.exec_driver_sql("SELECT current_schema()").scalar_one() == schema
            cfg.attributes["connection"] = conn
            command.upgrade(cfg, "head")
            assert set(m.metadata.tables) <= set(inspect(conn).get_table_names(schema=schema))

            def add(table, **values):
                return conn.execute(table.insert().values(**values).returning(table.c.id)).scalar_one()

            now = datetime(2024, 6, 3, tzinfo=timezone.utc)
            add(m.institutions, id=1)
            add(m.institutions, id=2)
            model = add(m.models, name="fusion", version="test", configuration={})
            add(m.model_metrics, model_version_id=model, split="test", population="shared", metrics={})
            sim = add(m.simulations, institution_id=1, starts_at=now,
                      ends_at=now + timedelta(hours=1), settings={})
            run = dict(simulation_id=sim, target_time=now, mode="simulation",
                       source="inference", input_reference={})
            with pytest.raises(IntegrityError), conn.begin_nested():
                add(m.runs, institution_id=2, **run)
            rid = add(m.runs, institution_id=1, **run)
            with pytest.raises(IntegrityError), conn.begin_nested():
                add(m.runs, institution_id=1, **run)
            for invalid in (-1, float("nan"), float("inf")):
                with pytest.raises(IntegrityError), conn.begin_nested():
                    add(m.predictions, run_id=rid, model_version_id=model, predicted_bytes=invalid)
            pred = add(m.predictions, run_id=rid, model_version_id=model, predicted_bytes=123.5)
            add(m.explanations, prediction_id=pred, method="fusion", details={})
            alloc = add(m.allocations, prediction_id=pred, policy="fusion", parameters={}, reserved_bytes=370.5)
            add(m.results, allocation_id=alloc, actual_bytes=150)
            add(m.evaluations, simulation_id=sim, strategy="fusion", metrics={})
            assert conn.scalar(select(m.runs.c.target_time)) == now
            conn.execute(m.institutions.update().where(m.institutions.c.id == 2).values(display_name="test"))
            assert conn.scalar(m.institutions.delete().where(m.institutions.c.id == 2)
                               .returning(m.institutions.c.display_name)) == "test"
            command.downgrade(cfg, "base")
            assert set(inspect(conn).get_table_names(schema=schema)) == {"alembic_version"}
            command.upgrade(cfg, "head")
            conn.rollback()
            assert not inspect(conn).has_schema(schema)
    finally:
        engine.dispose()
