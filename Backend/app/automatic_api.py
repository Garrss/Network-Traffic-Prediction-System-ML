"""Schedule inference without requiring a browser or a continuously open HTTP request."""
from datetime import datetime, timezone
from typing import Annotated, Literal

from fastapi import APIRouter, HTTPException, Path, Query, Request
from pydantic import AwareDatetime, BaseModel, ConfigDict, Field
from sqlalchemy import func, insert, select, update

from app import models as m
from app.automatic import jobs, tick
from app.bandwidth import Limit
from app.bandwidth_api import Options, checked, settings
from app.forecasts import read_bundle
from app.inference_api import Count, Explanation, boundary
from app.simulation import snapshot
from app.simulation_api import transaction
from app.traffic import HOUR
from app.traffic_api import Database

router = APIRouter(prefix="/automatic", tags=["Automatic prediction"])
Id = Annotated[int, Path(gt=0, le=2**63-1)]


class Schedule(BaseModel):
    model_config = ConfigDict(extra="forbid")
    id_institution: Count
    start: AwareDatetime
    hours: Literal[1, 24, 48, 72] = 24
    interval_seconds: int = Field(default=3600, strict=True, ge=5, le=3600)
    limit: Limit = .05
    auto_start: bool = Field(default=True, strict=True)


class Control(BaseModel):
    model_config = ConfigDict(extra="forbid")
    action: Literal["pause", "resume", "cancel", "run_now"]
    revision: int = Field(ge=0, strict=True)


class Summary(BaseModel):
    id: int
    id_institution: int
    status: str
    revision: int
    start: datetime
    hours: int
    interval_seconds: int
    limit: Limit
    policy: str
    elapsedHours: int
    predictions: int
    nextTarget: datetime | None
    nextRunAt: datetime | None
    error: str | None


class Result(BaseModel):
    runId: int
    hourStart: datetime
    model: str
    observedHours24: int
    previousBytes: int
    predictedBytes: float
    reservedBytes: float
    reservedMbps: float
    fallback: bool


class Detail(Summary):
    skipped: list[dict]
    rows: list[Result]


def summary(job):
    start = job.starts_at.astimezone(timezone.utc)
    return Summary(id=job.id, id_institution=job.institution_id, status=job.status,
                   revision=job.revision, start=start, hours=job.hours, interval_seconds=job.interval_seconds,
                   limit=job.settings["limit"], policy=job.settings["allocation"]["policy"],
                   elapsedHours=job.elapsed, predictions=job.elapsed-len(job.skipped),
                   nextTarget=None if job.status in ("completed", "cancelled") else start+job.elapsed*HOUR,
                   nextRunAt=job.next_run_at.astimezone(timezone.utc) if job.next_run_at else None,
                   error=job.error)


def detail(db, job):
    stmt = (select(m.runs.c.id, m.runs.c.target_time, m.runs.c.input_reference,
                   m.predictions.c.predicted_bytes, m.predictions.c.fallback_reason,
                   m.allocations.c.reserved_bytes, m.allocations.c.parameters)
            .select_from(m.runs.join(m.predictions).join(m.allocations))
            .where(m.runs.c.schedule_id == job.id).order_by(m.runs.c.target_time))
    rows = [Result(runId=r.id, hourStart=r.target_time.astimezone(timezone.utc),
                   predictedBytes=r.predicted_bytes, fallback=r.fallback_reason is not None,
                   reservedBytes=r.reserved_bytes, reservedMbps=r.parameters["reservedMbps"],
                   **r.input_reference) for r in db.execute(stmt)]
    return Detail(**summary(job).model_dump(), skipped=job.skipped, rows=rows)


def fetch(db, schedule_id, write=False):
    row = db.execute(select(jobs).where(jobs.c.id == schedule_id)
                     .with_for_update(read=not write)).one_or_none()
    if row is None:
        raise HTTPException(404, "Unknown automatic schedule")
    return row


def wake(request):
    state = request.app.state
    if hasattr(state, "automatic_loop"):
        state.automatic_loop.call_soon_threadsafe(state.automatic_wake.set)


@router.post("", status_code=201)
def create(request: Request, payload: Schedule, db: Database) -> Summary:
    """Start immediately or create paused. Interval controls real time between simulated hours."""
    root = request.app.state.settings.artifact_root
    start = boundary(payload.start)
    with checked():
        _, info = read_bundle(root)
        if payload.id_institution not in info.institutions:
            raise HTTPException(404, "Unknown forecast institution")
        if not info.hours[0] <= start <= info.hours[-payload.hours]:
            raise HTTPException(422, "Select a complete window in the test period")
        _, cfg = settings(root, Options(id_institution=payload.id_institution, limit=payload.limit))
        config = dict(limit=payload.limit, allocation=cfg, snapshot=snapshot(root))
    with transaction(db):
        row = db.execute(insert(jobs).values(
            institution_id=payload.id_institution, starts_at=start, hours=payload.hours,
            interval_seconds=payload.interval_seconds, settings=config,
            status="running" if payload.auto_start else "paused",
            next_run_at=func.now() if payload.auto_start else None).returning(jobs)).one()
    if payload.auto_start:
        wake(request)
    return summary(row)


@router.get("")
def schedules(db: Database, limit: Annotated[int, Query(ge=1, le=100)] = 20,
              before: Annotated[int | None, Query(gt=0, le=2**63-1)] = None,
              id_institution: Annotated[int | None, Query(ge=0, le=2**53-1)] = None) -> list[Summary]:
    stmt = select(jobs)
    if before is not None:
        stmt = stmt.where(jobs.c.id < before)
    if id_institution is not None:
        stmt = stmt.where(jobs.c.institution_id == id_institution)
    with transaction(db):
        return [summary(job) for job in db.execute(stmt.order_by(jobs.c.id.desc()).limit(limit))]


@router.get("/{schedule_id}")
def read(schedule_id: Id, db: Database) -> Detail:
    with transaction(db):
        return detail(db, fetch(db, schedule_id))


@router.get("/{schedule_id}/runs/{run_id}/explanation")
def explanation(schedule_id: Id, run_id: Id, db: Database) -> Explanation:
    with transaction(db):
        data = db.scalar(select(m.explanations.c.details)
                         .select_from(m.runs.join(m.predictions).join(m.explanations))
                         .where(m.runs.c.schedule_id == schedule_id, m.runs.c.id == run_id))
        if data is None:
            raise HTTPException(404, "Unknown automatic prediction")
        return Explanation(**data)


ALLOWED = {"running": {"pause", "cancel"}, "paused": {"resume", "cancel", "run_now"},
           "failed": {"resume", "cancel", "run_now"}}


@router.post("/{schedule_id}/control")
def control(schedule_id: Id, request: Request, payload: Control, db: Database) -> Detail:
    with transaction(db):
        job = fetch(db, schedule_id, write=True)
        if payload.revision != job.revision or payload.action not in ALLOWED.get(job.status, set()):
            raise HTTPException(409, "Stale revision or invalid action. Reload the schedule.")
        if payload.action == "run_now":
            row = tick(db, request.app.state.settings.artifact_root, job)
        else:
            status = {"pause": "paused", "resume": "running", "cancel": "cancelled"}[payload.action]
            row = db.execute(update(jobs).where(jobs.c.id == schedule_id).values(
                status=status, revision=job.revision+1, error=None,
                next_run_at=func.now() if status == "running" else None).returning(jobs)).one()
        result = detail(db, row)
    wake(request)
    return result
