"""One-hour predictions from the historical cache or a Playground window."""
from datetime import datetime, timezone
from functools import lru_cache
from threading import Lock
from typing import Annotated, Literal

import pyarrow as pa
from fastapi import APIRouter, HTTPException, Request
from pydantic import AwareDatetime, BaseModel, ConfigDict, Field, FiniteFloat

from app.traffic import HOUR, MEASURES, utc_hour
from app.traffic_api import Repo

router = APIRouter(tags=["Inference"], responses={503: {"description": "Inference unavailable"}})
load_lock = Lock()
Count = Annotated[int, Field(strict=True, ge=0, le=2**53 - 1)]
Ratio = Annotated[float, Field(strict=True, ge=0, le=1)]
Row = tuple[Count, Count, Count, Count, Ratio, Ratio, Ratio, Ratio]
Choice = Literal["Auto", "XGBoost", "LSTM ensemble", "Fusion 50/50"]


class Options(BaseModel):
    model_config = ConfigDict(extra="forbid")
    model: Choice = "Auto"
    explain: bool = Field(default=False, strict=True, description="Include local weighted effects in bytes")


class Historical(Options):
    id_institution: Count
    target: AwareDatetime


class Playground(Options):
    id: Annotated[str, Field(pattern=r"^(0|[1-9][0-9]{0,8})$")]
    target: Count
    rows: Annotated[list[Row], Field(min_length=1, max_length=168)]


class Factor(BaseModel):
    source: Literal["XGBoost", "LSTM"]
    key: str
    value: FiniteFloat | None
    contributionBytes: FiniteFloat


class Explanation(BaseModel):
    """Previous bytes + reference correction + weighted factors + floor + numerical error."""
    xgbMethod: Literal["TreeSHAP"] | None
    lstmMethod: Literal["Integrated Gradients"] | None
    xgbWeight: FiniteFloat
    lstmWeight: FiniteFloat
    lstmReferenceBytes: FiniteFloat | None
    referenceCorrectionBytes: FiniteFloat
    floorAdjustmentBytes: FiniteFloat
    numericalErrorBytes: FiniteFloat
    changeBytes: FiniteFloat
    factors: list[Factor]


class Prediction(BaseModel):
    institutionId: str
    hourStart: datetime
    model: str
    previousBytes: int
    predictedBytes: FiniteFloat
    xgbBytes: FiniteFloat
    lstmBytes: FiniteFloat | None
    fusionBytes: FiniteFloat | None
    fallback: bool
    observedHours24: int
    missingFeatures: list[str]
    explanation: Explanation | None = None


@lru_cache(maxsize=1)
def load_engine(root):
    # Optional ML dependencies must not break the read-only API.
    from app.inference import Engine
    return Engine(root)


def engine_for(request):
    return engine_for_root(request.app.state.settings.artifact_root)


def engine_for_root(root):
    try:
        with load_lock:
            return load_engine(root)
    except Exception as exc:
        raise HTTPException(503, "Inference engine unavailable") from exc


def boundary(value):
    try:
        target = utc_hour(value)
        target - 168 * HOUR
        return target
    except (ValueError, OverflowError) as exc:
        raise HTTPException(422, "Expected an hourly target with UTC offset") from exc


def from_ms(value):
    if value % 3600000:
        raise HTTPException(422, "Expected whole hours in Unix milliseconds")
    try:
        return datetime.fromtimestamp(value // 1000, tz=timezone.utc)
    except (ValueError, OSError, OverflowError) as exc:
        raise HTTPException(422, "Invalid timestamp") from exc


def run(engine, institution, target, history, choice, explain):
    if institution not in engine.profiles:
        raise HTTPException(404, "Unknown institution profile")
    if target - HOUR not in history:
        raise HTTPException(422, "Missing previous hour")
    if choice in ("LSTM ensemble", "Fusion 50/50") and any(
            target - i * HOUR not in history for i in range(1, 25)):
        raise HTTPException(422, "This model requires 24 consecutive hours")
    try:
        return Prediction(**engine.predict(institution, target, history, choice, explain=explain))
    except Exception as exc:
        raise HTTPException(503, "Inference failed") from exc


@router.get("/inference/status")
def status(request: Request):
    engine = engine_for(request)
    return {"status": "ready", "profiles": len(engine.profiles), "features": len(engine.names),
            "lstmMembers": len(engine.nets), "horizonHours": 1}


@router.post("/inference/historical", response_model_exclude_unset=True)
def historical(request: Request, payload: Historical, repo: Repo) -> Prediction:
    """Only read observations in [target - 168 hours, target)."""
    target = boundary(payload.target)
    try:
        rows = repo.history(payload.id_institution, target - 168 * HOUR, target).to_pylist()
    except (OSError, pa.ArrowException) as exc:
        raise HTTPException(503, "Traffic cache unavailable") from exc
    return run(engine_for(request), payload.id_institution, target,
               {r["time"]: r for r in rows}, payload.model, payload.explain)


@router.post("/inference/predict", response_model_exclude_unset=True)
def predict(request: Request, payload: Playground) -> Prediction:
    """Accept the format returned by /traffic/history?format=playground, in Unix ms."""
    target = boundary(from_ms(payload.target))
    history = {}
    for stamp, *values in payload.rows:
        time = from_ms(stamp)
        if time in history or not target - 168 * HOUR <= time < target:
            raise HTTPException(422, "Expected unique hours in the 168 hours before target")
        history[time] = dict(zip(MEASURES, values, strict=True))
    # Manual uploads retain the strict CSV contract. CESNET history uses native missing values.
    if target - 168 * HOUR not in history:
        raise HTTPException(422, "Missing weekly lag")
    return run(engine_for(request), int(payload.id), target, history, payload.model, payload.explain)
