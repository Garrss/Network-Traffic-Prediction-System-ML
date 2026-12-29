"""Read-only institution catalogue and hourly CESNET traffic endpoints."""
from collections import defaultdict
from datetime import datetime
from typing import Annotated, Literal

import pyarrow as pa
from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import AwareDatetime, BaseModel, Field
from sqlalchemy import select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.database import get_session
from app.models import institutions
from app.traffic import HOUR, PRAGUE, TrafficRepository, traffic_units, utc_hour

router = APIRouter(responses={404: {"description": "Unknown institution"},
                              503: {"description": "Data source unavailable"}})
InstitutionId = Annotated[int, Field(ge=0, le=2**63-1)]
Database = Annotated[Session, Depends(get_session)]


def repository() -> TrafficRepository:
    return TrafficRepository()


Repo = Annotated[TrafficRepository, Depends(repository)]


class Institution(BaseModel):
    id: int
    display_name: str | None


class Coverage(BaseModel):
    id_institution: int
    first: datetime
    last: datetime
    observations: int
    missing_inside_span: int
    targets: dict[str, int]


class Measurement(BaseModel):
    time: datetime
    n_bytes: int
    n_flows: int
    n_packets: int
    tcp_udp_ratio_bytes: float | None
    tcp_udp_ratio_packets: float | None
    dir_ratio_bytes: float | None
    dir_ratio_packets: float | None


class Window(BaseModel):
    id_institution: int
    start: datetime
    end: datetime
    observations: int
    requested_hours: int


class History(Window):
    rows: list[Measurement]


class PlaygroundInput(BaseModel):
    id: str
    target: int
    rows: list[list[int | float]]


class Summary(Window):
    total_bytes: int
    total_packets: int
    total_flows: int
    total_gb: float
    mean_hourly_bytes: float | None
    mean_mbps: float | None


class Peak(Window):
    peak: Measurement | None
    peak_gb: float | None
    peak_mbps: float | None


class Bucket(BaseModel):
    key: int
    observations: int
    mean_hourly_bytes: float


class Patterns(Window):
    timezone: str
    group_by: Literal["hour", "weekday"]
    buckets: list[Bucket]


class ProtocolPoint(BaseModel):
    time: datetime
    tcp_udp_ratio_bytes: float | None
    tcp_udp_ratio_packets: float | None


class Protocols(Window):
    rows: list[ProtocolPoint]


def catalogue(db: Session, institution: int | None = None):
    stmt = select(institutions.c.id, institutions.c.display_name).order_by(institutions.c.id)
    if institution is not None:
        stmt = stmt.where(institutions.c.id == institution)
    try:
        return db.execute(stmt).mappings().all()
    except SQLAlchemyError as exc:
        raise HTTPException(503, "Institution catalogue unavailable") from exc


@router.get("/institutions", tags=["Institutions"])
def list_institutions(db: Database) -> list[Institution]:
    return catalogue(db)


@router.get("/institutions/{id}", tags=["Institutions"])
def institution_detail(id: InstitutionId, db: Database) -> Institution:
    rows = catalogue(db, id)
    if not rows:
        raise HTTPException(404, "Unknown institution")
    return rows[0]


def coverage_for(repo: TrafficRepository, institution: int):
    try:
        return repo.coverage(institution)
    except KeyError as exc:
        raise HTTPException(404, "Unknown institution") from exc
    except (OSError, pa.ArrowException) as exc:
        raise HTTPException(503, "Traffic cache unavailable") from exc


@router.get("/institutions/{id}/coverage", tags=["Institutions"])
def institution_coverage(id: InstitutionId, repo: Repo) -> Coverage:
    return Coverage(id_institution=id, **coverage_for(repo, id))


def observations(id_institution: InstitutionId, repo: Repo,
                 start: Annotated[AwareDatetime, Query(description="Inclusive hour, with UTC offset")],
                 end: Annotated[AwareDatetime, Query(description="Exclusive hour, with UTC offset")]):
    try:
        start, end = utc_hour(start), utc_hour(end)
    except (ValueError, OverflowError) as exc:
        raise HTTPException(422, "Use whole hours with a UTC offset") from exc
    hours = (end - start) // HOUR
    if not 1 <= hours <= 366 * 24:
        raise HTTPException(422, "Choose an interval of 1 to 8784 hours")
    try:
        rows = repo.history(id_institution, start, end).to_pylist()
    except (OSError, pa.ArrowException) as exc:
        raise HTTPException(503, "Traffic cache unavailable") from exc
    if not rows:
        coverage_for(repo, id_institution)
    return dict(id_institution=id_institution, start=start, end=end,
                requested_hours=hours, observations=len(rows)), rows


Data = Annotated[tuple, Depends(observations)]


@router.get("/traffic/history", tags=["Traffic"])
def history(data: Data, format: Literal["records", "playground"] = "records") -> History | PlaygroundInput:
    """Hourly UTC measurements, excluding labels and missing hours."""
    window, rows = data
    if format == "playground":
        fields = ["n_bytes", "n_flows", "n_packets", "tcp_udp_ratio_bytes",
                  "tcp_udp_ratio_packets", "dir_ratio_bytes", "dir_ratio_packets"]
        if any(row[k] is None for row in rows for k in fields):
            raise HTTPException(422, "Incomplete Playground measurement")
        return PlaygroundInput(id=str(window["id_institution"]),
                               target=int(window["end"].timestamp()) * 1000,
                               rows=[[int(r["time"].timestamp()) * 1000, *[r[k] for k in fields]]
                                     for r in rows])
    return History(**window, rows=rows)


@router.get("/traffic/summary", tags=["Traffic"])
def summary(data: Data) -> Summary:
    """Only observed hours contribute to means. An observed zero counts."""
    window, rows = data
    total = sum(r["n_bytes"] for r in rows)
    gb, mbps = traffic_units(total)
    return Summary(**window, total_bytes=total, total_gb=gb,
                   total_packets=sum(r["n_packets"] for r in rows),
                   total_flows=sum(r["n_flows"] for r in rows),
                   mean_hourly_bytes=total/len(rows) if rows else None,
                   mean_mbps=mbps/len(rows) if rows else None)


@router.get("/traffic/peak", tags=["Traffic"])
def peak(data: Data) -> Peak:
    """Earliest hour with the maximum observed volume. Mbps is an hourly average."""
    window, rows = data
    point = max(rows, key=lambda r: r["n_bytes"], default=None)
    gb, mbps = traffic_units(point["n_bytes"]) if point else (None, None)
    return Peak(**window, peak=point, peak_gb=gb, peak_mbps=mbps)


@router.get("/traffic/patterns", tags=["Traffic"])
def patterns(data: Data, group_by: Literal["hour", "weekday"] = "hour") -> Patterns:
    """Prague local hour (0–23) or weekday (Monday 0 through Sunday 6)."""
    window, rows = data
    values = defaultdict(list)
    for row in rows:
        local = row["time"].astimezone(PRAGUE)
        key = local.hour if group_by == "hour" else local.weekday()
        values[key].append(row["n_bytes"])
    buckets = [Bucket(key=k, observations=len(v), mean_hourly_bytes=sum(v)/len(v))
               for k, v in sorted(values.items())]
    return Patterns(**window, timezone=PRAGUE.key, group_by=group_by, buckets=buckets)


@router.get("/traffic/protocols", tags=["Traffic"])
def protocols(data: Data) -> Protocols:
    """Original hourly TCP/UDP ratios by bytes and packets."""
    window, rows = data
    return Protocols(**window, rows=rows)
