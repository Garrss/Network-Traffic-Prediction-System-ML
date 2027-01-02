import asyncio
from contextlib import asynccontextmanager
import logging
from time import perf_counter

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException

from app.automatic import worker
from app.automatic_api import router as automatic_router
from app.bandwidth_api import router as bandwidth_router
from app.config import Settings, load_settings
from app.forecast_api import router as forecast_router
from app.inference_api import router as inference_router
from app.simulation_api import router as simulation_router
from app.system import router
from app.traffic_api import router as traffic_router
from app.database import build_engine

logger = logging.getLogger("cesnet.api")


def error_response(request: Request, status: int, message: str, headers=None):
    body = {"error": message}
    headers = dict(headers or {})
    if request.url.path.startswith("/api/v1/automatic"):
        if message == "Simulation database unavailable":
            body["error"] = "Schedule database unavailable"
        if message == "Database not configured":
            code, recovery = "database_not_configured", "check_configuration"
        elif status == 409 and request.url.path.endswith("/control"):
            code, recovery = "schedule_conflict", "refresh"
        elif status == 409:
            code, recovery = "request_conflict", "review_settings"
        elif status == 404 and message == "Unknown automatic schedule":
            code, recovery = "schedule_not_found", "review_selection"
        elif status == 404:
            code, recovery = "not_found", "review_selection"
        elif status == 422:
            code, recovery = "invalid_request", "review_settings"
        elif status == 503:
            code, recovery = "service_unavailable", "retry_read"
            headers.setdefault("Retry-After", "2")
        else:
            code, recovery = "request_failed", "refresh"
        body.update(code=code, recovery=recovery)
    return JSONResponse(body, status_code=status, headers=headers)


def create_app(settings: Settings | None = None) -> FastAPI:
    settings = settings or load_settings()
    logging.basicConfig(format="%(asctime)s %(levelname)s %(name)s %(message)s")
    logger.setLevel(settings.log_level)
    engine = build_engine(settings)

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        if engine is not None:
            app.state.stop_automatic = False
            app.state.automatic_loop = asyncio.get_running_loop()
            app.state.automatic_wake = asyncio.Event()
            scheduler = asyncio.create_task(worker(app))
        try:
            yield
        finally:
            if engine is not None:
                app.state.stop_automatic = True
                app.state.automatic_wake.set()
                await scheduler
                del app.state.automatic_loop
                engine.dispose()

    api = FastAPI(title="CESNET Traffic Prediction API", version="0.11.0", lifespan=lifespan)
    api.state.engine = engine
    api.state.settings = settings
    api.include_router(router, prefix="/api/v1")
    api.include_router(automatic_router, prefix="/api/v1")
    api.include_router(simulation_router, prefix="/api/v1")
    api.include_router(bandwidth_router, prefix="/api/v1")
    api.include_router(inference_router, prefix="/api/v1")
    api.include_router(forecast_router, prefix="/api/v1")
    api.include_router(traffic_router, prefix="/api/v1")

    @api.exception_handler(HTTPException)
    async def http_error(request: Request, exc: HTTPException):
        return error_response(request, exc.status_code, exc.detail, exc.headers)

    @api.exception_handler(RequestValidationError)
    async def invalid_request(request: Request, exc: RequestValidationError):
        return error_response(request, 422, "Invalid request")

    @api.middleware("http")
    async def log_request(request: Request, call_next):
        start = perf_counter()
        try:
            response = await call_next(request)
        except Exception:
            logger.exception("Unhandled API error")
            response = error_response(request, 500, "Internal server error")
        if request.url.path.startswith("/api/v1/automatic"):
            response.headers["Cache-Control"] = "no-store"
        logger.info("%s %s %d %.2f ms", request.method, request.url.path,
                    response.status_code, (perf_counter() - start) * 1000)
        return response

    api.add_middleware(
        CORSMiddleware,
        allow_origins=[str(origin).rstrip("/") for origin in settings.cors_origins],
        allow_methods=["GET", "POST"],
        allow_headers=["Content-Type"],
        expose_headers=["Retry-After"],
    )
    return api
