"""HTTP layer of the scenario laboratory: POST /api/comparisons and POST /api/comparisons/export/{kind}.
Same guards as the simulation API: scientific execution is local-only (loopback clients unless explicitly opted in) and can be disabled."""
from __future__ import annotations

from fastapi import APIRouter, Request, Response

from ricetwin.api.simulation_models import ErrorResponse
from ricetwin.api.simulation_service import ApiError
from ricetwin.api.simulations import require_local_client
from ricetwin.scenarios.exports import EXPORTS
from ricetwin.scenarios.models import ComparisonReport, ComparisonRequest
from ricetwin.scenarios.service import ComparisonService

router = APIRouter(prefix="/api/comparisons", tags=["comparisons"])
_ERRORS = {403: {"model": ErrorResponse}, 422: {"model": ErrorResponse}, 500: {"model": ErrorResponse}, 503: {"model": ErrorResponse}, 504: {"model": ErrorResponse}}


def comparison_service_of(request: Request) -> ComparisonService:
    return request.app.state.comparison_service


@router.post("", response_model=ComparisonReport, responses=_ERRORS)
def create_comparison(body: ComparisonRequest, request: Request) -> ComparisonReport:
    require_local_client(request)
    return comparison_service_of(request).compare(body)


@router.post("/export/{kind}", responses={**_ERRORS, 200: {"content": {"text/csv": {}, "application/json": {}}}})
def export_comparison(kind: str, body: ComparisonRequest, request: Request) -> Response:
    if kind not in EXPORTS:
        raise ApiError(422, "INVALID_REQUEST", f"unknown export kind {kind!r}", ({"field": "kind", "message": f"one of {sorted(EXPORTS)}"},))
    require_local_client(request)
    report = comparison_service_of(request).compare(body)  # results come from the cache when this request has been run before
    build, media_type, extension = EXPORTS[kind]
    return Response(
        content=build(report), media_type=media_type,
        headers={"Content-Disposition": f'attachment; filename="mekong_ricetwin_{kind}_{report.comparison_id}.{extension}"', "Cache-Control": "no-store"},
    )
