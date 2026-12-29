"""Rolling simulation. Each decision may use only the prefix preceding its hour."""
from datetime import datetime, timezone
from hashlib import sha256
from math import fsum, sqrt
from typing import Literal

from fastapi import HTTPException
from pydantic import BaseModel, ConfigDict, Field

from app.artifacts import BUNDLE
from app.bandwidth import GB, OPERATIONAL, TABLES, Policy, reserve
from app.bandwidth_api import Outcome, Simulation, outcome, settings
from app.forecasts import read_bundle, series
from app.inference_api import boundary, engine_for, run
from app.sync_models import version
from app.traffic import HOUR


class Create(Simulation):
    hours: Literal[24, 48, 72] = 24
    source: Literal["precomputed", "inference"] = "precomputed"


class Command(BaseModel):
    model_config = ConfigDict(extra="forbid")
    action: Literal["start", "step", "pause", "resume", "finish", "cancel"]
    revision: int = Field(strict=True, ge=0)


class Step(Outcome):
    predictedBytes: float
    model: str


class Summary(BaseModel):
    id: int
    id_institution: int
    start: datetime
    end: datetime
    hours: int
    source: str
    policy: Policy
    limit: float
    population: str
    status: str
    revision: int
    elapsedHours: int
    missingHours: int
    excludedHours: int
    createdAt: datetime


class Metrics(BaseModel):
    targets: int
    fallbackHours: int
    congestion: float | None
    reservedGB: float
    wasteGB: float
    shortfallGB: float
    maeGB: float | None
    rmseGB: float | None
    wape: float | None


class Skipped(BaseModel):
    hourStart: datetime
    reason: Literal["missing_target", "missing_previous", "missing_weekly", "no_forecast", "shared_only"]


class Detail(Summary):
    skipped: list[Skipped]
    metrics: Metrics
    rows: list[Step]


def metrics(rows):
    n = len(rows)
    errors = [(r.predictedBytes - r.observedBytes) / GB for r in rows]
    traffic = sum(r.observedBytes for r in rows) / GB
    absolute = fsum(abs(v) for v in errors)
    return Metrics(targets=n, fallbackHours=sum(r.fallback for r in rows),
                   congestion=sum(r.congested for r in rows)/n if n else None,
                   reservedGB=fsum(r.reservedBytes for r in rows)/GB,
                   wasteGB=fsum(r.wasteBytes for r in rows)/GB,
                   shortfallGB=fsum(r.shortfallBytes for r in rows)/GB,
                   maeGB=absolute/n if n else None,
                   rmseGB=sqrt(fsum(v*v for v in errors)/n) if n else None,
                   wape=absolute/traffic if traffic else None)


def snapshot(root):
    return dict(version=version(root),
                plan=sha256((root / TABLES / "allocation_plan.json").read_bytes()).hexdigest(),
                manifest=sha256((root / BUNDLE / "test_operational_manifest.json").read_bytes()).hexdigest())


def initialize(root, payload):
    start = boundary(payload.start)
    _, info = read_bundle(root)
    if payload.id_institution not in info.institutions:
        raise HTTPException(404, "Unknown forecast institution")
    if start < info.hours[0] or start > info.hours[-1] - (payload.hours - 1)*HOUR:
        raise HTTPException(422, "Select a complete window in the test period")
    _, cfg = settings(root, payload)
    if payload.population == "operational" and cfg["policy"] not in OPERATIONAL:
        raise HTTPException(422, "Policy only available for shared targets")
    return dict(institution_id=payload.id_institution, starts_at=start, ends_at=start+payload.hours*HOUR,
                settings=dict(payload.model_dump(mode="json"), start=start.isoformat(), policy=cfg["policy"],
                              snapshot=snapshot(root), elapsedHours=0, excludedHours=0, missingHours=0,
                              revision=0, engine=1, skipped=[]))


def summary(record):
    return Summary(id=record.id, status=record.status, createdAt=record.created_at.astimezone(timezone.utc),
                   end=record.ends_at.astimezone(timezone.utc), **record.settings)


TRANSITIONS = {
    "pending": {"start": "running", "step": "paused", "finish": "completed", "cancel": "cancelled"},
    "running": {"step": "running", "pause": "paused", "finish": "completed", "cancel": "cancelled"},
    "paused": {"step": "paused", "resume": "running", "finish": "completed", "cancel": "cancelled"},
}


def advance(request, repo, record, command):
    state = dict(record.settings, skipped=list(record.settings["skipped"]))
    status = TRANSITIONS.get(record.status, {}).get(command.action)
    if command.revision != state["revision"] or not status:
        raise HTTPException(409, "Stale revision or invalid transition. Reload the session.")
    state["revision"] += 1
    if command.action not in ("step", "finish"):
        return status, state, []

    root = request.app.state.settings.artifact_root
    if snapshot(root) != state["snapshot"]:
        raise HTTPException(409, "Research artifacts changed. Create a new session.")
    payload = Create.model_validate({key: state[key] for key in Create.model_fields})
    profile, cfg = settings(root, payload)
    start = payload.start + state["elapsedHours"] * HOUR
    count = 1 if command.action == "step" else payload.hours - state["elapsedHours"]
    end = start + count * HOUR
    inst = payload.id_institution
    if payload.source == "inference":
        engine = engine_for(request)
        raw = {r["time"]: r for r in repo.history(inst, start-168*HOUR, end).to_pylist()}
    else:
        precomputed = {p.hourStart: p for p in series(read_bundle(root)[0], inst, start, end)}

    rows = []

    def skip(hour, reason):
        state["excludedHours" if reason == "shared_only" else "missingHours"] += 1
        state["skipped"].append(dict(hourStart=hour.isoformat(), reason=reason))

    for index in range(count):
        target = start + index * HOUR
        if payload.source == "inference":
            missing = next((reason for lag, reason in ((0, "missing_target"), (1, "missing_previous"),
                                                       (168, "missing_weekly"))
                            if target-lag*HOUR not in raw), None)
            if missing:
                skip(target, missing)
                continue
            history = {t: r for t, r in raw.items() if target-168*HOUR <= t < target}
            pred = run(engine, inst, target, history, "Auto", False)
        else:
            pred = precomputed.get(target)
            if pred is None:
                skip(target, "no_forecast")
                continue
        if payload.population == "shared" and pred.fallback:
            skip(target, "shared_only")
            continue
        decision = reserve(pred, profile, cfg)
        # Keep forecast error distinct from the capacity floor and margin.
        model = decision.source
        predicted = decision.baseBytes
        if model == "previous_hour_floor":
            model = "xgboost" if pred.fallback else "fusion"
            predicted = pred.predictedBytes
        actual = raw[target]["n_bytes"] if payload.source == "inference" else pred.observedBytes
        rows.append(Step(**outcome(decision, actual).model_dump(), model=model, predictedBytes=predicted))
    state["elapsedHours"] += count
    if state["elapsedHours"] == payload.hours:
        status = "completed"
    return status, state, rows
