"""Independent hourly reservations, never router configuration."""
from contextlib import contextmanager
from datetime import datetime
from math import fsum
from typing import Literal

import pyarrow as pa
from fastapi import APIRouter, HTTPException, Request
from pydantic import AwareDatetime, BaseModel, ConfigDict, Field, FiniteFloat

from app.bandwidth import GB, OPERATIONAL, Decision, Limit, Policy, Report, plan, profiles, report, reserve
from app.forecasts import read_bundle, series
from app.inference_api import Count, Historical, boundary, historical
from app.traffic import HOUR
from app.traffic_api import Repo

router = APIRouter(tags=["Bandwidth allocation"],
                   responses={503: {"description": "Allocation data unavailable"}})


class Options(BaseModel):
    model_config = ConfigDict(extra="forbid")
    id_institution: Count
    limit: Limit = .05
    policy: Policy | Literal["auto"] = "auto"


class Allocation(Options):
    target: AwareDatetime


class Simulation(Options):
    start: AwareDatetime
    hours: int = Field(default=24, ge=1, le=72, strict=True)
    population: Literal["operational", "shared"] = "operational"


class Reservation(Decision):
    id_institution: int
    limit: Limit


class CapacityUse(BaseModel):
    wasteBytes: FiniteFloat
    shortfallBytes: FiniteFloat
    congested: bool


class Outcome(Decision, CapacityUse):
    observedBytes: int


class Replay(BaseModel):
    id_institution: int
    policy: Policy
    limit: Limit
    population: str
    start: datetime
    end: datetime
    requestedHours: int
    missingHours: int
    excludedHours: int
    targets: int
    congestion: FiniteFloat
    reservedGB: FiniteFloat
    wasteGB: FiniteFloat
    shortfallGB: FiniteFloat
    rows: list[Outcome]


@contextmanager
def checked():
    try:
        yield
    except (OSError, ImportError, pa.ArrowException, LookupError, ValueError,
            TypeError, OverflowError, ArithmeticError) as exc:
        raise HTTPException(503, "Allocation data unavailable") from exc


def settings(root, payload):
    data, configs = plan(root)
    policy = payload.policy
    if policy == "auto":
        policy = data["calibration_winners"][str(payload.limit)]
    profile = profiles(root).get(payload.id_institution)
    if profile is None:
        raise HTTPException(404, "Unknown institution profile")
    return profile, configs[payload.limit, policy]["settings"]


@router.get("/bandwidth/report")
def benchmark(request: Request) -> Report:
    """Published overall and busy-hour scores, with exploratory matched waste."""
    with checked():
        return report(request.app.state.settings.artifact_root)


@router.post("/bandwidth/allocate")
def allocate(request: Request, payload: Allocation, repo: Repo) -> Reservation:
    """One hour of capacity from Phase 07 inference, excluding the target observation."""
    with checked():
        profile, cfg = settings(request.app.state.settings.artifact_root, payload)
        pred = historical(request, Historical(id_institution=payload.id_institution,
                                              target=payload.target), repo)
        if pred.fallback and cfg["policy"] not in OPERATIONAL:
            raise HTTPException(422, "Policy requires a complete 24-hour history")
        decision = reserve(pred, profile, cfg)
        return Reservation(id_institution=payload.id_institution, limit=payload.limit,
                           **decision.model_dump())


def capacity_use(reserved: float, observed: int) -> CapacityUse:
    delta = observed - reserved
    return CapacityUse(wasteBytes=max(-delta, 0.), shortfallBytes=max(delta, 0.), congested=delta > 0)


def outcome(decision: Decision, observed: int) -> Outcome:
    use = capacity_use(decision.reservedBytes, observed)
    return Outcome(**decision.model_dump(), observedBytes=observed, **use.model_dump())


@router.post("/bandwidth/simulate")
def simulate(request: Request, payload: Simulation) -> Replay:
    """Replay independent, rolling one-hour decisions on the frozen test split."""
    start = boundary(payload.start)
    try:
        end = start + payload.hours * HOUR
    except OverflowError as exc:
        raise HTTPException(422, "Invalid simulation window") from exc
    root = request.app.state.settings.artifact_root
    with checked():
        profile, cfg = settings(root, payload)
        if payload.population == "operational" and cfg["policy"] not in OPERATIONAL:
            raise HTTPException(422, "Policy only available for shared targets")
        table, info = read_bundle(root)
        if payload.id_institution not in info.institutions:
            raise HTTPException(404, "Unknown forecast institution")
        forecasts = series(table, payload.id_institution, start, end)
        rows = []
        for pred in forecasts:
            if payload.population == "shared" and pred.fallback:
                continue
            decision = reserve(pred, profile, cfg)
            rows.append(outcome(decision, pred.observedBytes))
        if not rows:
            raise HTTPException(404, "No eligible forecasts for this window")
        return Replay(id_institution=payload.id_institution, population=payload.population,
                      limit=payload.limit, policy=cfg["policy"], start=start, end=end,
                      requestedHours=payload.hours, missingHours=payload.hours-len(forecasts),
                      excludedHours=len(forecasts)-len(rows), targets=len(rows),
                      congestion=sum(r.congested for r in rows)/len(rows),
                      reservedGB=fsum(r.reservedBytes for r in rows)/GB,
                      wasteGB=fsum(r.wasteBytes for r in rows)/GB,
                      shortfallGB=fsum(r.shortfallBytes for r in rows)/GB, rows=rows)
