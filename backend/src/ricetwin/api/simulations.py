"""HTTP layer of the simulation API: GET /api/simulations/sources and POST /api/simulations."""
from __future__ import annotations

from fastapi import APIRouter, Request

from ricetwin.api.simulation_models import (
    ErrorResponse, SimulationEnvelope, SimulationRunRequest, SourcesResponse,
)
from ricetwin.api.access import ENV_ALLOW_REMOTE, AccessConfigError, AccessPolicy, decide
from ricetwin.api.simulation_service import ApiError, SimulationService, build_provenance

__all__ = ["ENV_ALLOW_REMOTE", "require_local_client", "router"]  # ENV_ALLOW_REMOTE re-exported for older imports

router = APIRouter(prefix="/api/simulations", tags=["simulations"])

_ERRORS = {
    403: {"model": ErrorResponse}, 422: {"model": ErrorResponse}, 500: {"model": ErrorResponse},
    503: {"model": ErrorResponse}, 504: {"model": ErrorResponse},
}


def service_of(request: Request) -> SimulationService:
    return request.app.state.simulation_service


def require_local_client(request: Request) -> None:
    """Engine runs only for requests that pass the access policy (ricetwin.api.access): local, not proxied, not cross-site, token if configured.
    A configuration that would be unsafe fails closed (503), never open."""
    try:
        policy = AccessPolicy.from_env()
    except AccessConfigError as exc:
        raise ApiError(503, "ACCESS_MISCONFIGURED", "the server's access configuration is unsafe, so engine runs are refused", ({"field": "access", "message": str(exc)},))
    decision = decide(policy, request.client.host if request.client else None, request.headers)
    if not decision.allowed and policy.is_public:
        raise ApiError(403, "FORBIDDEN_ORIGIN", "simulations can only be started from this site's own pages",
                       ({"field": "access", "reason": decision.code, "message": decision.reason},))
    if not decision.allowed:
        raise ApiError(403, "LOCAL_ONLY", "the local scientific simulation can only be started from the machine that runs the server, through the RiceTwin web app",
                       ({"field": "access", "reason": decision.code, "message": decision.reason},))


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
