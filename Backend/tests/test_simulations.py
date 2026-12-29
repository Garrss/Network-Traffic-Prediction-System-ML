import asyncio

import httpx
import pytest
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app import models as m
from app.config import load_settings
from app.database import get_session
from app.main import create_app
from app.traffic import CACHE

BASE = dict(id_institution=241, start="2024-07-10T12:00:00Z")


def call(app, route="", data=None, expected=200):
    async def perform():
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test") as client:
            return await client.request("GET" if data is None else "POST",
                                        "/api/v1/simulations" + route, json=data)
    r = asyncio.run(perform())
    assert r.status_code == expected, (r.status_code, r.text[:150])
    return r.json()


@pytest.fixture
def database():
    settings = load_settings()
    if not settings.database_url or not CACHE.exists():
        pytest.skip("Configured PostgreSQL and CESNET data required")
    pytest.importorskip("pandas")
    app = create_app(settings)
    engine = app.state.engine
    try:
        with engine.connect() as conn:
            tx = conn.begin()

            def testing_session():
                with Session(bind=conn, join_transaction_mode="create_savepoint") as session:
                    yield session

            app.dependency_overrides[get_session] = testing_session
            try:
                yield app, conn
            finally:
                tx.rollback()
    finally:
        engine.dispose()


def test_controls_persist_and_protect_progress(database):
    app, conn = database
    created = call(app, data=BASE, expected=201)
    assert created["status"] == "pending" and not created["rows"]
    assert created["metrics"]["congestion"] is None
    path = "/" + str(created["id"])
    assert call(app, "?limit=1")[0]["id"] == created["id"]

    def send(action, revision, expected=200):
        return call(app, path+"/control", dict(action=action, revision=revision), expected)

    assert send("start", 0)["status"] == "running"
    first = send("step", 1)
    assert first["elapsedHours"] == len(first["rows"]) == 1
    assert first["rows"][0]["observedBytes"] == 119643276
    send("step", 1, 409)
    assert send("pause", 2)["status"] == "paused"
    assert call(app, path)["rows"] == first["rows"]
    assert send("resume", 3)["status"] == "running"
    done = send("finish", 4)
    assert done["elapsedHours"] == len(done["rows"]) == 24
    assert done["status"] == "completed"
    assert done["metrics"]["congestion"] == .125
    assert done["metrics"]["reservedGB"] == pytest.approx(2.60818188743)
    assert call(app, path) == done
    send("cancel", 5, 409)
    assert conn.scalar(select(func.count()).select_from(m.runs)
                       .where(m.runs.c.simulation_id == done["id"])) == 24
    assert conn.scalar(select(m.evaluations.c.metrics)
                       .where(m.evaluations.c.simulation_id == done["id"])) == done["metrics"]


@pytest.mark.parametrize("hours,source,expected", [(48, "precomputed", 21), (72, "inference", 44)])
def test_rolling_gaps(database, hours, source, expected):
    if source == "inference":
        pytest.importorskip("torch")
        pytest.importorskip("xgboost")
    app, _ = database
    payload = dict(id_institution=8, start="2024-06-02T22:00Z", hours=hours, source=source,
                   population="shared", policy="hybrid")
    session = call(app, data=payload, expected=201)
    path = f"/{session['id']}"
    result = call(app, path+"/control", dict(action="finish", revision=0))
    assert result["metrics"]["targets"] == expected
    assert result["missingHours"] + result["excludedHours"] + expected == hours
    assert len(result["skipped"]) == hours-expected
    if source == "inference":
        assert {"hourStart": "2024-06-04T22:00:00Z", "reason": "missing_weekly"} in result["skipped"]
    assert call(app, path) == result


def test_cancel_and_validation(database):
    app, _ = database
    call(app, data=dict(BASE, hours=36), expected=422)
    call(app, data=dict(BASE, start="2024-07-14T00:00Z"), expected=422)
    call(app, data=dict(BASE, policy="hybrid"), expected=422)
    call(app, "/9223372036854775807", expected=404)
    created = call(app, data=dict(BASE, limit=.01), expected=201)
    path = f"/{created['id']}/control"
    one = call(app, path, dict(action="step", revision=0))
    assert one["status"] == "paused" and one["policy"] == "xgboost"
    cancelled = call(app, path, dict(action="cancel", revision=1))
    assert cancelled["status"] == "cancelled" and cancelled["rows"] == one["rows"]
    call(app, path, dict(action="finish", revision=2), expected=409)
