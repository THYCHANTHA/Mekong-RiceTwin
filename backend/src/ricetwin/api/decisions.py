"""HTTP layer of the Smart Farm Decision Lab (Day 9, gate G8). Same guards as the simulation API: engine execution is local-only and can be disabled.

  GET  /api/decisions/capabilities        supported / unsupported irrigation methods, units, defaults, limits, the three challenge configurations
  POST /api/decisions/optimize            the constrained candidate search (OptimizationRequest -> OptimizationReport)
  POST /api/decisions/evaluate            one strategy in full (StrategyRequest -> StrategyEvaluation); deterministic, so a candidate re-evaluated here has the same hash
  POST /api/decisions/export/{kind}       downloads built from the OptimizationReport (served from the run cache when the request was run before)
"""
from __future__ import annotations

from fastapi import APIRouter, Request, Response

from ricetwin.api.simulation_models import ErrorResponse
from ricetwin.api.simulation_service import ApiError
from ricetwin.api.simulations import require_local_client
from ricetwin.crop_engine.exceptions import UnsupportedEngineVersionError
from ricetwin.decision.capabilities import capabilities
from ricetwin.decision.exports import EXPORTS
from ricetwin.decision.models import DecisionCapabilities, OptimizationReport, OptimizationRequest, StrategyEvaluation, StrategyRequest
from ricetwin.decision.service import DecisionService

router = APIRouter(prefix="/api/decisions", tags=["decisions"])
_ERRORS = {403: {"model": ErrorResponse}, 422: {"model": ErrorResponse}, 500: {"model": ErrorResponse}, 503: {"model": ErrorResponse}, 504: {"model": ErrorResponse}}


def decision_service_of(request: Request) -> DecisionService:
    return request.app.state.decision_service


@router.get("/capabilities", response_model=DecisionCapabilities, responses=_ERRORS)
def get_capabilities(request: Request) -> DecisionCapabilities:
    try:
        meta = request.app.state.simulation_service.engine_metadata()
    except UnsupportedEngineVersionError as exc:
        raise ApiError(503, "ENGINE_UNAVAILABLE", str(exc)) from exc
    return capabilities(meta.name, meta.version)


@router.post("/optimize", response_model=OptimizationReport, responses=_ERRORS)
def optimize(body: OptimizationRequest, request: Request) -> OptimizationReport:
    require_local_client(request)
    return decision_service_of(request).optimize(body)


@router.post("/evaluate", response_model=StrategyEvaluation, responses=_ERRORS)
def evaluate(body: StrategyRequest, request: Request) -> StrategyEvaluation:
    require_local_client(request)
    return decision_service_of(request).evaluate(body)


@router.post("/export/{kind}", responses={**_ERRORS, 200: {"content": {"text/csv": {}, "application/json": {}, "text/markdown": {}}}})
def export(kind: str, body: OptimizationRequest, request: Request) -> Response:
    if kind not in EXPORTS:
        raise ApiError(422, "INVALID_REQUEST", f"unknown export kind {kind!r}", ({"field": "kind", "message": f"one of {sorted(EXPORTS)}"},))
    require_local_client(request)
    report = decision_service_of(request).optimize(body)
    build, media_type, extension = EXPORTS[kind]
    return Response(
        content=build(report), media_type=media_type,
        headers={"Content-Disposition": f'attachment; filename="mekong_ricetwin_{kind}_{report.optimization_id}.{extension}"', "Cache-Control": "no-store"},
    )
