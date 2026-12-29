import asyncio
from uuid import uuid4

import httpx
import pytest
from sqlalchemy import func, select

from app import models as m
from app.automatic import poll
from app.sync_models import register

BASE = dict(id_institution=241, start="2024-07-10T12:00Z", auto_start=False)


def call(app, route="", data=None, status=200):
    async def perform():
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test") as client:
            return await client.request("GET" if data is None else "POST",
                                        "/api/v1/automatic" + route, json=data)
    response = asyncio.run(perform())
    assert response.status_code == status, response.text[:200]
    return response.json()


def test_control_and_history(database):
    pytest.importorskip("torch")
    pytest.importorskip("xgboost")
    app, conn = database
    job = call(app, data=BASE, status=201)
    path = "/" + str(job["id"])
    assert job["status"] == "paused" and job["nextRunAt"] is None
    first = call(app, path+"/control", dict(action="run_now", revision=0))
    assert first["elapsedHours"] == 1 and first["status"] == "paused"
    row, = first["rows"]
    assert row["predictedBytes"] == pytest.approx(22118877.13, abs=1000)
    assert row["reservedBytes"] == pytest.approx(row["predictedBytes"]*3)
    assert "observedBytes" not in row
    explanation = call(app, path+f"/runs/{row['runId']}/explanation")
    assert len(explanation["factors"]) == 49
    call(app, path+"/control", dict(action="run_now", revision=0), 409)
    assert call(app, path) == first
    running = call(app, path+"/control", dict(action="resume", revision=1))
    assert running["nextRunAt"] and running["status"] == "running"
    paused = call(app, path+"/control", dict(action="pause", revision=2))
    assert paused["nextRunAt"] is None
    cancelled = call(app, path+"/control", dict(action="cancel", revision=3))
    assert cancelled["rows"] == first["rows"] and cancelled["status"] == "cancelled"
    call(app, path+"/control", dict(action="resume", revision=4), 409)
    assert conn.scalar(select(func.count()).select_from(m.runs).where(
        m.runs.c.schedule_id == job["id"], m.runs.c.mode == "automatic")) == 1


def test_due_worker_in_isolated_schema(database):
    app, conn = database
    if app.state.settings.env != "local":
        pytest.skip("Isolated DDL worker test is local only")
    pytest.importorskip("torch")
    pytest.importorskip("xgboost")
    root = app.state.settings.artifact_root
    schema = "worker_" + uuid4().hex
    conn.exec_driver_sql("CREATE SCHEMA " + schema)
    conn.exec_driver_sql("SET LOCAL search_path = " + schema)
    m.metadata.create_all(conn)
    conn.execute(m.institutions.insert().values(id=8))
    register(conn, root)
    assert poll(conn, root) > 0
    job = call(app, data=dict(id_institution=8, start="2024-06-03T12:00Z", hours=1), status=201)
    assert poll(conn, root) == 0
    assert poll(conn, root) > 0
    result = call(app, "/" + str(job["id"]))
    assert result["status"] == "completed" and result["predictions"] == 1
    assert result["rows"][0]["fallback"]
    assert result["nextTarget"] is None and result["nextRunAt"] is None
    job = call(app, data=dict(id_institution=8, start="2024-06-04T22:00Z", hours=24), status=201)
    assert poll(conn, root) == 0
    assert poll(conn, root) > 0
    skipped = call(app, "/" + str(job["id"]))
    assert skipped["skipped"][0]["reason"] == "missing_weekly"
    assert skipped["predictions"] == 0 and skipped["elapsedHours"] == 1


def test_invalid_schedule(database):
    app, _ = database
    for override in (dict(hours=2), dict(interval_seconds=0), dict(start="2024-07-10T12:45Z"),
                     dict(start="2024-07-14T19:00Z"), dict(limit=.25), dict(auto_start="false")):
        call(app, data=BASE | override, status=422)
    call(app, data=BASE | dict(id_institution=999999), status=404)


def test_failed_tick_preserves_hour(database, monkeypatch):
    app, _ = database
    created = call(app, data=BASE, status=201)
    path = f"/{created['id']}/control"

    def broken(*args):
        raise ValueError("private details")

    with monkeypatch.context() as patch:
        patch.setattr("app.automatic.forecast", broken)
        failed = call(app, path, dict(action="run_now", revision=0))
    assert failed["status"] == "failed" and not failed["elapsedHours"]
    assert "private details" not in failed["error"]
    retry = call(app, path, dict(action="resume", revision=1))
    assert retry["status"] == "running" and retry["nextTarget"] == created["nextTarget"]


def test_worker_recovers_pending_job_after_restart(database, monkeypatch):
    app, conn = database
    if app.state.settings.env != "local":
        pytest.skip("Isolated DDL worker test is local only")
    pytest.importorskip("torch")
    pytest.importorskip("xgboost")
    schema = "lifespan_" + uuid4().hex
    conn.exec_driver_sql("CREATE SCHEMA " + schema)
    conn.exec_driver_sql("SET LOCAL search_path = " + schema)
    m.metadata.create_all(conn)
    conn.execute(m.institutions.insert().values(id=241))
    register(conn, app.state.settings.artifact_root)
    job = call(app, data=dict(BASE, auto_start=True, interval_seconds=5, limit=.01), status=201)
    app.state.engine = conn  # confine the real worker to the rollback transaction

    async def cycle():
        done = asyncio.Event()
        loop = asyncio.get_running_loop()

        def observed_poll(engine, root):
            delay = poll(engine, root)
            if delay == 0:
                loop.call_soon_threadsafe(done.set)
            return delay

        monkeypatch.setattr("app.automatic.poll", observed_poll)
        async with app.router.lifespan_context(app):
            await asyncio.wait_for(done.wait(), timeout=20)

    asyncio.run(cycle())
    first = call(app, "/" + str(job["id"]))
    assert first["elapsedHours"] == 1 and first["policy"] == "xgboost"
    asyncio.run(cycle())
    second = call(app, "/" + str(job["id"]))
    assert second["elapsedHours"] == 2 and second["rows"][0] == first["rows"][0]
    assert second["rows"][1]["hourStart"] == "2024-07-10T13:00:00Z"
