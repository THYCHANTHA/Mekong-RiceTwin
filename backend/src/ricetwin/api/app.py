"""FastAPI application factory. Day 2: health. Day 7: the simulation API (synthetic demonstration + local scientific simulation).
Day 8: scenario comparisons. Day 9: the smart irrigation decision lab."""
from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from pydantic import BaseModel

from ricetwin.api.simulation_service import ApiError, SimulationService
from ricetwin.api.comparisons import router as comparisons_router
from ricetwin.api.decisions import router as decisions_router
from ricetwin.api.simulations import router as simulations_router
from ricetwin.decision.service import DecisionService
from ricetwin.scenarios.service import ComparisonService

SERVICE_NAME = "mekong-rice-twin-api"


class HealthResponse(BaseModel):
    status: str
    service: str


def _error_json(status: int, code: str, message: str, details=()) -> JSONResponse:
    return JSONResponse(status_code=status, content={"error": {"code": code, "message": message, "details": list(details)}})


def create_app(service: SimulationService | None = None) -> FastAPI:
    app = FastAPI(title="Mekong RiceTwin API", version="0.7.0")
    app.state.simulation_service = service or SimulationService()
    app.state.comparison_service = ComparisonService(app.state.simulation_service)
    app.state.decision_service = DecisionService(app.state.simulation_service)

    @app.get("/api/health", response_model=HealthResponse)
    def health() -> HealthResponse:
        return HealthResponse(status="ok", service=SERVICE_NAME)

    @app.exception_handler(ApiError)
    async def _api_error(_: Request, exc: ApiError) -> JSONResponse:
        return _error_json(exc.status, exc.code, exc.message, exc.details)

    @app.exception_handler(RequestValidationError)
    async def _invalid_request(_: Request, exc: RequestValidationError) -> JSONResponse:
        details = [{"field": ".".join(str(p) for p in e["loc"] if p != "body"), "message": e["msg"]} for e in exc.errors()]
        return _error_json(422, "INVALID_REQUEST", "the request body is not a valid simulation configuration", details)

    app.include_router(simulations_router)
    app.include_router(comparisons_router)
    app.include_router(decisions_router)
    return app


app = create_app()
