"""What the lab can and cannot do with the INSTALLED engine (inspected source: docs/decision/irrigation_capabilities.md), and the three challenge configurations.
Challenges are CONFIGURATIONS (inputs), never results: every number a visitor sees comes from running them."""
from __future__ import annotations

from ricetwin.crop_engine.scenarios import BASELINE_PLANTING
from ricetwin.decision.models import (
    MAX_BUDGET_MM, MAX_CANDIDATES, MAX_EVENT_MM, MAX_SCHEDULE_EVENTS, ChallengeDefinition, DecisionCapabilities, DecisionContext, MethodCapability,
    OptimizationRequest, ScheduleSearch, SearchSpace, ThresholdSearch,
)
from ricetwin.decision.service import EXPERIMENT_STATEMENT, SCOPE_STATEMENT

METHODS = (
    MethodCapability(id="rainfed", engine_method_code=0, supported_in_lab=True, label="Rainfed", parameters=(),
                     reason="Engine method 0: no irrigation."),
    MethodCapability(id="fixed_schedule", engine_method_code=3, supported_in_lab=True, label="Fixed schedule",
                     parameters=("schedule[date, gross depth mm]", "max_depth_per_event_mm (MaxIrr)", "season_water_budget_mm (MaxIrrSeason)", "application_efficiency_pct (AppEff)"),
                     reason="Engine method 3: a per-day depth series. Depths above MaxIrr would be capped silently, so the contract rejects them; dates outside the growing season are not applied by the engine."),
    MethodCapability(id="threshold", engine_method_code=1, supported_in_lab=True, label="Soil-moisture threshold",
                     parameters=("soil_moisture_targets_pct[4 growth stages, % TAW] (SMT)", "max_depth_per_event_mm (MaxIrr)", "season_water_budget_mm (MaxIrrSeason)", "application_efficiency_pct (AppEff)"),
                     reason="Engine method 1: irrigates when root-zone depletion exceeds (100 - SMT) % of TAW, refilling to field capacity (efficiency-adjusted), at most MaxIrr per day."),
    MethodCapability(id="optimized", engine_method_code=None, supported_in_lab=True, label="Optimized (candidate search)",
                     parameters=("yield_retention_target", "season_water_budget_mm", "search space"),
                     reason="Not an engine method: a bounded, deterministic search over rainfed, fixed-schedule and threshold candidates, each executed by the engine."),
    MethodCapability(id="fixed_interval", engine_method_code=2, supported_in_lab=False, label="Fixed interval", parameters=("IrrInterval",),
                     reason="Exists in the engine but is not exposed by OspyAdapter (Day 4 contract); the same behaviour is covered by fixed schedules generated on an interval."),
    MethodCapability(id="net", engine_method_code=4, supported_in_lab=False, label="Net irrigation", parameters=("NetIrrSMT",),
                     reason="Adds water directly to the soil after transpiration, bypassing application and the field surface: a water-requirement device, not an applied irrigation strategy."),
    MethodCapability(id="constant_depth", engine_method_code=5, supported_in_lab=False, label="Constant daily depth", parameters=("depth",),
                     reason="Irrigates the same depth every season day; meant for external (step-by-step) control. Not offered as a farm strategy here."),
    MethodCapability(id="ponding_target", engine_method_code=None, supported_in_lab=False, label="Keep a ponding depth",
                     reason="No AquaCrop-OSPy method irrigates to a target standing-water depth; threshold irrigation reacts to root-zone depletion only.", parameters=()),
    MethodCapability(id="wetted_surface", engine_method_code=None, supported_in_lab=False, label="Wetted surface fraction (WetSurf)", parameters=("WetSurf",),
                     reason="Engine parameter (affects soil evaporation only); not exposed by OspyAdapter, so it stays at the engine default of 100 %."),
)

UNITS = {
    "depth": "mm (gross, as applied; 1 mm on 1 ha = 10 m3)", "soil_moisture_targets": "% of total available water (TAW) in the root zone",
    "application_efficiency": "% of the gross depth that enters the field", "yield": "t/ha dry grain", "water_productivity": "kg/m3",
    "dates": "ISO 8601 calendar dates; day after planting counts the planting day as day 1", "money": "USD (illustrative estimates)",
}

DROUGHT = DecisionContext(weather_scenario="drought")
CHALLENGES = (
    ChallengeDefinition(
        challenge_id="A", title="Challenge A - save water, keep 95 % of the yield",
        goal="Under the DROUGHT stress test, find the strategy that uses the least simulated irrigation while keeping at least 95 % of the full-irrigation reference yield.",
        request=OptimizationRequest(context=DROUGHT, yield_retention_target=0.95, season_water_budget_mm=500.0),
    ),
    ChallengeDefinition(
        challenge_id="B", title="Challenge B - a limited seasonal budget",
        goal="Only 100 mm of irrigation water is available for the whole DROUGHT season. Is there a strategy that keeps 95 % of the reference yield? If not, what is the best within the budget?",
        request=OptimizationRequest(context=DROUGHT, yield_retention_target=0.95, season_water_budget_mm=100.0),
    ),
    ChallengeDefinition(
        challenge_id="C", title="Challenge C - yield, water and estimated profit",
        goal="Compare simulated yield, irrigation and illustrative profit across the Pareto frontier with a relaxed 85 % target and a 300 mm budget.",
        request=OptimizationRequest(context=DROUGHT, yield_retention_target=0.85, season_water_budget_mm=300.0),
    ),
)


def capabilities(engine_name: str, engine_version: str) -> DecisionCapabilities:
    return DecisionCapabilities(
        engine_name=engine_name, engine_version=engine_version, default_planting_date=BASELINE_PLANTING, methods=METHODS, units=UNITS, defaults=OptimizationRequest(),
        limits={"max_candidates": float(MAX_CANDIDATES), "max_budget_mm": MAX_BUDGET_MM, "max_event_mm": MAX_EVENT_MM, "max_schedule_events": float(MAX_SCHEDULE_EVENTS),
                "threshold_levels_max": 20.0, "schedule_intervals_max": 6.0, "schedule_depths_max": 6.0},
        challenges=CHALLENGES, statements=(EXPERIMENT_STATEMENT, SCOPE_STATEMENT),
    )


__all__ = ["capabilities", "CHALLENGES", "METHODS", "ScheduleSearch", "SearchSpace", "ThresholdSearch"]
