"""Pydantic models of the simulation API (Day 7). The scientific payload is the EXISTING `SimulationResult` contract:
the envelope only adds the request echo, an id, and a provenance summary derived from (and cross-checked against) that result.
No second simulation contract exists."""
from __future__ import annotations

from datetime import date
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator

from ricetwin.crop_engine.models import SimulationResult, sha256_of

API_VERSION = "1"

SourceId = Literal["synthetic_demonstration", "local_scientific"]
ScenarioId = Literal["normal", "drought", "excess_water"]
EngineCrop = Literal["PaddyRice", "PaddyRiceGDD"]


class _Frozen(BaseModel):
    model_config = ConfigDict(frozen=True, extra="forbid")


class SimulationRunRequest(_Frozen):
    """What the client may choose. Everything else (soil, bunds, ponding, irrigation, weather) is the documented baseline configuration."""

    source: SourceId
    scenario: ScenarioId = "normal"
    engine_crop: EngineCrop = "PaddyRice"
    planting_date: date | None = None  # local_scientific only; must lie inside the frozen weather dataset (checked by the service)

    @model_validator(mode="after")
    def _synthetic_is_fixed(self) -> "SimulationRunRequest":
        if self.source == "synthetic_demonstration" and (self.scenario != "normal" or self.engine_crop != "PaddyRice" or self.planting_date is not None):
            raise ValueError("the synthetic demonstration is a single fixed season: scenario, engine_crop and planting_date cannot be chosen")
        return self

    @property
    def cache_key(self) -> str:
        return sha256_of(self.model_dump(mode="json"))


class SourceInfo(_Frozen):
    id: SourceId
    label: str
    description: str
    is_synthetic: bool
    runs_crop_model: bool
    available: bool
    unavailable_reason: str | None = None
    scenarios: tuple[ScenarioId, ...]


class SourcesResponse(_Frozen):
    api_version: str = API_VERSION
    sources: tuple[SourceInfo, ...]


class SimulationProvenance(_Frozen):
    """A readable summary of where the numbers came from. Every field is derived from the result or the request; the service verifies it."""

    source: SourceId
    source_label: str
    is_synthetic: bool
    is_crop_model_output: bool
    engine_name: str
    engine_version: str
    engine_basis: str
    official_fao: bool
    model_status: Literal["PROVISIONAL", "NOT_APPLICABLE_SYNTHETIC"]
    calibration_status: Literal["NOT_CALIBRATED_NOT_LOCALLY_VALIDATED"]
    scenario_id: str
    weather_dataset_id: str
    weather_series_sha256: str
    weather_source_raw_sha256: str
    simulation_start: date
    simulation_end: date
    input_sha256: str
    result_sha256: str
    contract_version: str
    executed_utc: str
    license_note: str
    limitations: tuple[str, ...]


class SimulationEnvelope(_Frozen):
    api_version: str = API_VERSION
    simulation_id: str
    status: Literal["completed"] = "completed"
    cached: bool  # run-specific, NOT part of the result hash
    source: SourceId
    request: SimulationRunRequest
    provenance: SimulationProvenance
    result: SimulationResult


class ErrorBody(_Frozen):
    code: str
    message: str
    details: tuple[dict[str, Any], ...] = Field(default=())


class ErrorResponse(_Frozen):
    error: ErrorBody
