"""Transactional session controls. The client drives the simulation clock."""
from contextlib import contextmanager
from typing import Annotated

from fastapi import APIRouter, HTTPException, Path, Query, Request
from sqlalchemy import insert, select, update
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.exc import SQLAlchemyError

from app import models as m
from app.bandwidth import Decision
from app.bandwidth_api import checked, outcome
from app.simulation import Command, Create, Detail, Step, Summary, advance, initialize, metrics, summary
from app.traffic_api import Database, Repo

router = APIRouter(prefix="/simulations", tags=["Simulation sessions"],
                   responses={503: {"description": "Simulation storage or artifacts unavailable"}})
SessionId = Annotated[int, Path(gt=0, le=2**63-1)]
sessions = m.simulations
managed = sessions.c.settings["engine"].as_integer() == 1


@contextmanager
def transaction(db):
    try:
        with db.begin():
            yield
    except SQLAlchemyError as exc:
        raise HTTPException(503, "Simulation database unavailable") from exc


def fetch(db, session_id, *, write=False):
    stmt = select(sessions).where(sessions.c.id == session_id, managed)
    record = db.execute(stmt.with_for_update(read=not write)).one_or_none()
    if record is None:
        raise HTTPException(404, "Unknown simulation")
    return record


def steps(db, session_id):
    stmt = (select(m.runs.c.target_time, m.models.c.name, m.predictions.c.predicted_bytes,
                   m.allocations.c.policy, m.allocations.c.parameters, m.allocations.c.reserved_bytes,
                   m.results.c.actual_bytes)
            .select_from(m.runs.join(m.predictions).join(m.models).join(m.allocations).join(m.results))
            .where(m.runs.c.simulation_id == session_id).order_by(m.runs.c.target_time))
    rows = []
    for r in db.execute(stmt):
        decision = Decision(hourStart=r.target_time, policy=r.policy, reservedBytes=r.reserved_bytes,
                            **r.parameters)
        rows.append(Step(**outcome(decision, r.actual_bytes).model_dump(),
                         model=r.name, predictedBytes=r.predicted_bytes))
    return rows


def store(db, record, rows):
    if not rows:
        return
    state = record.settings
    versions = dict(db.execute(select(m.models.c.name, m.models.c.id)
                               .where(m.models.c.version == state["snapshot"]["version"])).all())
    if any(row.model not in versions for row in rows):
        raise HTTPException(503, "Simulation model references unavailable")

    def batch(table, values):
        return db.scalars(insert(table).returning(table.c.id, sort_by_parameter_order=True), values).all()

    runs = batch(m.runs, [
        dict(simulation_id=record.id, institution_id=record.institution_id,
             target_time=r.hourStart, source=state["source"], mode="simulation",
             input_reference={"population": state["population"], "windowHours": 168})
        for r in rows])
    preds = batch(m.predictions, [
        dict(run_id=run, model_version_id=versions[r.model], predicted_bytes=r.predictedBytes,
             fallback_reason="incomplete_24h" if r.fallback else None)
        for run, r in zip(runs, rows, strict=True)])
    fields = {"block", "baseBytes", "marginBytes", "reservedMbps", "source", "fallback", "previousBusy"}
    allocations = batch(m.allocations, [
        dict(prediction_id=pred, policy=r.policy, reserved_bytes=r.reservedBytes,
             parameters=r.model_dump(include=fields))
        for pred, r in zip(preds, rows, strict=True)])
    db.execute(insert(m.results), [
        dict(allocation_id=allocation, actual_bytes=r.observedBytes)
        for allocation, r in zip(allocations, rows, strict=True)])


def detail(record, rows):
    return Detail(**summary(record).model_dump(), metrics=metrics(rows), rows=rows, skipped=record.settings["skipped"])


@router.post("", status_code=201)
def create_session(request: Request, payload: Create, db: Database) -> Detail:
    with checked():
        values = initialize(request.app.state.settings.artifact_root, payload)
    with transaction(db):
        record = db.execute(insert(sessions).values(**values).returning(sessions)).one()
        return detail(record, [])


@router.get("")
def list_sessions(db: Database, limit: Annotated[int, Query(ge=1, le=100)] = 20,
                  before: Annotated[int | None, Query(gt=0, le=2**63-1)] = None) -> list[Summary]:
    stmt = select(sessions).where(managed)
    if before is not None:
        stmt = stmt.where(sessions.c.id < before)
    with transaction(db):
        return [summary(r) for r in db.execute(stmt.order_by(sessions.c.id.desc()).limit(limit))]


@router.get("/{session_id}")
def read_session(session_id: SessionId, db: Database) -> Detail:
    with transaction(db):
        return detail(fetch(db, session_id), steps(db, session_id))


@router.post("/{session_id}/control", responses={409: {"description": "Stale or invalid command"}})
def control(request: Request, session_id: SessionId, command: Command, db: Database, repo: Repo) -> Detail:
    with transaction(db):
        record = fetch(db, session_id, write=True)
        with checked():
            status, state, new_rows = advance(request, repo, record, command)
        rows = steps(db, session_id) + new_rows
        store(db, record, new_rows)
        updated = db.execute(update(sessions).where(sessions.c.id == session_id)
                             .values(status=status, settings=state).returning(sessions)).one()
        result = detail(updated, rows)
        if new_rows or status == "completed":
            values = result.metrics.model_dump()
            stmt = pg_insert(m.evaluations).values(simulation_id=session_id, strategy=result.policy,
                                                   metrics=values)
            db.execute(stmt.on_conflict_do_update(index_elements=["simulation_id", "strategy"],
                                                   set_={"metrics": values}))
        return result
