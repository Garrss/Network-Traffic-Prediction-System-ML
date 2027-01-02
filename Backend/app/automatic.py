"""Durable, non-overlapping CESNET replay jobs. Each tick forecasts exactly one hour."""
import asyncio
import logging
from datetime import timedelta

from fastapi import HTTPException
from sqlalchemy import func, insert, select, update
from sqlalchemy.exc import InterfaceError, OperationalError, TimeoutError as PoolTimeout
from sqlalchemy.orm import Session

from app import models as m
from app.bandwidth import profiles, reserve
from app.inference_api import engine_for_root, run
from app.simulation import snapshot
from app.traffic import HOUR, TrafficRepository

log = logging.getLogger("cesnet.api")
jobs = m.schedules


def forecast(db, root, job, target):
    config = job.settings
    if snapshot(root) != config["snapshot"]:
        raise HTTPException(409, "Research bundle changed. Create a new schedule.")
    inst = job.institution_id
    raw = TrafficRepository().history(inst, target - 168*HOUR, target).to_pylist()
    history = {r["time"]: r for r in raw}
    if target - HOUR not in history:
        return "missing_previous"

    # The 1% winner is XGBoost, so explain XGBoost itself even for a full window.
    cfg = config["allocation"]
    choice = "XGBoost" if cfg["policy"] == "xgboost" else "Auto"
    pred = run(engine_for_root(root), inst, target, history, choice, True)
    decision = reserve(pred, profiles(root)[inst], cfg)
    model_id = db.scalar(select(m.models.c.id).where(
        m.models.c.name == decision.source, m.models.c.version == config["snapshot"]["version"]))
    if model_id is None:
        raise HTTPException(503, "Model reference unavailable")
    run_id = db.scalar(insert(m.runs).values(
        schedule_id=job.id, institution_id=inst, target_time=target, mode="automatic", source="inference",
        input_reference={"windowHours": 168, "missingFeatures": pred.missingFeatures, "observedHours24": pred.observedHours24,
                         "previousBytes": pred.previousBytes, "model": pred.model,
                         "modelOutputs": pred.model_dump(include={"xgbBytes", "lstmBytes", "fusionBytes"})}
    ).returning(m.runs.c.id))
    prediction = db.scalar(insert(m.predictions).values(
        run_id=run_id, model_version_id=model_id, predicted_bytes=pred.predictedBytes,
        fallback_reason="incomplete_24h" if pred.fallback else None
    ).returning(m.predictions.c.id))
    db.execute(insert(m.allocations).values(
        prediction_id=prediction, policy=decision.policy, reserved_bytes=decision.reservedBytes,
        parameters=decision.model_dump(exclude={"hourStart", "reservedBytes", "policy"})))
    db.execute(insert(m.explanations).values(
        prediction_id=prediction, method="TreeSHAP" if not pred.explanation.lstmWeight else "TreeSHAP+IG",
        details=pred.explanation.model_dump()))
    return None


def tick(db, root, job):
    """Caller owns a FOR UPDATE lock. A failed forecast must not consume its hour."""
    target = job.starts_at + job.elapsed * HOUR
    try:
        with db.begin_nested():
            skipped = forecast(db, root, job, target)
    except (OperationalError, InterfaceError, PoolTimeout):
        # Roll back the whole tick. The worker can retry the same due hour after reconnecting.
        raise
    except Exception as exc:
        log.warning("Automatic schedule %s failed (%s)", job.id, type(exc).__name__)
        message = exc.detail if isinstance(exc, HTTPException) else "Automatic inference unavailable"
        values = dict(status="failed", next_run_at=None, error=message)
    else:
        elapsed = job.elapsed + 1
        status = "completed" if elapsed == job.hours else ("running" if job.status == "running" else "paused")
        due = func.clock_timestamp() + timedelta(seconds=job.interval_seconds) if status == "running" else None
        values = dict(status=status, next_run_at=due, elapsed=elapsed, error=None)
        if status == "completed" and not skipped:
            # No next tick closes the last forecast. Persist its deadline across restarts.
            release = db.scalar(select(func.clock_timestamp())) + timedelta(seconds=job.interval_seconds)
            values["settings"] = {**job.settings, "finalObservationAt": release.isoformat()}
        if skipped:
            values["skipped"] = [*job.skipped, {"hourStart": target.isoformat(), "reason": skipped}]
    return db.execute(update(jobs).where(jobs.c.id == job.id)
                      .values(**values, revision=job.revision+1).returning(jobs)).one()


def poll(engine, root, *, schedule_id=None):
    with Session(engine) as db, db.begin():
        running = jobs.c.status == "running"
        if schedule_id is not None:
            running &= jobs.c.id == schedule_id
        due = db.execute(select(jobs).where(running, jobs.c.next_run_at <= func.clock_timestamp())
                         .order_by(jobs.c.next_run_at, jobs.c.id).limit(1)
                         .with_for_update(skip_locked=True)).one_or_none()
        if due is not None:
            tick(db, root, due)
            return 0
        wait = db.scalar(select(func.min(jobs.c.next_run_at) - func.clock_timestamp()).where(running))
        # Keep idle checks infrequent on Neon. API mutations wake the local worker.
        return max(.5, min(30, wait.total_seconds())) if wait is not None else 900


async def worker(app):
    state = app.state
    retry = 1
    while not state.stop_automatic:
        state.automatic_wake.clear()
        try:
            delay = await asyncio.to_thread(poll, state.engine, state.settings.artifact_root)
            retry = 1
        except Exception as exc:
            log.warning("Automatic scheduler unavailable (%s)", type(exc).__name__)
            delay = retry
            retry = min(30, retry * 2)
        if delay > 0 and not state.stop_automatic:
            try:
                await asyncio.wait_for(state.automatic_wake.wait(), timeout=delay)
            except TimeoutError:
                pass
