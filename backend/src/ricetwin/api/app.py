"""FastAPI application factory. Day 2: health. Day 7: the simulation API (synthetic demonstration + local scientific simulation).
Day 8: scenario comparisons. Day 9: the smart irrigation decision lab. Day 18: access policy (ricetwin.api.access), server mode, security headers,
JSON errors for unexpected failures. Day 21: public mode (cost limits, ricetwin.api.limits) and, optionally, the built web app served by the same
process (RICETWIN_STATIC_DIR), so a deployment is one service on one origin."""
import logging
import os
from pathlib import Path

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from pydantic import BaseModel

from ricetwin import __version__
from ricetwin.api.access import AccessPolicy
from ricetwin.api.limits import PublicLimits, cost_of
from ricetwin.api.simulation_service import ApiError, SimulationService
from ricetwin.api.comparisons import router as comparisons_router
from ricetwin.api.decisions import router as decisions_router
from ricetwin.api.simulations import router as simulations_router
from ricetwin.decision.service import DecisionService
from ricetwin.scenarios.service import ComparisonService

SERVICE_NAME = "mekong-rice-twin-api"
ENV_STATIC_DIR = "RICETWIN_STATIC_DIR"
IMMUTABLE = "public, max-age=31536000, immutable"  # Vite's hashed files in /assets/ never change under the same name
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

    if policy.is_public:
        limits = PublicLimits.from_env()
        app.state.public_limits = limits

        @app.middleware("http")
        async def _public_limits(request: Request, call_next):
            if request.method != "POST" or not request.url.path.startswith("/api/"):
                return await call_next(request)
            client = limits.client_key(request.client.host if request.client else None, request.headers)
            refusal = limits.admit(client, cost_of(request.url.path), request.headers.get("content-length"))
            if refusal is not None:
                response = _error_json(refusal.status, refusal.code, refusal.message)
                if refusal.retry_after_s:
                    response.headers["Retry-After"] = str(refusal.retry_after_s)
                return response
            try:
                return await call_next(request)
            finally:
                limits.release()

    @app.middleware("http")
    async def _security_headers(request: Request, call_next):
        response = await call_next(request)
        path = request.url.path
        for name, value in SECURITY_HEADERS.items():
            if name == "Cache-Control" and not path.startswith("/api/"):
                value = IMMUTABLE if path.startswith("/assets/") and response.status_code == 200 else "no-cache"
            response.headers.setdefault(name, value)
        return response

    app.include_router(simulations_router)
    app.include_router(comparisons_router)
    app.include_router(decisions_router)

    static_dir = os.environ.get(ENV_STATIC_DIR)
    if static_dir:  # Day 21: the built web app (frontend/dist) on the same origin as the API; mounted last so /api/* always reaches the API
        from fastapi.staticfiles import StaticFiles

        if not (Path(static_dir) / "index.html").is_file():
            raise RuntimeError(f"{ENV_STATIC_DIR}={static_dir!r} does not contain index.html (run npm run build)")
        app.mount("/", StaticFiles(directory=static_dir, html=True), name="web")
    return app


app = create_app()
