from typing import Literal

from fastapi import APIRouter, Request, Response
from pydantic import BaseModel

from app.artifacts import check_artifacts
from app.database import database_ready

router = APIRouter(prefix="/system", tags=["System"])


class Readiness(BaseModel):
    status: Literal["ready", "not_ready"]
    checks: dict[str, bool]


@router.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


@router.get("/readiness", responses={503: {"model": Readiness}})
def readiness(request: Request, response: Response) -> Readiness:
    root = request.app.state.settings.artifact_root
    checks = check_artifacts(root)
    if request.app.state.engine is not None:
        checks['database'] = database_ready(request.app.state.engine)
    if not all(checks.values()):
        response.status_code = 503
        return Readiness(status="not_ready", checks=checks)
    return Readiness(status="ready", checks=checks)


@router.get("/database", responses={503: {"model": Readiness}})
def database(request: Request, response: Response) -> Readiness:
    ready = database_ready(request.app.state.engine)
    if not ready:
        response.status_code = 503
    return Readiness(status="ready" if ready else "not_ready", checks={"database": ready})
