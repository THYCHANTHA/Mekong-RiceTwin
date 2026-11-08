"""HTTP layer of the simulation API: GET /api/simulations/sources and POST /api/simulations."""
from __future__ import annotations

import os

from fastapi import APIRouter, Request

from ricetwin.api.simulation_models import (
    ErrorResponse, SimulationEnvelope, SimulationRunRequest, SourcesResponse,
)
from ricetwin.api.simulation_service import ApiError, SimulationService, build_provenance

ENV_ALLOW_REMOTE = "RICETWIN_ALLOW_REMOTE_SCIENTIFIC"
LOOPBACK_HOSTS = {"127.0.0.1", "::1", "localhost"}

router = APIRouter(prefix="/api/simulations", tags=["simulations"])

_ERRORS = {
    403: {"model": ErrorResponse}, 422: {"model": ErrorResponse}, 500: {"model": ErrorResponse},
    503: {"model": ErrorResponse}, 504: {"model": ErrorResponse},
}


def service_of(request: Request) -> SimulationService:
    return request.app.state.simulation_service


def require_local_client(request: Request) -> None:
    """The scientific source runs a third-party model whose licence is unresolved: only the local machine may trigger it."""
    host = request.client.host if request.client else None
    if host in LOOPBACK_HOSTS or os.environ.get(ENV_ALLOW_REMOTE) == "1":
        return
    raise ApiError(403, "LOCAL_ONLY", "the local scientific simulation can only be started from the machine that runs the server")


@router.get("/sources", response_model=SourcesResponse)
def list_sources(request: Request) -> SourcesResponse:
    return SourcesResponse(sources=tuple(service_of(request).sources()))


@router.post("", response_model=SimulationEnvelope, responses=_ERRORS)
def create_simulation(body: SimulationRunRequest, request: Request) -> SimulationEnvelope:
    if body.source == "local_scientific":
        require_local_client(request)
    outcome = service_of(request).run(body)
    result = outcome.result
    return SimulationEnvelope(
        simulation_id=f"sim_{result.result_sha256[:20]}", cached=outcome.cached, source=body.source, request=body,
        provenance=build_provenance(body, result), result=result,
    )
