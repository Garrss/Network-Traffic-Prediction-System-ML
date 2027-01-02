"""Schedule inference without requiring a browser or a continuously open HTTP request."""
from datetime import datetime, timedelta, timezone
from math import fsum, sqrt
from typing import Annotated, Literal
from uuid import UUID, uuid4

import pyarrow as pa
from fastapi import APIRouter, HTTPException, Path, Query, Request
from pydantic import AwareDatetime, BaseModel, ConfigDict, Field
from sqlalchemy import func, insert, select, update

from app import models as m
from app.automatic import jobs, tick
from app.bandwidth import Limit
from app.bandwidth_api import CapacityUse, Options, capacity_use, checked, settings
from app.forecasts import read_bundle
from app.inference_api import Count, Explanation, boundary
from app.simulation import snapshot
from app.simulation_api import transaction
from app.traffic import HOUR, TrafficRepository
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
    request_id: UUID | None = None


class Control(BaseModel):
    model_config = ConfigDict(extra="forbid")
    action: Literal["pause", "resume", "cancel", "run_now"]
    revision: int = Field(ge=0, strict=True)
    sessionKey: str | None = Field(default=None, min_length=1, max_length=128)


class Summary(BaseModel):
    id: int
    sessionKey: str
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


class AllocationBasis(BaseModel):
    source: str
    baseBytes: float
    marginBytes: float
    previousBusy: bool
    fallback: bool
    block: str


class ModelOutputs(BaseModel):
    xgbBytes: float
    lstmBytes: float | None
    fusionBytes: float | None


class Result(BaseModel):
    modelOutputs: ModelOutputs | None = None
    runId: int
    hourStart: datetime
    model: str
    observedHours24: int
    previousBytes: int
    predictedBytes: float
    reservedBytes: float
    reservedMbps: float
    allocation: AllocationBasis | None = None
    capacityUse: CapacityUse | None = None
    fallback: bool
    missingFeatures: list[str] | None = None
    observationStatus: Literal["pending", "available", "missing", "cancelled", "unavailable"] = "pending"
    observedBytes: int | None = None
    errorBytes: float | None = None
    absoluteErrorBytes: float | None = None


class Comparison(BaseModel):
    evaluatedHours: int
    maeBytes: float | None
    rmseBytes: float | None
    wape: float | None = Field(description="Fraction, undefined when total observed traffic is zero")


def metrics(errors: list[float], demand: int) -> Comparison:
    n = len(errors)
    absolute = fsum(map(abs, errors))
    return Comparison(evaluatedHours=n, maeBytes=absolute/n if n else None,
                      rmseBytes=sqrt(fsum(e*e for e in errors)/n) if n else None,
                      wape=absolute/demand if demand else None)


def compare(rows: list[Result]) -> Comparison:
    """Use released observations only, before any bandwidth margin or unit rounding."""
    errors = []
    demand = 0
    for row in rows:
        if row.observationStatus != "available" or row.observedBytes is None:
            continue
        row.errorBytes = row.predictedBytes - row.observedBytes
        row.absoluteErrorBytes = abs(row.errorBytes)
        errors.append(row.errorBytes)
        demand += row.observedBytes
    return metrics(errors, demand)


class ModelScore(Comparison):
    model: str
    biasBytes: float


class SessionEvaluation(BaseModel):
    deployed: list[ModelScore]
    shared: list[ModelScore]
    sharedHours: int
    legacyHours: int


def evaluate_session(rows: list[Result]) -> SessionEvaluation:
    """Compare candidates on identical hours, independently of the deployed policy."""
    deployed = {}
    shared = {}
    legacy = shared_hours = 0
    for row in rows:
        actual = row.observedBytes
        if row.observationStatus != "available" or actual is None:
            continue
        deployed.setdefault(row.model, []).append((row.predictedBytes, actual))
        outputs = row.modelOutputs
        if outputs is None:
            legacy += 1
            continue
        if outputs.lstmBytes is None or outputs.fusionBytes is None or row.fallback:
            continue
        shared_hours += 1
        for name, forecast in (("Previous hour", row.previousBytes), ("XGBoost", outputs.xgbBytes),
                               ("LSTM ensemble", outputs.lstmBytes), ("Fusion 50/50", outputs.fusionBytes)):
            shared.setdefault(name, []).append((forecast, actual))

    def scores(groups):
        result = []
        for model, pairs in groups.items():
            errors = [predicted - actual for predicted, actual in pairs]
            score = metrics(errors, sum(actual for _, actual in pairs))
            result.append(ModelScore(model=model, biasBytes=fsum(errors)/len(errors), **score.model_dump()))
        return result

    return SessionEvaluation(deployed=scores(deployed), shared=scores(shared),
                             sharedHours=shared_hours, legacyHours=legacy)


class BandwidthSummary(BaseModel):
    marginMethod: str
    marginParameter: float
    reservedBytes: float
    evaluatedHours: int
    congestedHours: int
    congestion: float | None
    wasteBytes: float | None
    shortfallBytes: float | None


def bandwidth_summary(rows: list[Result], config: dict) -> BandwidthSummary:
    """All recommendations count towards reserved volume. Only released hours have outcomes."""
    uses = []
    for row in rows:
        if row.observationStatus == "available" and row.observedBytes is not None:
            row.capacityUse = capacity_use(row.reservedBytes, row.observedBytes)
            uses.append(row.capacityUse)
    n = len(uses)
    congested = sum(use.congested for use in uses)
    return BandwidthSummary(
        marginMethod=config["margin"], marginParameter=config["parameter"],
        reservedBytes=fsum(row.reservedBytes for row in rows),
        evaluatedHours=n, congestedHours=congested, congestion=congested/n if n else None,
        wasteBytes=fsum(use.wasteBytes for use in uses) if n else None,
        shortfallBytes=fsum(use.shortfallBytes for use in uses) if n else None,
    )


class Detail(Summary):
    evaluation: SessionEvaluation
    bandwidth: BandwidthSummary
    skipped: list[dict]
    rows: list[Result]
    observationsReceived: int
    nextObservationAt: datetime | None
    comparison: Comparison


def observations(job, rows, now, last_created):
    """Close by replay progress, including skipped ticks. Only read closed targets."""
    if not rows:
        return None
    cutoff = job.starts_at + (job.elapsed - 1) * HOUR
    deadline = None
    if job.status == "completed" and rows[-1].hourStart == cutoff:
        saved = job.settings.get("finalObservationAt")
        # Older schedules predate the persisted deadline.
        release = datetime.fromisoformat(saved) if saved else last_created + timedelta(seconds=job.interval_seconds)
        if now >= release:
            cutoff += HOUR
        else:
            deadline = release.astimezone(timezone.utc)
    elif job.status == "cancelled" and rows[-1].hourStart == cutoff:
        rows[-1].observationStatus = "cancelled"
    closed = [row for row in rows if row.hourStart < cutoff]
    if closed:
        try:
            table = TrafficRepository().history(job.institution_id, closed[0].hourStart, cutoff)
            actual = {r["time"]: r["n_bytes"] for r in table.to_pylist()}
        except (OSError, pa.ArrowException):
            # Keep stored predictions and controls usable during cache outages.
            for row in closed:
                row.observationStatus = "unavailable"
        else:
            for row in closed:
                row.observedBytes = actual.get(row.hourStart)
                row.observationStatus = "missing" if row.observedBytes is None else "available"
    return deadline


def session_key(job):
    # Existing schedules predate sessionKey. Preserve their identity without a migration.
    return job.settings.get("sessionKey") or f"{job.id}-{job.created_at.astimezone(timezone.utc).isoformat()}"


def summary(job):
    start = job.starts_at.astimezone(timezone.utc)
    return Summary(id=job.id, sessionKey=session_key(job), id_institution=job.institution_id, status=job.status,
                   revision=job.revision, start=start, hours=job.hours, interval_seconds=job.interval_seconds,
                   limit=job.settings["limit"], policy=job.settings["allocation"]["policy"],
                   elapsedHours=job.elapsed, predictions=job.elapsed-len(job.skipped),
                   nextTarget=None if job.status in ("completed", "cancelled") else start+job.elapsed*HOUR,
                   nextRunAt=job.next_run_at.astimezone(timezone.utc) if job.next_run_at else None,
                   error=job.error)


def detail(db, job):
    stmt = (select(m.runs.c.id, m.runs.c.target_time, m.runs.c.input_reference, m.runs.c.created_at,
                   m.predictions.c.predicted_bytes, m.predictions.c.fallback_reason,
                   m.allocations.c.reserved_bytes, m.allocations.c.parameters)
            .select_from(m.runs.join(m.predictions).join(m.allocations))
            .where(m.runs.c.schedule_id == job.id).order_by(m.runs.c.target_time))
    records = db.execute(stmt).all()
    rows = [Result(runId=r.id, hourStart=r.target_time.astimezone(timezone.utc),
                   observationStatus="pending",
                   predictedBytes=r.predicted_bytes, fallback=r.fallback_reason is not None,
                   reservedBytes=r.reserved_bytes, reservedMbps=r.parameters["reservedMbps"],
                   allocation=AllocationBasis(**r.parameters), **r.input_reference) for r in records]
    deadline = observations(job, rows, db.scalar(select(func.clock_timestamp())),
                            records[-1].created_at) if records else None
    comparison = compare(rows)
    bandwidth = bandwidth_summary(rows, job.settings["allocation"])
    return Detail(**summary(job).model_dump(), skipped=job.skipped, rows=rows,
                  evaluation=evaluate_session(rows), bandwidth=bandwidth,
                  observationsReceived=comparison.evaluatedHours, comparison=comparison,
                  nextObservationAt=deadline)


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
        config = dict(limit=payload.limit, allocation=cfg, snapshot=snapshot(root), sessionKey=str(uuid4()))
    with transaction(db):
        if payload.request_id is not None:
            # Serialize identical submissions across processes, including retries
            # after a committed response was lost. Compare the full UUID below.
            lock_id = int.from_bytes(payload.request_id.bytes[:8], signed=True)
            db.execute(select(func.pg_advisory_xact_lock(lock_id)))
            request_id = str(payload.request_id)
            existing = db.execute(select(jobs).where(
                jobs.c.settings["requestId"].as_string() == request_id)).one_or_none()
            if existing is not None:
                if (existing.institution_id != payload.id_institution or existing.starts_at != start
                        or existing.hours != payload.hours or existing.interval_seconds != payload.interval_seconds
                        or existing.settings["limit"] != payload.limit
                        or existing.settings["autoStart"] != payload.auto_start):
                    raise HTTPException(409, "Request ID already used for different schedule settings.")
                return summary(existing)
            config.update(requestId=request_id, autoStart=payload.auto_start)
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


@router.get("/{schedule_id}", response_model_exclude_unset=True)
def read(schedule_id: Id, db: Database) -> Detail:
    with transaction(db):
        return detail(db, fetch(db, schedule_id))


class RunExplanation(Explanation):
    scheduleId: int
    sessionKey: str
    runId: int
    id_institution: int
    hourStart: datetime
    model: str
    previousBytes: int
    predictedBytes: float


@router.get("/{schedule_id}/runs/{run_id}/explanation")
def explanation(schedule_id: Id, run_id: Id, db: Database) -> RunExplanation:
    """Read the saved attribution without rerunning inference or accessing actuals."""
    with transaction(db):
        job = fetch(db, schedule_id)
        row = db.execute(
            select(m.runs.c.target_time, m.runs.c.input_reference,
                   m.predictions.c.predicted_bytes, m.explanations.c.details)
            .select_from(m.runs.join(m.predictions).join(m.explanations))
            .where(m.runs.c.schedule_id == schedule_id, m.runs.c.id == run_id)
        ).one_or_none()
        if row is None:
            raise HTTPException(404, "Unknown automatic prediction")
        return RunExplanation(
            scheduleId=job.id, sessionKey=session_key(job), runId=run_id,
            id_institution=job.institution_id, hourStart=row.target_time.astimezone(timezone.utc),
            model=row.input_reference["model"], previousBytes=row.input_reference["previousBytes"],
            predictedBytes=row.predicted_bytes, **row.details,
        )


ALLOWED = {"running": {"pause", "cancel"}, "paused": {"resume", "cancel", "run_now"},
           "failed": {"resume", "cancel", "run_now"}}


@router.post("/{schedule_id}/control", response_model_exclude_unset=True)
def control(schedule_id: Id, request: Request, payload: Control, db: Database) -> Detail:
    with transaction(db):
        job = fetch(db, schedule_id, write=True)
        if payload.sessionKey is not None and payload.sessionKey != session_key(job):
            raise HTTPException(409, "Schedule identity changed. Select the schedule again.")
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
