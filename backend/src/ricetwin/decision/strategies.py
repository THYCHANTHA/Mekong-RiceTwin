"""Irrigation strategies -> engine irrigation settings, the reference strategies, and the BOUNDED, DETERMINISTIC candidate grid. Pure: nothing is executed here.

Mapping to AquaCrop-OSPy 3.1.0 `IrrigationManagement` (through the existing `IrrigationSpec` contract of `OspyAdapter`):
  rainfed        -> method 0 ("none"); every irrigation setting at its engine default
  fixed_schedule -> method 3 ("schedule"): Schedule (dates, gross depths), MaxIrr = max_depth_per_event_mm, AppEff, MaxIrrSeason
  threshold      -> method 1 ("soil_moisture_threshold"): SMT (4 stages, % TAW), MaxIrr, AppEff, MaxIrrSeason
"""
from __future__ import annotations

from datetime import date, timedelta

from ricetwin.crop_engine.models import IrrigationEvent, IrrigationSpec
from ricetwin.decision.models import (
    ENGINE_DEFAULT_SEASON_CAP_MM, MAX_CANDIDATES, DecisionContext, IrrigationStrategy, SearchSpace, StrategyProvenance, ThresholdParameters,
)

FULL_IRRIGATION_SMT = (100.0, 100.0, 100.0, 100.0)
FULL_IRRIGATION_MAX_EVENT_MM = 25.0


class SearchSpaceError(ValueError):
    """The requested search cannot be run as configured (too large, or nothing to evaluate)."""


def to_irrigation_spec(s: IrrigationStrategy) -> IrrigationSpec:
    if s.method == "rainfed":
        return IrrigationSpec()
    cap = s.season_water_budget_mm if s.season_water_budget_mm is not None else ENGINE_DEFAULT_SEASON_CAP_MM
    common = {"max_irrigation_mm_per_day": s.max_depth_per_event_mm, "application_efficiency_pct": s.application_efficiency_pct, "max_season_irrigation_mm": cap}
    if s.method == "fixed_schedule":
        return IrrigationSpec(method="schedule", schedule=s.schedule, **common)
    assert s.threshold is not None  # guaranteed by the contract
    return IrrigationSpec(method="soil_moisture_threshold", soil_moisture_targets_pct=s.threshold.soil_moisture_targets_pct, **common)


def with_context(s: IrrigationStrategy, ctx: DecisionContext) -> IrrigationStrategy:
    return s.model_copy(update={"planting_date": ctx.planting_date, "initial_conditions": ctx.initial_conditions})


def same_context(s: IrrigationStrategy, ctx: DecisionContext) -> bool:
    return s.planting_date == ctx.planting_date and s.initial_conditions == ctx.initial_conditions


def rainfed(ctx: DecisionContext, origin: str = "candidate_search") -> IrrigationStrategy:
    return IrrigationStrategy(
        strategy_id="rainfed", name="Rainfed (no irrigation)", method="rainfed", planting_date=ctx.planting_date, initial_conditions=ctx.initial_conditions,
        provenance=StrategyProvenance(origin=origin, family="rainfed", note="No irrigation: rainfall and the initial ponding only (engine method 0)."),
    )


def full_irrigation_reference(ctx: DecisionContext) -> IrrigationStrategy:
    """The BASELINE of the yield constraint: the engine's well-watered reference under the same weather. Soil-moisture targets 100 % TAW in every stage
    (the engine default for method 1), at most 25 mm per event (engine default), NO seasonal cap. Its yield is Y_baseline."""
    return IrrigationStrategy(
        strategy_id="reference_full_irrigation", name="Full-irrigation reference (100 % TAW targets, no seasonal cap)", method="threshold",
        planting_date=ctx.planting_date, initial_conditions=ctx.initial_conditions, threshold=ThresholdParameters(soil_moisture_targets_pct=FULL_IRRIGATION_SMT),
        max_depth_per_event_mm=FULL_IRRIGATION_MAX_EVENT_MM, season_water_budget_mm=None,
        provenance=StrategyProvenance(origin="reference", family="full_irrigation_reference",
                                      note="Baseline for the yield constraint: well-watered reference, water not limited. Not a recommendation."),
    )


def _num(x: float) -> str:
    return f"{x:g}".replace(".", "p")


def schedule_dates(planting: date, first_dap: int, last_dap: int, interval: int) -> tuple[date, ...]:
    """Day numbers count from planting (planting day = day 1), inclusive."""
    return tuple(planting + timedelta(days=d - 1) for d in range(first_dap, last_dap + 1, interval))


def generate_candidates(ctx: DecisionContext, space: SearchSpace, budget_mm: float, planting: date) -> tuple[IrrigationStrategy, ...]:
    """The complete, ordered candidate set. Order (= candidate index, used for tie-breaks): rainfed; threshold by depth then level; schedule by interval then depth.
    Every irrigated candidate gets the seasonal budget as its ENGINE cap (MaxIrrSeason): water availability, enforced by the engine and re-checked afterwards.
    A budget of 0 mm leaves only the rainfed candidate (the engine needs a positive cap; nothing else is executable)."""
    out: list[IrrigationStrategy] = []
    if space.include_rainfed:
        out.append(rainfed(ctx))
    irrigated = budget_mm > 0.0
    t = space.threshold
    if t.enabled and irrigated:
        for depth in t.max_depths_per_event_mm:
            for level in t.levels_pct:
                out.append(IrrigationStrategy(
                    strategy_id=f"threshold_smt{_num(level)}_d{_num(depth)}", name=f"Threshold {level:g} % TAW (all stages), max {depth:g} mm per event",
                    method="threshold", planting_date=ctx.planting_date, initial_conditions=ctx.initial_conditions,
                    threshold=ThresholdParameters(soil_moisture_targets_pct=(level,) * 4), max_depth_per_event_mm=depth, season_water_budget_mm=budget_mm,
                    provenance=StrategyProvenance(origin="candidate_search", family="threshold_uniform",
                                                  generator={"level_pct": level, "max_depth_per_event_mm": depth, "season_cap_mm": budget_mm},
                                                  note="Generated by the bounded candidate search (uniform soil-moisture target)."),
                ))
    sc = space.schedule
    if sc.enabled and irrigated:
        for interval in sc.intervals_days:
            dates = schedule_dates(planting, sc.first_day_after_planting, sc.last_day_after_planting, interval)
            for depth in sc.depths_mm:
                out.append(IrrigationStrategy(
                    strategy_id=f"schedule_every{interval}d_{_num(depth)}mm",
                    name=f"Fixed schedule: {depth:g} mm every {interval} days, days {sc.first_day_after_planting}-{sc.last_day_after_planting} after planting",
                    method="fixed_schedule", planting_date=ctx.planting_date, initial_conditions=ctx.initial_conditions,
                    schedule=tuple(IrrigationEvent(date=d, depth_mm=depth) for d in dates), max_depth_per_event_mm=max(depth, 25.0), season_water_budget_mm=budget_mm,
                    provenance=StrategyProvenance(origin="candidate_search", family="schedule_interval",
                                                  generator={"interval_days": interval, "depth_mm": depth, "first_day_after_planting": sc.first_day_after_planting,
                                                             "last_day_after_planting": sc.last_day_after_planting, "season_cap_mm": budget_mm},
                                                  note="Generated by the bounded candidate search (fixed interval schedule)."),
                ))
    if not out:
        raise SearchSpaceError("the search space is empty: enable at least one family (with a budget of 0 mm only the rainfed candidate is executable)")
    if len(out) > MAX_CANDIDATES:
        raise SearchSpaceError(f"the search space has {len(out)} candidates; at most {MAX_CANDIDATES} are evaluated (reduce the ranges or the resolution)")
    ids = [s.strategy_id for s in out]
    if len(set(ids)) != len(ids):  # pragma: no cover - ids encode every generator parameter
        raise SearchSpaceError("candidate ids are not unique")
    return tuple(out)


def family_lines(space: SearchSpace, budget_mm: float) -> tuple[str, ...]:
    t, sc = space.threshold, space.schedule
    lines = []
    if space.include_rainfed:
        lines.append("rainfed: 1 candidate (no irrigation)")
    if budget_mm <= 0.0:
        lines.append("budget 0 mm: irrigated families skipped (the engine needs a positive seasonal cap; only rainfed is executable)")
        return tuple(lines)
    if t.enabled:
        lines.append(f"threshold_uniform: soil-moisture target {', '.join(f'{x:g}' for x in t.levels_pct)} % TAW (same in all 4 growth stages) x max depth per event "
                     f"{', '.join(f'{x:g}' for x in t.max_depths_per_event_mm)} mm = {len(t.levels_pct) * len(t.max_depths_per_event_mm)} candidates; seasonal cap = budget")
    if sc.enabled:
        lines.append(f"schedule_interval: one event every {', '.join(str(x) for x in sc.intervals_days)} days from day {sc.first_day_after_planting} to day "
                     f"{sc.last_day_after_planting} after planting x depth {', '.join(f'{x:g}' for x in sc.depths_mm)} mm = "
                     f"{len(sc.intervals_days) * len(sc.depths_mm)} candidates; seasonal cap = budget")
    return tuple(lines)
