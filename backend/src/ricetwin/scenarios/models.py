"""Contracts of the scenario comparison laboratory (Day 8). Frozen, `extra="forbid"`. The scientific payload of every scenario is the EXISTING
`SimulationResult`; configuration types (crop, soil, field, irrigation) are the existing crop-engine specs, not copies."""
from __future__ import annotations

import json
from datetime import date
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

from ricetwin.api.simulation_models import EngineCrop, SimulationProvenance
from ricetwin.crop_engine.models import Co2Spec, CropSpec, FieldSpec, InitialWaterSpec, IrrigationSpec, SimulationResult, SoilSpec, sha256_of
from ricetwin.scenarios.economics import EconomicsInputs, EconomicsResult

COMPARISON_API_VERSION = "1"
ScenarioId = Literal["normal", "drought", "excess_water"]
CANONICAL_ORDER: tuple[str, ...] = ("normal", "drought", "excess_water")


class _Frozen(BaseModel):
    model_config = ConfigDict(frozen=True, extra="forbid")


# ------------------------------------------------------------------------------------------------ definitions and manifest
class RainfallTransformation(_Frozen):
    """The ONLY thing that differs between scenarios: a documented multiplier on rainfall. Day numbers count from planting (day 1 = planting day), inclusive."""

    kind: Literal["none", "multiplier"]
    factor: float = Field(ge=0.0, le=10.0)
    first_day_after_planting: int | None = Field(default=None, ge=1)
    last_day_after_planting: int | None = Field(default=None, ge=1)  # None = to the end of the simulated window (the engine stops itself at maturity)
    description: str


class ScenarioDefinition(_Frozen):
    scenario_id: ScenarioId
    name: str
    description: str
    kind: Literal["BASELINE_REFERENCE", "CONTROLLED_STRESS_TEST"]
    rainfall: RainfallTransformation


class ScenarioManifestEntry(_Frozen):
    """What was actually executed for one scenario. Immutable: it is built from the result after the run and is covered by `manifest_sha256`."""

    scenario_id: ScenarioId
    name: str
    description: str
    kind: Literal["BASELINE_REFERENCE", "CONTROLLED_STRESS_TEST"]
    engine_name: str
    engine_version: str
    engine_basis: str
    model_status: Literal["PROVISIONAL"]
    calibration_status: Literal["NOT_CALIBRATED_NOT_LOCALLY_VALIDATED"]
    weather_dataset_id: str
    weather_source: str
    weather_source_raw_sha256: str
    original_weather_sha256: str  # the untransformed slice of the frozen dataset for the simulated window
    transformed_weather_sha256: str  # what the engine received (equals the original for NORMAL)
    crop: CropSpec
    soil: SoilSpec
    field: FieldSpec
    irrigation: IrrigationSpec
    initial_water: InitialWaterSpec
    co2: Co2Spec
    planting_date: date
    simulation_start: date
    simulation_end: date
    rainfall_transformation: RainfallTransformation
    transformation_first_date: date | None  # the calendar dates the day numbers resolve to
    transformation_last_date: date | None
    input_sha256: str
    result_sha256: str
    cache_key: str
    limitations: tuple[str, ...]


class ScenarioManifest(_Frozen):
    dataset_id: str
    weather_source_raw_sha256: str
    engine_name: str
    engine_version: str
    entries: tuple[ScenarioManifestEntry, ...]
    manifest_sha256: str


# ------------------------------------------------------------------------------------------------ metrics
class MetricValue(_Frozen):
    id: str
    label: str
    group: Literal["crop", "canopy", "water", "productivity"]
    unit: str
    value: float | None
    available: bool
    unavailable_reason: str | None = None
    definition: str


class MetricDelta(_Frozen):
    id: str
    absolute: float | None
    absolute_unavailable_reason: str | None = None
    percent: float | None
    percent_unavailable_reason: str | None = None


# ------------------------------------------------------------------------------------------------ time series
class ScenarioValues(_Frozen):
    scenario_id: ScenarioId
    values: tuple[float | None, ...]  # one entry per aligned date; None = the scenario has no record for that date (never zero-filled)


class SeriesChannel(_Frozen):
    id: str
    label: str
    unit: str
    transformation: Literal["none", "cumulative_sum"]
    by_scenario: tuple[ScenarioValues, ...]


class ComparisonSeries(_Frozen):
    """Daily series joined on CALENDAR DATE (and checked against the day number after planting). No interpolation, smoothing or zero-fill."""

    dates: tuple[date, ...]
    day_after_planting: tuple[int | None, ...]
    channels: tuple[SeriesChannel, ...]
    alignment_note: str


# ------------------------------------------------------------------------------------------------ request, outcome, report
class ComparisonRequest(_Frozen):
    planting_date: date | None = None
    engine_crop: EngineCrop = "PaddyRice"
    scenarios: tuple[ScenarioId, ...] = CANONICAL_ORDER
    economics: EconomicsInputs | None = None  # None = the illustrative default assumptions (flagged as such)

    @field_validator("scenarios")
    @classmethod
    def _normal_is_required_and_order_is_canonical(cls, v: tuple[str, ...]) -> tuple[str, ...]:
        if len(set(v)) != len(v):
            raise ValueError("scenarios must not repeat")
        if "normal" not in v:
            raise ValueError("NORMAL is the reference for every difference and must always be included")
        return tuple(sorted(v, key=CANONICAL_ORDER.index))


class ScenarioOutcome(_Frozen):
    definition: ScenarioDefinition
    manifest: ScenarioManifestEntry
    simulation_id: str
    provenance: SimulationProvenance
    result: SimulationResult  # complete daily outputs, preserved
    metrics: tuple[MetricValue, ...]
    deltas_vs_normal: tuple[MetricDelta, ...]
    economics: EconomicsResult


class ComparisonReport(_Frozen):
    api_version: str = COMPARISON_API_VERSION
    comparison_id: str
    request: ComparisonRequest
    economics_inputs: EconomicsInputs
    economics_inputs_are_defaults: bool
    manifest: ScenarioManifest
    outcomes: tuple[ScenarioOutcome, ...]
    series: ComparisonSeries
    statements: tuple[str, ...]  # the stress-test, no-flood-damage and illustrative-economics statements, always present
    limitations: tuple[str, ...]
    report_sha256: str


VOLATILE_KEYS = frozenset({"executed_utc", "wall_seconds", "cached"})


def strip_volatile(obj: Any) -> Any:
    """Remove run-specific fields (timestamps, wall time) so hashes depend only on content."""
    if isinstance(obj, dict):
        return {k: strip_volatile(v) for k, v in obj.items() if k not in VOLATILE_KEYS}
    if isinstance(obj, list):
        return [strip_volatile(v) for v in obj]
    return obj


def content_hash(model: BaseModel, exclude: set[str]) -> str:
    return sha256_of(strip_volatile(json.loads(model.model_dump_json(exclude=exclude))))
