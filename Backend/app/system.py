from typing import Literal

from fastapi import APIRouter, Request, Response
from pydantic import BaseModel

from app.artifacts import check_artifacts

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
    if not all(checks.values()):
        response.status_code = 503
        return Readiness(status="not_ready", checks=checks)
    return Readiness(status="ready", checks=checks)
