import asyncio
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from math import fsum, sqrt
from types import SimpleNamespace
from uuid import uuid4

import httpx
import pytest
from sqlalchemy import func, select
from sqlalchemy.exc import OperationalError
from sqlalchemy.schema import CreateSchema, DropSchema

from app import models as m
from app.automatic import poll, worker
from app.main import create_app
from app.automatic_api import Result, bandwidth_summary, compare, evaluate_session, observations
from app.sync_models import register
from app.traffic import HOUR, TrafficRepository

BASE = dict(id_institution=241, start="2024-07-10T12:00Z", auto_start=False)


def call(app, route="", data=None, status=200):
    async def perform():
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test") as client:
            return await client.request("GET" if data is None else "POST",
                                        "/api/v1/automatic" + route, json=data)
    response = asyncio.run(perform())
    assert response.status_code == status, response.text[:200]
    assert response.headers["cache-control"] == "no-store"
    if status == 503:
        assert response.headers["retry-after"] == "2"
    return response.json()


def test_legacy_schedule_identity(database):
    app, conn = database
    job = call(app, data=BASE, status=201)
    path = "/" + str(job["id"])
    jobs = m.schedules
    where = jobs.c.id == job["id"]
    settings = conn.scalar(select(jobs.c.settings).where(where))
    del settings["sessionKey"]
    conn.execute(jobs.update().where(where).values(settings=settings))
    legacy = call(app, path)
    assert legacy["sessionKey"] and legacy["sessionKey"] != job["sessionKey"]
    call(app, path+"/control", dict(action="cancel", revision=0, sessionKey=job["sessionKey"]), 409)
    cancelled = call(app, path+"/control", dict(action="cancel", revision=0, sessionKey=legacy["sessionKey"]))
    assert cancelled["sessionKey"] == legacy["sessionKey"] and cancelled["status"] == "cancelled"


def test_control_and_history(database):
    pytest.importorskip("torch")
    pytest.importorskip("xgboost")
    app, conn = database
    job = call(app, data=BASE, status=201)
    path = "/" + str(job["id"])
    assert job["status"] == "paused" and job["nextRunAt"] is None
    assert call(app, path)["sessionKey"] == job["sessionKey"]
    assert any(item["id"] == job["id"] and item["sessionKey"] == job["sessionKey"] for item in call(app))
    call(app, path+"/control", dict(action="cancel", revision=0, sessionKey="other"), 409)
    first = call(app, path+"/control", dict(action="run_now", revision=0, sessionKey=job["sessionKey"]))
    assert first["sessionKey"] == job["sessionKey"]
    assert first["elapsedHours"] == 1 and first["status"] == "paused"
    row, = first["rows"]
    assert row["predictedBytes"] == pytest.approx(22118877.13, abs=1000)
    assert row["reservedBytes"] == pytest.approx(row["predictedBytes"]*3)
    assert row["allocation"]["source"] == "fusion"
    assert row["allocation"]["marginBytes"] == pytest.approx(row["predictedBytes"]*2)
    assert row["reservedMbps"] == pytest.approx(row["reservedBytes"]*8/3.6e9)
    assert "capacityUse" not in row and first["bandwidth"]["congestion"] is None
    assert "observedBytes" not in row
    explanation = call(app, path+f"/runs/{row['runId']}/explanation")
    assert len(explanation["factors"]) == 49
    assert explanation["scheduleId"] == job["id"]
    assert explanation["sessionKey"] == job["sessionKey"]
    assert explanation["id_institution"] == BASE["id_institution"]
    for field in ("runId", "hourStart", "previousBytes", "predictedBytes", "model"):
        assert explanation[field] == row[field]
    assert "observedBytes" not in explanation
    assert explanation["previousBytes"] + explanation["changeBytes"] == pytest.approx(row["predictedBytes"])
    other = call(app, data=BASE, status=201)
    call(app, f"/{other['id']}/runs/{row['runId']}/explanation", status=404)
    call(app, path+"/control", dict(action="run_now", revision=0), 409)
    assert call(app, path) == first
    running = call(app, path+"/control", dict(action="resume", revision=1))
    assert running["nextRunAt"] and running["status"] == "running"
    paused = call(app, path+"/control", dict(action="pause", revision=2))
    assert paused["nextRunAt"] is None
    cancelled = call(app, path+"/control", dict(action="cancel", revision=3))
    assert call(app, path+f"/runs/{row['runId']}/explanation") == explanation
    assert cancelled["rows"] == [dict(row, observationStatus="cancelled")]
    assert cancelled["status"] == "cancelled" and cancelled["observationsReceived"] == 0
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
    xai = call(app, f"/{job['id']}/runs/{result['rows'][0]['runId']}/explanation")
    assert xai["model"] == "XGBoost Fallback" and xai["xgbWeight"] == 1
    assert len(xai["factors"]) == 25 and xai["lstmMethod"] is None
    assert result["nextObservationAt"] and result["observationsReceived"] == 0
    assert "observedBytes" not in result["rows"][0]
    assert result["nextTarget"] is None and result["nextRunAt"] is None
    job = call(app, data=dict(id_institution=8, start="2024-06-04T22:00Z", hours=24), status=201)
    assert poll(conn, root) == 0
    assert poll(conn, root) > 0
    result = call(app, "/" + str(job["id"]))
    assert not result["skipped"]
    assert "bytes_lag_168h" in result["rows"][0]["missingFeatures"]
    assert result["predictions"] == result["elapsedHours"] == 1


def test_invalid_schedule(database):
    app, _ = database
    for override in (dict(hours=2), dict(interval_seconds=0), dict(start="2024-07-10T12:45Z"),
                     dict(start="2024-07-14T19:00Z"), dict(limit=.25), dict(auto_start="false")):
        call(app, data=BASE | override, status=422)
    call(app, data=BASE | dict(id_institution=999999), status=404)


def test_create_retry_preserves_identity_and_current_state(database):
    app, conn = database
    payload = dict(BASE, request_id=str(uuid4()))
    job = call(app, data=payload, status=201)
    assert call(app, data=payload, status=201) == job
    path = f"/{job['id']}/control"
    call(app, path, dict(action="cancel", revision=0))
    retry = call(app, data=payload, status=201)
    assert retry["status"] == "cancelled" and retry["id"] == job["id"]
    for override in (dict(hours=1), dict(limit=.01), dict(auto_start=True)):
        call(app, data=payload | override, status=409)
    assert conn.scalar(select(func.count()).select_from(m.schedules).where(
        m.schedules.c.settings["requestId"].as_string() == payload["request_id"])) == 1
    call(app, data=dict(BASE, request_id="invalid"), status=422)


def test_concurrent_create_and_workers_after_reconnect(database):
    original, _ = database
    settings = original.state.settings
    if settings.env != "local":
        pytest.skip("Concurrent schema test is local only")
    pytest.importorskip("torch")
    pytest.importorskip("xgboost")
    schema = "race_" + uuid4().hex

    def isolated_app():
        app = create_app(settings)
        app.state.engine = app.state.engine.execution_options(schema_translate_map={None: schema})
        return app

    app = isolated_app()
    with app.state.engine.begin() as conn:
        conn.execute(CreateSchema(schema))
        m.metadata.create_all(conn)
        conn.execute(m.institutions.insert().values(id=241))
        register(conn, settings.artifact_root)
    try:
        payload = dict(BASE, auto_start=True, request_id=str(uuid4()))
        with ThreadPoolExecutor(2) as pool:
            a, b = pool.map(lambda _: call(app, data=payload, status=201), range(2))
            assert a["id"] == b["id"] and a["sessionKey"] == b["sessionKey"]
            app.state.engine.dispose()
            app = isolated_app()
            delays = list(pool.map(lambda _: poll(app.state.engine, settings.artifact_root), range(2)))
            assert delays.count(0) == 1
        result = call(app, "/" + str(a["id"]))
        assert len(call(app)) == 1
        assert result["elapsedHours"] == len(result["rows"]) == 1
    finally:
        with app.state.engine.begin() as conn:
            conn.execute(DropSchema(schema, cascade=True))
        app.state.engine.dispose()


def test_partial_run_rollback_retry_and_two_tabs(database, monkeypatch):
    pytest.importorskip("torch")
    pytest.importorskip("xgboost")
    from app import automatic
    app, conn = database
    root = app.state.settings.artifact_root
    job = call(app, data=BASE, status=201)
    path = f"/{job['id']}/control"
    original = automatic.forecast

    def fail_after_write(*args):
        original(*args)
        raise RuntimeError("interrupted")

    count = select(func.count()).select_from(m.runs).where(m.runs.c.schedule_id == job["id"])
    with monkeypatch.context() as patch:
        patch.setattr(automatic, "forecast", fail_after_write)
        failed = call(app, path, dict(action="run_now", revision=0))
    assert failed["status"] == "failed" and failed["nextTarget"] == job["nextTarget"]
    assert conn.scalar(count) == 0
    retried = call(app, path, dict(action="run_now", revision=1))
    assert retried["status"] == "paused" and retried["elapsedHours"] == 1
    call(app, path, dict(action="run_now", revision=1), 409)
    call(app, path, dict(action="resume", revision=2))
    call(app, path, dict(action="pause", revision=3))
    assert poll(conn, root, schedule_id=job["id"]) > 0
    call(app, path, dict(action="resume", revision=4))
    assert poll(conn, root, schedule_id=job["id"]) == 0
    assert poll(conn, root, schedule_id=job["id"]) > 0
    call(app, path, dict(action="cancel", revision=5), 409)
    ended = call(app, path, dict(action="cancel", revision=6))
    assert ended["status"] == "cancelled" and ended["nextRunAt"] is None
    assert poll(conn, root, schedule_id=job["id"]) > 0
    assert conn.scalar(count) == len(ended["rows"]) == 2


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


def test_worker_recovers_after_database_outage(monkeypatch):
    attempts = []
    state = SimpleNamespace(stop_automatic=False, automatic_wake=asyncio.Event(),
                            engine=None, settings=SimpleNamespace(artifact_root=None))

    def unavailable_once(engine, root):
        attempts.append(1)
        if len(attempts) == 1:
            raise ConnectionError("offline")
        state.stop_automatic = True
        return 900

    monkeypatch.setattr("app.automatic.poll", unavailable_once)
    async def run():
        await asyncio.wait_for(worker(SimpleNamespace(state=state)), timeout=5)
    asyncio.run(run())
    assert len(attempts) == 2


def test_worker_recovers_pending_job_after_restart(database, monkeypatch):
    app, conn = database
    pytest.importorskip("torch")
    pytest.importorskip("xgboost")
    job = call(app, data=dict(BASE, auto_start=True, interval_seconds=5, limit=.01), status=201)
    app.state.engine = conn  # confine the real worker to the rollback transaction

    async def cycle():
        done = asyncio.Event()
        loop = asyncio.get_running_loop()

        def observed_poll(engine, root):
            delay = poll(engine, root, schedule_id=job["id"])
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
    assert second["elapsedHours"] == 2 and second["observationsReceived"] == 1
    actual = second["rows"][1]["previousBytes"]
    error = first["rows"][0]["predictedBytes"] - actual
    delta = actual - first["rows"][0]["reservedBytes"]
    usage = dict(wasteBytes=max(-delta, 0), shortfallBytes=max(delta, 0), congested=delta > 0)
    assert second["bandwidth"]["evaluatedHours"] == 1
    assert second["bandwidth"]["congestion"] == float(delta > 0)
    assert "capacityUse" not in second["rows"][1]
    assert second["rows"][0] == dict(first["rows"][0], observationStatus="available", capacityUse=usage,
                                      observedBytes=actual, errorBytes=error, absoluteErrorBytes=abs(error))
    assert second["comparison"]["evaluatedHours"] == 1
    assert second["comparison"]["maeBytes"] == abs(error)
    evaluation = second["evaluation"]
    assert evaluation["sharedHours"] == 1
    assert evaluation["deployed"] == [dict(second["comparison"], model="XGBoost", biasBytes=error)]
    assert len(evaluation["shared"]) == 4
    assert evaluation["shared"][1] == evaluation["deployed"][0]
    assert call(app, "/" + str(job["id"]))["evaluation"] == evaluation
    assert "observedBytes" not in second["rows"][1]
    assert second["rows"][1]["hourStart"] == "2024-07-10T13:00:00Z"


def test_final_observation_release(database):
    pytest.importorskip("torch")
    pytest.importorskip("xgboost")
    app, conn = database
    job = call(app, data=dict(BASE, hours=1), status=201)
    path = "/" + str(job["id"])
    first = call(app, path+"/control", dict(action="run_now", revision=0))
    assert first["nextObservationAt"] and first["status"] == "completed"
    assert first["rows"][0]["observationStatus"] == "pending"
    assert "observedBytes" not in first["rows"][0]
    assert "errorBytes" not in first["rows"][0]
    assert first["evaluation"] == dict(deployed=[], shared=[], sharedHours=0, legacyHours=0)
    assert first["comparison"] == dict(evaluatedHours=0, maeBytes=None, rmseBytes=None, wape=None)
    jobs = m.schedules
    where = jobs.c.id == job["id"]
    settings = conn.scalar(select(jobs.c.settings).where(where))
    settings["finalObservationAt"] = "2024-07-10T13:00:00Z"
    conn.execute(jobs.update().where(where).values(settings=settings))
    closed = call(app, path)
    assert closed["evaluation"]["deployed"][0]["model"] == "Fusion 50/50"
    assert closed["evaluation"]["shared"][-1] == closed["evaluation"]["deployed"][0]
    assert closed["bandwidth"]["evaluatedHours"] == 1
    assert closed["rows"][0]["allocation"] == first["rows"][0]["allocation"]
    assert closed["observationsReceived"] == 1 and closed["nextObservationAt"] is None
    assert closed["rows"][0]["observedBytes"] > 0
    row = closed["rows"][0]
    error = row["predictedBytes"] - row["observedBytes"]
    assert row["errorBytes"] == error
    assert closed["comparison"]["wape"] == pytest.approx(abs(error) / row["observedBytes"])
    assert closed["revision"] == first["revision"] and closed == call(app, path)


def test_skipped_tick_closes_prior_hour_and_distinguishes_zero(monkeypatch):
    start = datetime(2024, 7, 10, tzinfo=timezone.utc)
    job = SimpleNamespace(starts_at=start, elapsed=3, status="paused", institution_id=241)
    rows = [SimpleNamespace(hourStart=start + timedelta(hours=i)) for i in range(2)]

    def history(self, inst, begin, end):
        assert (inst, begin, end) == (241, start, start + timedelta(hours=2))
        return SimpleNamespace(to_pylist=lambda: [{"time": start, "n_bytes": 0}])

    monkeypatch.setattr("app.automatic_api.TrafficRepository.history", history)
    assert observations(job, rows, start, start) is None
    assert [(r.observationStatus, r.observedBytes) for r in rows] == [("available", 0), ("missing", None)]


def test_comparison_excludes_unreleased_hours_and_counts_zero():
    def point(i, status, predicted, actual=None):
        return Result(runId=i, hourStart=datetime(2024, 7, 10, i, tzinfo=timezone.utc),
                      model="XGBoost", observedHours24=24, previousBytes=999, predictedBytes=predicted,
                      reservedBytes=1500, reservedMbps=1, fallback=False,
                      observationStatus=status, observedBytes=actual)

    zero = point(0, "available", 4, 0)
    assert compare([zero]).wape is None
    lower = point(1, "available", 7, 10)
    ignored = [point(i, status, 500) for i, status in enumerate(
        ["pending", "missing", "cancelled", "unavailable"], 2)]
    metrics = compare([zero, lower, *ignored])
    assert (zero.errorBytes, lower.errorBytes, lower.absoluteErrorBytes) == (4, -3, 3)
    assert metrics.evaluatedHours == 2 and metrics.maeBytes == 3.5
    assert metrics.rmseBytes == pytest.approx(12.5**.5)
    assert metrics.wape == pytest.approx(.7)
    assert all(r.errorBytes is None and r.absoluteErrorBytes is None for r in ignored)


def test_bandwidth_release_zero_exact_and_shortfall():
    def point(i, status, actual=None):
        return Result(runId=i, hourStart=datetime(2024, 7, 10, i, tzinfo=timezone.utc),
                      model="XGBoost", observedHours24=24, previousBytes=999, predictedBytes=800,
                      reservedBytes=1000, reservedMbps=8000/3.6e9, fallback=False,
                      observationStatus=status, observedBytes=actual)

    ignored = [point(i, status) for i, status in enumerate(
        ["pending", "missing", "cancelled", "unavailable"])]
    config = dict(margin="multiplier", parameter=2)
    assert bandwidth_summary(ignored, config).wasteBytes is None
    rows = [point(4, "available", 0), point(5, "available", 1000), point(6, "available", 1001)]
    summary = bandwidth_summary(rows + ignored, config)
    assert summary.reservedBytes == 7000
    assert summary.evaluatedHours == 3 and summary.congestedHours == 1
    assert summary.congestion == 1/3 and summary.wasteBytes == 1000 and summary.shortfallBytes == 1
    assert not rows[1].capacityUse.congested
    assert all(row.capacityUse is None for row in ignored)


def test_one_percent_saved_margin(database):
    pytest.importorskip("xgboost")
    app, _ = database
    job = call(app, data=dict(BASE, limit=.01), status=201)
    result = call(app, f"/{job['id']}/control", dict(action="run_now", revision=0))
    row, = result["rows"]
    basis = row["allocation"]
    assert result["bandwidth"]["marginMethod"] == "residual_quantile"
    assert result["bandwidth"]["marginParameter"] == .99
    assert result["policy"] == basis["source"] == "xgboost"
    assert basis["baseBytes"] == row["predictedBytes"]
    assert basis["baseBytes"] + basis["marginBytes"] == pytest.approx(row["reservedBytes"])
    assert result["bandwidth"]["reservedBytes"] == row["reservedBytes"]


def test_session_scores_share_only_complete_released_hours():
    def row(i, actual, outputs, status="available", fallback=False):
        return Result(runId=i, hourStart=datetime(2024, 7, 10, i, tzinfo=timezone.utc),
                      model="XGBoost Fallback" if fallback else "Fusion 50/50",
                      observedHours24=23 if fallback else 24, previousBytes=7, predictedBytes=10,
                      reservedBytes=30, reservedMbps=240/3.6e9, fallback=fallback,
                      observationStatus=status, observedBytes=actual, modelOutputs=outputs)

    full = dict(xgbBytes=8, lstmBytes=12, fusionBytes=10)
    incomplete = dict(xgbBytes=10, lstmBytes=None, fusionBytes=None)
    rows = [row(0, 0, full), row(1, 20, full), row(2, 100, None),
            row(3, 0, incomplete, fallback=True)]
    rows.extend(row(i, None, full, status) for i, status in enumerate(
        ["pending", "missing", "unavailable", "cancelled"], 4))
    scores = evaluate_session(rows)
    assert scores.sharedHours == 2 and scores.legacyHours == 1
    assert [s.evaluatedHours for s in scores.deployed] == [3, 1]
    assert scores.deployed[1].wape is None
    assert [s.biasBytes for s in scores.shared] == [-3, -2, 2, 0]
    assert all(s.evaluatedHours == 2 and s.maeBytes == 10 and s.wape == 1 for s in scores.shared)
    assert scores.shared[1].rmseBytes == pytest.approx(104**.5)
    assert evaluate_session([rows[2]]).shared == []


def test_storage_outage_does_not_consume_or_fail_hour(database, monkeypatch):
    app, _ = database
    job = call(app, data=BASE, status=201)
    path = f"/{job['id']}"
    before = call(app, path)
    missing = call(app, "/2147483647", status=404)
    assert missing["code"] == "schedule_not_found"

    def unavailable(*args):
        raise OperationalError("private query", {}, RuntimeError("private details"))

    with monkeypatch.context() as patch:
        patch.setattr("app.automatic.forecast", unavailable)
        error = call(app, path + "/control", dict(action="run_now", revision=0), 503)
    assert error == dict(error="Schedule database unavailable", code="service_unavailable",
                         recovery="retry_read")
    assert call(app, path) == before
    conflict = call(app, path + "/control", dict(action="resume", revision=1), 409)
    assert conflict["recovery"] == "refresh"
    assert call(app, path + "/control", dict(action="resume", revision=0))["revision"] == 1
    invalid = call(app, path + "/control", dict(action="bad", revision=1), 422)
    assert invalid["code"] == "invalid_request" and invalid["recovery"] == "review_settings"


@pytest.mark.parametrize("hours", [24, 48, 72])
@pytest.mark.parametrize("limit,model,factors", [(.01, "XGBoost", 25), (.05, "Fusion 50/50", 49)])
def test_complete_local_session(database, hours, limit, model, factors):
    """Check the full schedule against Parquet, independent of API-derived metrics."""
    app, conn = database
    if app.state.settings.env != "local":
        pytest.skip("Full duration matrix runs on the local profile only")
    pytest.importorskip("torch")
    pytest.importorskip("xgboost")
    start = datetime.fromisoformat(BASE["start"])
    history = TrafficRepository().history(BASE["id_institution"], start-HOUR, start+hours*HOUR)
    actual = {r["time"]: r["n_bytes"] for r in history.to_pylist()}
    assert len(actual) == hours + 1
    job = call(app, data=dict(BASE, hours=hours, limit=limit), status=201)
    path = f"/{job['id']}"
    for i in range(hours):
        control = dict(action="run_now", revision=i, sessionKey=job["sessionKey"])
        state = call(app, path+"/control", control)
        assert state["status"] == ("completed" if i == hours-1 else "paused")
        assert state["revision"] == state["elapsedHours"] == len(state["rows"]) == i+1
        assert state["observationsReceived"] == state["bandwidth"]["evaluatedHours"] == i
        current = state["rows"][-1]
        assert current["observationStatus"] == "pending"
        assert not {"observedBytes", "capacityUse", "errorBytes"} & current.keys()
        assert current["previousBytes"] == actual[start+(i-1)*HOUR]
    assert state["nextObservationAt"] and not state["skipped"]
    call(app, path+"/control", control, 409)

    # Advance only the release deadline, inside the fixture's rollback transaction.
    jobs = m.schedules
    where = jobs.c.id == job["id"]
    settings = conn.scalar(select(jobs.c.settings).where(where))
    settings["finalObservationAt"] = (start+hours*HOUR).isoformat()
    conn.execute(jobs.update().where(where).values(settings=settings))
    final = call(app, path)
    assert final == call(app, path)
    assert final["nextObservationAt"] is None
    rows = final["rows"]
    assert len({r["runId"] for r in rows}) == hours
    errors, surplus = [], []
    for i, row in enumerate(rows):
        t = start+i*HOUR
        assert datetime.fromisoformat(row["hourStart"]) == t
        assert row["model"] == model and row["observedBytes"] == actual[t]
        assert row["reservedBytes"] >= row["predictedBytes"]
        errors.append(row["predictedBytes"] - actual[t])
        surplus.append(row["reservedBytes"] - actual[t])
    assert final["comparison"] == pytest.approx(dict(
        evaluatedHours=hours, maeBytes=fsum(map(abs, errors))/hours,
        rmseBytes=sqrt(fsum(e*e for e in errors)/hours),
        wape=fsum(map(abs, errors))/sum(actual[start+i*HOUR] for i in range(hours))))
    bandwidth = final["bandwidth"]
    assert bandwidth["congestion"] == pytest.approx(sum(v < 0 for v in surplus)/hours)
    assert bandwidth["wasteBytes"] == pytest.approx(fsum(max(0, v) for v in surplus))
    assert bandwidth["shortfallBytes"] == pytest.approx(fsum(max(0, -v) for v in surplus))
    evaluation = final["evaluation"]
    assert evaluation["sharedHours"] == hours
    assert len(evaluation["shared"]) == 4
    assert evaluation["deployed"] == [r for r in evaluation["shared"] if r["model"] == model]
    for row in (rows[0], rows[-1]):
        xai = call(app, path+f"/runs/{row['runId']}/explanation")
        assert xai["hourStart"] == row["hourStart"] and xai["model"] == model
        assert len(xai["factors"]) == factors
        assert xai["previousBytes"]+xai["changeBytes"] == pytest.approx(row["predictedBytes"])
