"""Pydantic contracts of the crop-engine layer (the single source of truth for data shapes).

Everything is immutable (frozen models, tuples). No third-party engine object ever appears in these models.
All physical quantities carry their unit in the field name. Daily series are columnar and share ONE date index.
"""
from __future__ import annotations

import hashlib
import json
from datetime import date
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

CONTRACT_VERSION = "1.0.0"


class _Frozen(BaseModel):
    model_config = ConfigDict(frozen=True, extra="forbid")


def canonical_json(obj: Any) -> str:
    return json.dumps(obj, sort_keys=True, separators=(",", ":"), ensure_ascii=True, allow_nan=False)


def sha256_of(obj: Any) -> str:
    return hashlib.sha256(canonical_json(obj).encode("ascii")).hexdigest()


# ------------------------------------------------------------------------------------------------ metadata
class EngineMetadata(_Frozen):
    name: str
    version: str
    basis: str
    official_fao: bool
    python_version: str
    numpy_version: str
    pandas_version: str
    license_note: str
    contract_version: str = CONTRACT_VERSION


# ------------------------------------------------------------------------------------------------ weather
class WeatherModification(_Frozen):
    """A documented, reversible change applied to the real weather series (never hidden)."""

    kind: Literal["rain_multiplier"]
    start: date
    end: date
    factor: float = Field(ge=0.0, le=10.0)
    reason: str = Field(min_length=3)

    @model_validator(mode="after")
    def _order(self) -> "WeatherModification":
        if self.end < self.start:
            raise ValueError("end before start")
        return self


class WeatherSeries(_Frozen):
    """Daily weather handed to an engine. Unit names mirror the frozen dataset columns they came from."""

    dataset_id: str
    latitude: float = Field(ge=-90, le=90)
    longitude: float = Field(ge=-180, le=180)
    source_raw_sha256: str = Field(min_length=64, max_length=64)
    source_table_sha256: str = Field(min_length=64, max_length=64)
    column_map: dict[str, str]  # engine input -> dataset column, e.g. {"MinTemp": "T2M_MIN"}
    modifications: tuple[WeatherModification, ...] = ()
    dates: tuple[date, ...]
    tmin_c: tuple[float, ...]
    tmax_c: tuple[float, ...]
    rain_mm: tuple[float, ...]
    eto_mm: tuple[float, ...]

    @model_validator(mode="after")
    def _lengths(self) -> "WeatherSeries":
        n = len(self.dates)
        for name in ("tmin_c", "tmax_c", "rain_mm", "eto_mm"):
            if len(getattr(self, name)) != n:
                raise ValueError(f"{name} has {len(getattr(self, name))} values but there are {n} dates")
        return self

    def binding(self) -> "WeatherBinding":
        return WeatherBinding(
            dataset_id=self.dataset_id, source_raw_sha256=self.source_raw_sha256, source_table_sha256=self.source_table_sha256,
            series_sha256=self.series_sha256, modifications=self.modifications,
        )

    @property
    def series_sha256(self) -> str:
        """Hash of the numbers actually given to the engine (after any modification)."""
        return sha256_of({
            "dates": [d.isoformat() for d in self.dates],
            "tmin_c": list(self.tmin_c), "tmax_c": list(self.tmax_c), "rain_mm": list(self.rain_mm), "eto_mm": list(self.eto_mm),
        })


class WeatherBinding(_Frozen):
    """How a request refers to its weather (the numbers themselves travel as a WeatherSeries)."""

    dataset_id: str
    source_raw_sha256: str
    source_table_sha256: str
    series_sha256: str
    modifications: tuple[WeatherModification, ...] = ()


# ------------------------------------------------------------------------------------------------ request parts
IrrigationMethod = Literal["none", "schedule", "constant_depth", "soil_moisture_threshold", "net"]
LayerState = Literal["SAT", "FC", "WP"]


class TileDrainageSpec(_Frozen):
    enabled: bool = False
    drain_depth_m: float | None = Field(default=None, gt=0)
    drain_target_m3_m3: float | None = Field(default=None, gt=0, lt=1)  # None -> field capacity (engine rule)
    drain_coeff: float = Field(default=1.0, gt=0, le=1)


class SoilSpec(_Frozen):
    preset: Literal["Paddy"] = "Paddy"
    compartment_thickness_m: tuple[float, ...] = (0.1,) * 12
    tile_drainage: TileDrainageSpec = TileDrainageSpec()

    @field_validator("compartment_thickness_m")
    @classmethod
    def _positive(cls, v: tuple[float, ...]) -> tuple[float, ...]:
        if not v or any(x <= 0 for x in v):
            raise ValueError("compartment thicknesses must be positive and non-empty")
        return v


class CropSpec(_Frozen):
    engine_crop: Literal["PaddyRice", "PaddyRiceGDD"] = "PaddyRice"
    planting_date: date
    harvest_date_latest: date | None = None


class FieldSpec(_Frozen):
    bunds: bool = True
    bund_height_mm: float = Field(default=150.0, ge=0, le=1000)
    initial_ponding_mm: float = Field(default=0.0, ge=0)


class IrrigationEvent(_Frozen):
    date: date
    depth_mm: float = Field(gt=0)


class IrrigationSpec(_Frozen):
    method: IrrigationMethod = "none"
    schedule: tuple[IrrigationEvent, ...] = ()
    constant_depth_mm: float = Field(default=0.0, ge=0)
    max_irrigation_mm_per_day: float = Field(default=25.0, gt=0)  # engine default
    application_efficiency_pct: float = Field(default=100.0, gt=0, le=100)
    max_season_irrigation_mm: float = Field(default=10_000.0, gt=0)
    soil_moisture_targets_pct: tuple[float, float, float, float] = (100.0, 100.0, 100.0, 100.0)
    net_target_pct_taw: float = Field(default=80.0, gt=0, le=100)


class InitialWaterSpec(_Frozen):
    """Initial volumetric water content of EVERY soil layer (a missing layer would silently start at 0 m3/m3)."""

    per_layer: tuple[LayerState, ...] = ("SAT", "SAT")


class Co2Spec(_Frozen):
    source: Literal["package_default_mauna_loa"] = "package_default_mauna_loa"


class SimulationRequest(_Frozen):
    schema_version: str = CONTRACT_VERSION
    scenario_id: Literal["normal", "drought", "excess_water", "custom"] = "custom"
    label: str = Field(min_length=1)
    simulation_start: date
    simulation_end: date
    crop: CropSpec
    soil: SoilSpec = SoilSpec()
    field: FieldSpec = FieldSpec()
    irrigation: IrrigationSpec = IrrigationSpec()
    initial_water: InitialWaterSpec = InitialWaterSpec()
    co2: Co2Spec = Co2Spec()
    weather: WeatherBinding

    @property
    def input_sha256(self) -> str:
        """Hash of every selected configuration, the weather binding included."""
        return sha256_of(self.model_dump(mode="json"))


# ------------------------------------------------------------------------------------------------ result parts
class SoilLayerResolved(_Frozen):
    layer: int
    modelled_thickness_m: float
    theta_wp_m3_m3: float
    theta_fc_m3_m3: float
    theta_sat_m3_m3: float
    ksat_mm_day: float


class SoilResolved(_Frozen):
    preset: str
    curve_number: float
    readily_evaporable_water_mm: float
    compartment_thickness_m: tuple[float, ...]
    modelled_depth_m: float
    layers: tuple[SoilLayerResolved, ...]
    tile_drainage: TileDrainageSpec
    note: str


class ResolvedConfig(_Frozen):
    """Everything the engine was actually given (selected + engine defaults that matter)."""

    crop_name: str
    crop_parameters: dict[str, float | str | int]
    planting_mm_dd: str
    soil: SoilResolved
    bunds: bool
    bund_height_mm: float
    initial_ponding_mm: float
    irrigation_method_code: int
    irrigation: IrrigationSpec
    initial_water: InitialWaterSpec
    initial_theta_m3_m3: tuple[float, ...]
    co2_reference_ppm: float
    co2_ppm_for_simulation_year: float | None
    weather_column_order: tuple[str, ...]


class DailyWeatherUsed(_Frozen):
    tmin_c: tuple[float, ...]
    tmax_c: tuple[float, ...]
    rain_mm: tuple[float, ...]
    eto_mm: tuple[float, ...]


class DailyCrop(_Frozen):
    growing_season: tuple[bool, ...]
    days_after_planting: tuple[int, ...]
    gdd_c_day: tuple[float, ...]
    gdd_cumulative_c_day: tuple[float, ...]
    root_depth_m: tuple[float, ...]
    canopy_cover_fraction: tuple[float, ...]
    canopy_cover_no_stress_fraction: tuple[float, ...]
    biomass_g_m2: tuple[float, ...]
    biomass_no_stress_g_m2: tuple[float, ...]
    harvest_index: tuple[float, ...]
    harvest_index_adjusted: tuple[float, ...]
    dry_yield_t_ha: tuple[float, ...]
    fresh_yield_t_ha: tuple[float, ...]
    yield_potential_t_ha: tuple[float, ...]


class DailyWater(_Frozen):
    ponded_water_mm: tuple[float, ...]  # engine "surface_storage": free water above the soil held by bunds, end of day
    root_zone_water_mm: tuple[float, ...]  # engine "Wr"
    irrigation_reported_mm: tuple[float, ...]  # engine "IrrDay" (gross; for method 'net' it is the net amount)
    irrigation_to_field_mm: tuple[float, ...]  # amount that actually enters the field (reported x efficiency; net: as is)
    infiltration_mm: tuple[float, ...]
    runoff_mm: tuple[float, ...]
    deep_percolation_mm: tuple[float, ...]
    tile_drainage_mm: tuple[float, ...]
    capillary_rise_mm: tuple[float, ...]
    groundwater_inflow_mm: tuple[float, ...]
    soil_evaporation_mm: tuple[float, ...]
    soil_evaporation_potential_mm: tuple[float, ...]
    transpiration_mm: tuple[float, ...]
    transpiration_potential_mm: tuple[float, ...]
    soil_water_content_m3_m3: tuple[tuple[float, ...], ...]  # [day][compartment]
    soil_water_mm: tuple[float, ...]  # derived: sum(theta * thickness * 1000)
    total_storage_mm: tuple[float, ...]  # derived: soil_water_mm + ponded_water_mm
    storage_change_mm: tuple[float, ...]  # derived
    external_input_mm: tuple[float, ...]  # derived: rain + irrigation_to_field + capillary rise + groundwater inflow
    external_output_mm: tuple[float, ...]  # derived: runoff + deep percolation + tile drainage + soil evaporation + transpiration
    water_balance_residual_mm: tuple[float, ...]  # derived: input - output - storage_change (should be ~0)


class DailySeries(_Frozen):
    dates: tuple[date, ...]
    weather: DailyWeatherUsed
    crop: DailyCrop
    water: DailyWater


class WaterBalanceCheck(_Frozen):
    equation: str
    tolerance_mm: float
    max_abs_daily_residual_mm: float
    sum_residual_mm: float
    cumulative_input_mm: float
    cumulative_output_mm: float
    storage_change_season_mm: float
    closes_within_tolerance: bool
    terms_included: tuple[str, ...]
    terms_not_available: tuple[str, ...]
    notes: tuple[str, ...]


class Phenology(_Frozen):
    """Milestones DERIVED from the daily outputs (definitions in docs/SCIENTIFIC_METHOD.md); not engine fields."""

    first_green_canopy_dap: int | None
    max_root_depth_reached_dap: int | None
    peak_canopy_dap: int | None
    senescence_start_dap: int | None
    harvest_index_build_start_dap: int | None
    maturity_dap: int
    peak_canopy_cover_fraction: float
    max_root_depth_m: float


class SeasonSummary(_Frozen):
    planting_date: date
    last_simulated_date: date  # last day with engine output (day index = harvest_step)
    harvest_date: date  # as reported by the engine: the end of the last simulated day (= last_simulated_date + 1 day)
    season_length_days: int
    harvest_step: int
    dry_yield_t_ha: float
    fresh_yield_t_ha: float
    yield_potential_t_ha: float
    peak_biomass_g_m2: float
    rain_mm: float
    irrigation_reported_mm: float
    irrigation_to_field_mm: float
    soil_evaporation_mm: float
    transpiration_mm: float
    evapotranspiration_mm: float
    runoff_mm: float
    deep_percolation_mm: float
    tile_drainage_mm: float
    capillary_rise_mm: float
    groundwater_inflow_mm: float
    initial_storage_mm: float
    final_storage_mm: float
    water_productivity_kg_m3_rain_plus_irrigation: float
    water_productivity_kg_m3_evapotranspiration: float
    phenology: Phenology


class ExcessWaterIndicators(_Frozen):
    """Reported SEPARATELY from yield: the source crop file has no waterlogging yield response."""

    days_with_ponding: int
    days_ponding_at_bund_capacity: int
    max_ponded_depth_mm: float
    mean_ponded_depth_mm: float
    ponded_depth_mm_days: float
    overtopping_runoff_mm: float
    deep_percolation_mm: float
    rain_lost_to_runoff_and_percolation_fraction: float
    bund_height_mm: float
    interpretation: str


class ParameterProvenance(_Frozen):
    name: str
    value: str
    category: Literal[
        "source_model_default", "synthetic_assumption", "cambodia_specific", "calibrated", "measured_observation",
        "external_gridded_data", "engine_internal",
    ]
    calibrated: bool
    note: str


class ModelWarning(_Frozen):
    code: str
    message: str


class Execution(_Frozen):
    """Run-specific facts that are NOT part of the reproducibility hash."""

    executed_utc: str
    wall_seconds: float


class SimulationResult(_Frozen):
    contract_version: str = CONTRACT_VERSION
    engine: EngineMetadata
    scenario_id: str
    label: str
    request: SimulationRequest
    resolved: ResolvedConfig
    input_sha256: str
    weather_series_sha256: str
    weather_source_raw_sha256: str
    daily: DailySeries
    summary: SeasonSummary
    water_balance: WaterBalanceCheck
    excess_water: ExcessWaterIndicators
    parameter_provenance: tuple[ParameterProvenance, ...]
    calibration_status: Literal["NOT_CALIBRATED_NOT_LOCALLY_VALIDATED"] = "NOT_CALIBRATED_NOT_LOCALLY_VALIDATED"
    warnings: tuple[ModelWarning, ...]
    execution: Execution
    result_sha256: str = ""

    def compute_hash(self) -> str:
        """SHA-256 of the whole result except `execution` and the hash itself (deterministic)."""
        d = self.model_dump(mode="json", exclude={"execution", "result_sha256"})
        return sha256_of(d)
