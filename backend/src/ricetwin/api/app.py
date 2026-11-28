"""FastAPI application factory. Day 2: health. Day 7: the simulation API (synthetic demonstration + local scientific simulation).
Day 8: scenario comparisons. Day 9: the smart irrigation decision lab. Day 18: access policy (ricetwin.api.access), server mode, security headers,
JSON errors for unexpected failures."""
import logging

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from pydantic import BaseModel

from ricetwin import __version__
from ricetwin.api.access import AccessPolicy
from ricetwin.api.simulation_service import ApiError, SimulationService
from ricetwin.api.comparisons import router as comparisons_router
from ricetwin.api.decisions import router as decisions_router
from ricetwin.api.simulations import router as simulations_router
from ricetwin.decision.service import DecisionService
from ricetwin.scenarios.service import ComparisonService

SERVICE_NAME = "mekong-rice-twin-api"
log = logging.getLogger("ricetwin.api")

# Sent with every response. The API serves JSON only; none of it may be framed, sniffed as another type or stored by shared caches.
SECURITY_HEADERS = {
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "no-referrer",
    "Cache-Control": "no-store",
}


class HealthResponse(BaseModel):
    status: str
    service: str
    version: str  # Day 19: the project version (root VERSION file, scripts/version.py)


def _error_json(status: int, code: str, message: str, details=()) -> JSONResponse:
    return JSONResponse(status_code=status, content={"error": {"code": code, "message": message, "details": list(details)}})


def create_app(service: SimulationService | None = None) -> FastAPI:
    # An invalid or unsafe access configuration stops the server from starting (AccessConfigError), instead of running with a guess.
    policy = AccessPolicy.from_env()
    docs = {} if policy.mode == "local" else {"docs_url": None, "redoc_url": None, "openapi_url": None}  # no API docs in server mode
    app = FastAPI(title="Mekong RiceTwin API", version=__version__, **docs)
    app.state.deployment_mode = policy.mode
    app.state.simulation_service = service or SimulationService()
    app.state.comparison_service = ComparisonService(app.state.simulation_service)
    app.state.decision_service = DecisionService(app.state.simulation_service)

    @app.get("/api/health", response_model=HealthResponse)
    def health() -> HealthResponse:
        return HealthResponse(status="ok", service=SERVICE_NAME, version=__version__)

    @app.exception_handler(ApiError)
    async def _api_error(_: Request, exc: ApiError) -> JSONResponse:
        return _error_json(exc.status, exc.code, exc.message, exc.details)

    @app.exception_handler(RequestValidationError)
    async def _invalid_request(_: Request, exc: RequestValidationError) -> JSONResponse:
        details = [{"field": ".".join(str(p) for p in e["loc"] if p != "body"), "message": e["msg"]} for e in exc.errors()]
        return _error_json(422, "INVALID_REQUEST", "the request body is not a valid simulation configuration", details)

    @app.exception_handler(Exception)
    async def _unexpected(_: Request, exc: Exception) -> JSONResponse:
        # never send a traceback or internal message to the client; the server log keeps the details
        log.exception("unexpected error", exc_info=exc)
        return _error_json(500, "INTERNAL_ERROR", "an unexpected error occurred on the server")

    @app.middleware("http")
    async def _security_headers(request: Request, call_next):
        response = await call_next(request)
        for name, value in SECURITY_HEADERS.items():
            response.headers.setdefault(name, value)
        return response

    app.include_router(simulations_router)
    app.include_router(comparisons_router)
    app.include_router(decisions_router)
    return app


app = create_app()
