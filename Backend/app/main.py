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
        return JSONResponse({"error": exc.detail}, status_code=exc.status_code, headers=exc.headers)

    @api.exception_handler(RequestValidationError)
    async def invalid_request(request: Request, exc: RequestValidationError):
        return JSONResponse({"error": "Invalid request"}, status_code=422)

    @api.middleware("http")
    async def log_request(request: Request, call_next):
        start = perf_counter()
        try:
            response = await call_next(request)
        except Exception:
            logger.exception("Unhandled API error")
            response = JSONResponse({"error": "Internal server error"}, status_code=500)
        logger.info("%s %s %d %.2f ms", request.method, request.url.path,
                    response.status_code, (perf_counter() - start) * 1000)
        return response

    api.add_middleware(
        CORSMiddleware,
        allow_origins=[str(origin).rstrip("/") for origin in settings.cors_origins],
        allow_methods=["GET", "POST"],
        allow_headers=["Content-Type"],
    )
    return api
