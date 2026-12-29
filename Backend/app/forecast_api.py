"""Read-only replay and model comparison for the frozen CESNET test split."""
from contextlib import contextmanager

import pyarrow as pa
from fastapi import APIRouter, HTTPException, Request
from pydantic import AwareDatetime

from app.forecasts import Catalogue, Evaluation, Forecast, evaluation, read_bundle, series
from app.traffic import utc_hour
from app.traffic_api import InstitutionId

router = APIRouter(tags=["Precomputed forecasts"],
                   responses={503: {"description": "Forecast artifacts unavailable"}})


@contextmanager
def checked_artifacts():
    try:
        yield
    except (OSError, pa.ArrowException, LookupError, ValueError, TypeError, OverflowError) as exc:
        raise HTTPException(503, "Forecast artifacts unavailable") from exc


@router.get("/forecasts/institutions")
def catalogue(request: Request) -> Catalogue:
    with checked_artifacts():
        return read_bundle(request.app.state.settings.artifact_root)[1]


@router.get("/forecasts", responses={404: {"description": "Unknown institution"}})
def forecasts(request: Request, id_institution: InstitutionId,
              start: AwareDatetime | None = None, end: AwareDatetime | None = None) -> list[Forecast]:
    """Hourly test predictions and actuals in bytes, inclusive start and exclusive end."""
    try:
        start = utc_hour(start) if start else None
        end = utc_hour(end) if end else None
        if start and end and start >= end:
            raise ValueError
    except (ValueError, OverflowError) as exc:
        raise HTTPException(422, "Expected increasing hourly boundaries") from exc
    with checked_artifacts():
        table, info = read_bundle(request.app.state.settings.artifact_root)
        if id_institution not in info.institutions:
            raise HTTPException(404, "Unknown forecast institution")
        return series(table, id_institution, start, end)


@router.get("/evaluations/models")
def models(request: Request) -> Evaluation:
    root = request.app.state.settings.artifact_root
    with checked_artifacts():
        return evaluation(root, read_bundle(root)[1])

