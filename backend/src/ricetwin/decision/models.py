"""Contracts of the Smart Farm Decision Lab (Day 9, gate G8). Frozen, `extra="forbid"`: an unknown or unsupported setting is REJECTED, never ignored.

The scientific payload of every executed strategy is the EXISTING `SimulationResult`; irrigation events are the existing engine `IrrigationEvent`;
season metrics are the Day 8 `MetricValue` / `MetricDelta`; economics is the Day 8 `EconomicsResult`. Nothing is duplicated.

Supported strategy methods are exactly those the installed AquaCrop-OSPy 3.1.0 executes through `OspyAdapter` and that represent water actually applied to the field
(see docs/decision/irrigation_capabilities.md): RAINFED (engine method 0), FIXED_SCHEDULE (method 3) and THRESHOLD (method 1, soil-moisture targets).
"OPTIMIZED" is not an engine method: it is the bounded candidate search over these three, and its result is one of them with `provenance.origin = "candidate_search"`.
"""
from __future__ import annotations

from datetime import date
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from ricetwin.api.simulation_models import EngineCrop, ScenarioId, SimulationProvenance
from ricetwin.crop_engine.models import IrrigationEvent, LayerState, SimulationResult
from ricetwin.scenarios.economics import EconomicsInputs, EconomicsResult, IrrigationWaterCost
from ricetwin.scenarios.models import MetricDelta, MetricValue

DECISION_API_VERSION = "1"
StrategyMethod = Literal["rainfed", "fixed_schedule", "threshold"]
StrategyOrigin = Literal["user_defined", "reference", "candidate_search"]
OptimizationStatus = Literal["FEASIBLE_STRATEGY_FOUND", "NO_FEASIBLE_STRATEGY", "BASELINE_YIELD_ZERO"]

ENGINE_DEFAULT_MAX_EVENT_MM = 25.0  # IrrigationManagement.MaxIrr default
ENGINE_DEFAULT_SEASON_CAP_MM = 10_000.0  # IrrigationManagement.MaxIrrSeason default (= effectively no cap)
MAX_EVENT_MM = 100.0  # project limit on one day's irrigation depth
MAX_BUDGET_MM = 2000.0  # project limit on the seasonal water budget
MAX_SCHEDULE_EVENTS = 120
MAX_CANDIDATES = 100  # hard bound of the candidate search (never unbounded); the per-field limits alone would allow 117
STRATEGY_ID_PATTERN = r"^[a-z0-9][a-z0-9_.-]{0,79}$"


class _Frozen(BaseModel):
    model_config = ConfigDict(frozen=True, extra="forbid")


# ------------------------------------------------------------------------------------------------ strategy
class InitialConditions(_Frozen):
    """Initial soil water of BOTH preset layers (a missing layer would start at 0 m3/m3 in the engine) and the standing water on the planting day."""

    soil_water_per_layer: tuple[LayerState, LayerState] = ("SAT", "SAT")
    initial_ponding_mm: float = Field(default=40.0, ge=0.0, le=150.0, allow_inf_nan=False)  # cannot exceed the 150 mm baseline bund


class ThresholdParameters(_Frozen):
    """Engine method 1. One target per AquaCrop growth stage (1 initial, 2 canopy development, 3 mid-season, 4 late season), in % of total available water (TAW)
    of the root zone. The engine irrigates on a day when root-zone depletion exceeds (100 - target) % of TAW, with the depth needed to refill to field
    capacity (adjusted for efficiency) and at most `max_depth_per_event_mm`."""

    soil_moisture_targets_pct: tuple[float, float, float, float] = Field(description="% TAW per growth stage; each in (0, 100]")

    @model_validator(mode="after")
    def _range(self) -> "ThresholdParameters":
        if any(not (0.0 < x <= 100.0) for x in self.soil_moisture_targets_pct):
            raise ValueError("each soil-moisture target must be in (0, 100] % of TAW")
        return self


class StrategyProvenance(_Frozen):
    origin: StrategyOrigin
    family: Literal["rainfed", "threshold_uniform", "schedule_interval", "user", "full_irrigation_reference"]
    generator: dict[str, float | int | str] = Field(default_factory=dict)  # the search parameters that produced this candidate (empty for user strategies)
    note: str = Field(min_length=1)


class IrrigationStrategy(_Frozen):
    strategy_id: str = Field(pattern=STRATEGY_ID_PATTERN)
    name: str = Field(min_length=1, max_length=120)
    method: StrategyMethod
    planting_date: date | None = None  # None = the documented baseline planting date (2021-06-15)
    initial_conditions: InitialConditions = InitialConditions()
    schedule: tuple[IrrigationEvent, ...] = ()  # fixed_schedule only: calendar dates and GROSS depths (mm)
    threshold: ThresholdParameters | None = None  # threshold only
    max_depth_per_event_mm: float = Field(default=ENGINE_DEFAULT_MAX_EVENT_MM, gt=0.0, le=MAX_EVENT_MM, allow_inf_nan=False)
    season_water_budget_mm: float | None = Field(default=None, gt=0.0, le=MAX_BUDGET_MM, allow_inf_nan=False)  # engine-enforced cap (MaxIrrSeason); None = no cap
    application_efficiency_pct: float = Field(default=100.0, ge=1.0, le=100.0, allow_inf_nan=False)
    provenance: StrategyProvenance

    @model_validator(mode="after")
    def _consistent(self) -> "IrrigationStrategy":
        m = self.method
        if m == "rainfed":
            if self.schedule or self.threshold is not None:
                raise ValueError("rainfed: no schedule and no threshold may be given")
            if self.season_water_budget_mm is not None or self.application_efficiency_pct != 100.0 or self.max_depth_per_event_mm != ENGINE_DEFAULT_MAX_EVENT_MM:
                raise ValueError("rainfed: irrigation settings (budget, efficiency, depth per event) do not apply and must be left at their defaults")
        elif m == "fixed_schedule":
            if self.threshold is not None:
                raise ValueError("fixed_schedule: a threshold may not be given")
            if not self.schedule:
                raise ValueError("fixed_schedule: at least one irrigation event is required")
            if len(self.schedule) > MAX_SCHEDULE_EVENTS:
                raise ValueError(f"fixed_schedule: at most {MAX_SCHEDULE_EVENTS} events")
            dates = [e.date for e in self.schedule]
            if dates != sorted(dates) or len(set(dates)) != len(dates):
                raise ValueError("fixed_schedule: event dates must be strictly increasing (no duplicates)")
            for e in self.schedule:
                if e.depth_mm > self.max_depth_per_event_mm:
                    raise ValueError(f"fixed_schedule: {e.date} has {e.depth_mm} mm, above max_depth_per_event_mm={self.max_depth_per_event_mm} (the engine would silently cap it)")
                if self.planting_date is not None and e.date < self.planting_date:
                    raise ValueError(f"fixed_schedule: {e.date} is before planting (the engine applies no irrigation outside the season)")
        elif m == "threshold":
            if self.schedule:
                raise ValueError("threshold: a schedule may not be given")
            if self.threshold is None:
                raise ValueError("threshold: soil-moisture targets are required")
        return self

    @property
    def planned_irrigation_mm(self) -> float | None:
        """Total GROSS depth written in a fixed schedule (before any season cap or end-of-season cut-off). None for the other methods."""
        return float(sum(e.depth_mm for e in self.schedule)) if self.method == "fixed_schedule" else None


# ------------------------------------------------------------------------------------------------ context and search space
class DecisionContext(_Frozen):
    """What every strategy in one comparison shares. Only the irrigation differs between candidates (checked after execution)."""

    weather_scenario: ScenarioId = "normal"  # the Day 8 weather definitions (NORMAL = recorded 2021 weather; DROUGHT / EXCESS WATER = documented stress tests)
    engine_crop: EngineCrop = "PaddyRice"
    planting_date: date | None = None
    initial_conditions: InitialConditions = InitialConditions()


def _unique_sorted(v: tuple) -> tuple:
    """Search ranges are sets: repeats are rejected, order is canonicalised (ascending) so the candidate order never depends on how a range was typed."""
    if len(set(v)) != len(v):
        raise ValueError("values must not repeat")
    return tuple(sorted(v))


class ThresholdSearch(_Frozen):
    enabled: bool = True
    levels_pct: tuple[float, ...] = (10.0, 20.0, 30.0, 40.0, 50.0, 60.0, 70.0, 80.0, 90.0, 100.0)  # the same target in all four growth stages
    max_depths_per_event_mm: tuple[float, ...] = (15.0, 25.0)

    _canon = field_validator("levels_pct", "max_depths_per_event_mm")(classmethod(lambda cls, v: _unique_sorted(v)))

    @model_validator(mode="after")
    def _bounds(self) -> "ThresholdSearch":
        if not 1 <= len(self.levels_pct) <= 20 or any(not (0 < x <= 100) for x in self.levels_pct):
            raise ValueError("levels_pct: 1 to 20 values, each in (0, 100]")
        if not 1 <= len(self.max_depths_per_event_mm) <= 4 or any(not (0 < x <= MAX_EVENT_MM) for x in self.max_depths_per_event_mm):
            raise ValueError(f"max_depths_per_event_mm: 1 to 4 values, each in (0, {MAX_EVENT_MM:g}]")
        return self


class ScheduleSearch(_Frozen):
    """Fixed schedules: one event every `interval` days from `first_day_after_planting` to `last_day_after_planting` (planting day = day 1), each of `depth` mm."""

    enabled: bool = True
    first_day_after_planting: int = Field(default=15, ge=1, le=150)
    last_day_after_planting: int = Field(default=95, ge=1, le=150)
    intervals_days: tuple[int, ...] = (5, 7, 10, 14)
    depths_mm: tuple[float, ...] = (10.0, 15.0, 20.0, 25.0)

    _canon = field_validator("intervals_days", "depths_mm")(classmethod(lambda cls, v: _unique_sorted(v)))

    @model_validator(mode="after")
    def _bounds(self) -> "ScheduleSearch":
        if self.last_day_after_planting < self.first_day_after_planting:
            raise ValueError("last_day_after_planting is before first_day_after_planting")
        if not 1 <= len(self.intervals_days) <= 6 or any(not (1 <= x <= 60) for x in self.intervals_days):
            raise ValueError("intervals_days: 1 to 6 values, each 1..60")
        if not 1 <= len(self.depths_mm) <= 6 or any(not (0 < x <= MAX_EVENT_MM) for x in self.depths_mm):
            raise ValueError(f"depths_mm: 1 to 6 values, each in (0, {MAX_EVENT_MM:g}]")
        return self


class SearchSpace(_Frozen):
    include_rainfed: bool = True
    threshold: ThresholdSearch = ThresholdSearch()
    schedule: ScheduleSearch = ScheduleSearch()


# ------------------------------------------------------------------------------------------------ requests
class StrategyRequest(_Frozen):
    """Execute ONE strategy (used to inspect any candidate in full: the result is deterministic, so its hash equals the candidate's recorded hash)."""

    context: DecisionContext = DecisionContext()
    strategy: IrrigationStrategy
    economics: EconomicsInputs | None = None
    water_cost: IrrigationWaterCost | None = None


class OptimizationRequest(_Frozen):
    context: DecisionContext = DecisionContext()
    yield_retention_target: float = Field(default=0.95, gt=0.0, le=1.0, allow_inf_nan=False)  # alpha
    season_water_budget_mm: float = Field(default=300.0, ge=0.0, le=MAX_BUDGET_MM, allow_inf_nan=False)  # I_budget (gross mm per season)
    search: SearchSpace = SearchSpace()
    user_strategy: IrrigationStrategy | None = None  # evaluated AS DESIGNED (its own cap, if any) next to the generated candidates
    economics: EconomicsInputs | None = None
    water_cost: IrrigationWaterCost | None = None


# ------------------------------------------------------------------------------------------------ results
class AppliedIrrigationEvent(_Frozen):
    """A day on which the ENGINE applied irrigation (from the daily arrays; field average, no spatial detail)."""

    date: date
    day_after_planting: int
    gross_mm: float  # engine IrrDay
    to_field_mm: float  # gross x application efficiency


class EconomicsSummary(_Frozen):
    """The five figures asked for, taken from the shared calculator's cost lines (ILLUSTRATIVE ESTIMATES, USD, for the whole area)."""

    estimated_revenue_usd: float
    irrigation_cost_usd: float
    other_farming_costs_usd: float
    estimated_total_cost_usd: float
    estimated_net_profit_usd: float


class StrategyOutcome(_Frozen):
    """Season figures of one executed strategy, read from its SimulationResult."""

    yield_t_ha: float
    fresh_yield_t_ha: float
    irrigation_gross_mm: float  # the decision variable I_total: sum of the engine's daily IrrDay (gross water applied, what a budget limits)
    irrigation_to_field_mm: float
    planned_irrigation_mm: float | None  # fixed schedules: depth written in the schedule (may exceed what was applied)
    irrigation_event_count: int
    season_cap_mm: float | None
    season_cap_reached: bool
    rain_mm: float
    evapotranspiration_mm: float
    runoff_mm: float
    deep_percolation_mm: float
    mean_ponded_depth_mm: float
    max_ponded_depth_mm: float
    water_productivity_kg_m3: float | None  # yield (kg/ha) / ((rain + gross irrigation) mm x 10 m3/ha/mm); None if no water entered
    season_length_days: int


class CandidateEvaluation(_Frozen):
    candidate_id: str
    index: int
    strategy: IrrigationStrategy
    status: Literal["EVALUATED", "FAILED"]
    error_code: str | None = None
    error_message: str | None = None
    simulation_id: str | None
    input_sha256: str | None
    result_sha256: str | None
    weather_series_sha256: str | None
    cached: bool  # run-specific (excluded from the report hash)
    outcome: StrategyOutcome | None
    yield_ratio_vs_baseline: float | None
    meets_yield_target: bool | None
    within_budget: bool | None
    feasible: bool
    infeasibility_reasons: tuple[str, ...]
    pareto_optimal: bool
    dominated_by: tuple[str, ...]  # up to 5 candidate ids that dominate this one
    economics: EconomicsResult | None
    economics_summary: EconomicsSummary | None


class StrategyRun(_Frozen):
    """A strategy executed in full: everything needed to drive the 3D farm, the timeline and the inspector."""

    role: Literal["baseline", "normal_reference", "selected", "user", "inspected"]
    strategy: IrrigationStrategy
    weather_scenario: ScenarioId
    simulation_id: str
    provenance: SimulationProvenance
    result: SimulationResult
    outcome: StrategyOutcome
    irrigation_events: tuple[AppliedIrrigationEvent, ...]
    metrics: tuple[MetricValue, ...]
    deltas_vs_normal: tuple[MetricDelta, ...]  # vs the Day 8 NORMAL scenario (rainfed, recorded weather) with the same crop, planting and initial conditions
    economics: EconomicsResult
    economics_summary: EconomicsSummary


class ParetoObjective(_Frozen):
    id: Literal["yield_t_ha", "irrigation_gross_mm", "water_productivity_kg_m3"]
    label: str
    direction: Literal["maximize", "minimize"]
    unit: str
    definition: str


class ParetoAnalysis(_Frozen):
    objectives: tuple[ParetoObjective, ...]
    dominance_definition: str
    population: str
    frontier_ids: tuple[str, ...]  # sorted by irrigation, then yield (descending), then candidate index
    excluded_ids: tuple[str, ...]  # failed candidates (no objective values)
    notes: tuple[str, ...]


class ObjectiveStatement(_Frozen):
    formula: str
    decision_variable: str
    yield_measure: str
    baseline_definition: str
    budget_rule: str
    tie_break: str
    scope: str


class SearchSummary(_Frozen):
    candidate_count: int
    evaluated_count: int
    failed_count: int
    feasible_count: int
    max_candidates: int
    families: tuple[str, ...]  # one readable line per family: range and resolution
    budget_applied_as_engine_cap: bool
    notes: tuple[str, ...]


class Performance(_Frozen):
    """Run-specific (excluded from the report hash)."""

    engine_executions: int
    cache_hits: int
    cache_misses: int
    cache_hit_rate: float
    wall_seconds: float


class OptimizationReport(_Frozen):
    api_version: str = DECISION_API_VERSION
    optimization_id: str
    status: OptimizationStatus
    objective: ObjectiveStatement
    request: OptimizationRequest
    economics_inputs: EconomicsInputs
    water_cost: IrrigationWaterCost
    economics_inputs_are_defaults: bool
    engine_name: str
    engine_version: str
    weather_dataset_id: str
    weather_source_raw_sha256: str
    weather_series_sha256: str  # the (possibly transformed) weather every candidate received
    baseline: StrategyRun
    baseline_yield_t_ha: float
    yield_threshold_t_ha: float | None  # alpha x baseline yield; None when the baseline yield is zero
    normal_reference: StrategyRun
    user: StrategyRun | None
    selected: StrategyRun | None
    selected_candidate_id: str | None
    candidates: tuple[CandidateEvaluation, ...]
    pareto: ParetoAnalysis
    search: SearchSummary
    explanation: tuple[str, ...]
    statements: tuple[str, ...]
    limitations: tuple[str, ...]
    performance: Performance
    report_sha256: str


class StrategyEvaluation(_Frozen):
    api_version: str = DECISION_API_VERSION
    evaluation_id: str
    context: DecisionContext
    run: StrategyRun
    normal_reference_result_sha256: str
    economics_inputs: EconomicsInputs
    water_cost: IrrigationWaterCost
    statements: tuple[str, ...]
    limitations: tuple[str, ...]
    evaluation_sha256: str


# ------------------------------------------------------------------------------------------------ capabilities
class MethodCapability(_Frozen):
    id: str
    engine_method_code: int | None
    supported_in_lab: bool
    label: str
    parameters: tuple[str, ...]
    reason: str


class ChallengeDefinition(_Frozen):
    challenge_id: Literal["A", "B", "C"]
    title: str
    goal: str
    request: OptimizationRequest
    label: Literal["EXPERIMENT - NOT AGRICULTURAL ADVICE"] = "EXPERIMENT - NOT AGRICULTURAL ADVICE"


class DecisionCapabilities(_Frozen):
    api_version: str = DECISION_API_VERSION
    engine_name: str
    engine_version: str
    default_planting_date: date  # the documented baseline planting date (used when a context gives none); day 1 after planting
    methods: tuple[MethodCapability, ...]
    units: dict[str, str]
    defaults: OptimizationRequest
    limits: dict[str, float]
    challenges: tuple[ChallengeDefinition, ...]
    statements: tuple[str, ...]
