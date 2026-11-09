"""The constrained selection and the Pareto analysis. PURE functions over already-executed candidates: no engine call, no tuning, no invented numbers.

    minimize   I_total                                  (gross seasonal irrigation, mm; sum of the engine's daily IrrDay)
    subject to Y_candidate >= alpha * Y_baseline        (dry grain yield, t/ha; Y_baseline = full-irrigation reference under the same weather)
               I_total     <= I_budget                  (gross mm per season)

Selection is an exhaustive scan of a FINITE, BOUNDED candidate set: the result is the best candidate IN THAT SET, not a global optimum, and not a guarantee
about any real farm.

Comparison resolution: irrigation totals are compared after rounding to DECISION_RESOLUTION_MM (1e-6 mm). When the engine's seasonal cap stops irrigation, the
daily amounts sum to the cap only up to floating-point arithmetic (e.g. 99.99999999999 vs 100.0 mm); without this rounding such noise would decide the selection,
tie-breaks and even budget feasibility. 1e-6 mm is far below any physically meaningful depth. Yields and the yield constraint are compared exactly.
"""
from __future__ import annotations

import math
from dataclasses import dataclass

from ricetwin.crop_engine.models import SimulationResult
from ricetwin.decision.models import AppliedIrrigationEvent, IrrigationStrategy, ParetoAnalysis, ParetoObjective, StrategyOutcome

MM_TO_M3_PER_HA = 10.0
BUDGET_ACCOUNTING_TOLERANCE_MM = 1e-6  # engine arithmetic only (sum of daily values vs the cap); not a tolerance in favour of a candidate
MAX_DOMINATORS_LISTED = 5
DECISION_RESOLUTION_DECIMALS = 6
DECISION_RESOLUTION_MM = 10.0 ** -DECISION_RESOLUTION_DECIMALS


def decision_mm(x: float) -> float:
    """Irrigation as compared by the constraints, the selection and the Pareto analysis (see the module docstring)."""
    return round(x, DECISION_RESOLUTION_DECIMALS)


class BudgetAccountingError(ValueError):
    """The engine's daily irrigation does not add up (or a cap was exceeded): the result is refused."""


def irrigation_events(r: SimulationResult) -> tuple[AppliedIrrigationEvent, ...]:
    w, c = r.daily.water, r.daily.crop
    return tuple(
        AppliedIrrigationEvent(date=r.daily.dates[i], day_after_planting=c.days_after_planting[i], gross_mm=w.irrigation_reported_mm[i], to_field_mm=w.irrigation_to_field_mm[i])
        for i in range(len(r.daily.dates)) if w.irrigation_reported_mm[i] > 0.0
    )


def outcome_of(r: SimulationResult, s: IrrigationStrategy) -> StrategyOutcome:
    """Season figures from the result's DAILY arrays, with an independent budget accounting check against the engine's own season total and the cap."""
    w, wx = r.daily.water, r.daily.weather
    gross = math.fsum(w.irrigation_reported_mm)
    if any(x < 0.0 for x in w.irrigation_reported_mm):
        raise BudgetAccountingError("negative daily irrigation in the engine output")
    if abs(gross - r.summary.irrigation_reported_mm) > BUDGET_ACCOUNTING_TOLERANCE_MM:
        raise BudgetAccountingError(f"daily irrigation sums to {gross} mm but the season total says {r.summary.irrigation_reported_mm} mm")
    cap = s.season_water_budget_mm
    if cap is not None and gross > cap + BUDGET_ACCOUNTING_TOLERANCE_MM:
        raise BudgetAccountingError(f"{s.strategy_id}: {gross} mm applied although the engine cap is {cap} mm")
    if s.method == "rainfed" and gross != 0.0:
        raise BudgetAccountingError("a rainfed strategy received irrigation")
    rain = math.fsum(wx.rain_mm)
    y = r.summary.dry_yield_t_ha
    ponded = w.ponded_water_mm
    water_in = rain + gross
    return StrategyOutcome(
        yield_t_ha=y, fresh_yield_t_ha=r.summary.fresh_yield_t_ha, irrigation_gross_mm=gross, irrigation_to_field_mm=math.fsum(w.irrigation_to_field_mm),
        planned_irrigation_mm=s.planned_irrigation_mm, irrigation_event_count=sum(1 for x in w.irrigation_reported_mm if x > 0.0), season_cap_mm=cap,
        season_cap_reached=cap is not None and gross >= cap - BUDGET_ACCOUNTING_TOLERANCE_MM, rain_mm=rain,
        evapotranspiration_mm=r.summary.evapotranspiration_mm, runoff_mm=r.summary.runoff_mm, deep_percolation_mm=r.summary.deep_percolation_mm,
        mean_ponded_depth_mm=math.fsum(ponded) / len(ponded), max_ponded_depth_mm=max(ponded),
        water_productivity_kg_m3=(y * 1000.0) / (water_in * MM_TO_M3_PER_HA) if water_in > 0.0 else None, season_length_days=r.summary.season_length_days,
    )


@dataclass(frozen=True)
class Feasibility:
    ratio: float | None
    meets_yield: bool | None
    within_budget: bool
    feasible: bool
    reasons: tuple[str, ...]


def feasibility(o: StrategyOutcome, baseline_yield: float, alpha: float, budget_mm: float) -> Feasibility:
    within = decision_mm(o.irrigation_gross_mm) <= budget_mm
    reasons = []
    if not within:
        reasons.append(f"uses {o.irrigation_gross_mm:.1f} mm, above the {budget_mm:g} mm budget")
    if baseline_yield <= 0.0:
        reasons.append("the baseline yield is zero: the yield-retention constraint is undefined")
        return Feasibility(None, None, within, False, tuple(reasons))
    ratio = o.yield_t_ha / baseline_yield
    meets = o.yield_t_ha >= alpha * baseline_yield
    if not meets:
        reasons.append(f"yield {o.yield_t_ha:.3f} t/ha is {ratio * 100:.1f} % of the baseline, below the {alpha * 100:g} % target")
    return Feasibility(ratio, meets, within, within and meets, tuple(reasons))


@dataclass(frozen=True)
class Point:
    """One evaluated candidate as seen by the selection and the Pareto analysis."""

    id: str
    index: int
    yield_t_ha: float
    irrigation_mm: float
    wp: float | None
    feasible: bool


def select(points: list[Point]) -> Point | None:
    """Least irrigation among the feasible; ties -> higher yield -> lower candidate index (generation order). None when nothing is feasible."""
    feasible = [p for p in points if p.feasible]
    if not feasible:
        return None
    return min(feasible, key=lambda p: (p.irrigation_mm, -p.yield_t_ha, p.index))


def _vector(p: Point) -> tuple[float, float, float]:
    """Objective vector in 'larger is better' form. A missing water productivity (no water entered) ranks lowest."""
    return (p.yield_t_ha, -p.irrigation_mm, p.wp if p.wp is not None else -math.inf)


def dominates(a: Point, b: Point) -> bool:
    """a dominates b iff a is at least as good in EVERY objective and strictly better in at least one."""
    va, vb = _vector(a), _vector(b)
    return all(x >= y for x, y in zip(va, vb)) and any(x > y for x, y in zip(va, vb))


OBJECTIVES = (
    ParetoObjective(id="yield_t_ha", label="Simulated dry grain yield", direction="maximize", unit="t/ha", definition="Dry grain yield on the harvest day (engine)."),
    ParetoObjective(id="irrigation_gross_mm", label="Seasonal irrigation (gross)", direction="minimize", unit="mm",
                    definition="Sum of the engine's daily gross irrigation (IrrDay). 1 mm over 1 ha = 10 m3."),
    ParetoObjective(id="water_productivity_kg_m3", label="Estimated water productivity", direction="maximize", unit="kg/m3",
                    definition="Dry yield (kg/ha) / ((season rainfall + gross irrigation) mm x 10 m3/ha per mm). Undefined (ranked lowest) if no water entered."),
)
DOMINANCE_DEFINITION = (
    "Candidate A dominates candidate B if A's yield >= B's, A's irrigation <= B's and A's water productivity >= B's, with at least one of the three strictly better. "
    "The frontier is the set of candidates no other candidate dominates. Irrigation is compared at 1e-6 mm resolution, yield and water productivity exactly; "
    "identical objective vectors do not dominate each other (both stay on the frontier)."
)


def pareto(points: list[Point], excluded: list[str]) -> tuple[ParetoAnalysis, dict[str, tuple[str, ...]]]:
    """Exhaustive pairwise dominance over ALL evaluated candidates (feasible or not: the trade-offs are shown, not hidden). Returns the analysis and, per candidate,
    up to MAX_DOMINATORS_LISTED dominating candidate ids (in candidate order)."""
    dominated_by: dict[str, tuple[str, ...]] = {}
    for b in points:
        dominated_by[b.id] = tuple(a.id for a in points if a is not b and dominates(a, b))[:MAX_DOMINATORS_LISTED]
    frontier = sorted((p for p in points if not dominated_by[p.id]), key=lambda p: (p.irrigation_mm, -p.yield_t_ha, p.index))
    # Within one search every candidate receives the same weather (the service refuses a search where they differ), so rainfall is identical.
    notes = (
        "Population: every successfully evaluated candidate of this search (feasible and infeasible); the reference runs are not part of it.",
        "All candidates receive the same weather, so season rainfall is identical; water productivity then increases with yield and decreases with irrigation. "
        "As a consequence a candidate dominated in (yield, irrigation) is also dominated in all three objectives, and the 3-objective frontier equals the "
        "2-objective (yield, irrigation) frontier. Water productivity is still reported per candidate, because it is not the same ranking as yield.",
        "A frontier point is a trade-off, not a recommendation: moving along the frontier buys simulated yield with irrigation.",
    )
    groups: dict[tuple, list[str]] = {}
    for p in frontier:
        groups.setdefault(_vector(p), []).append(p.id)
    ties = [g for g in groups.values() if len(g) > 1]
    if ties:
        notes += (f"{sum(len(g) for g in ties)} frontier candidates fall into {len(ties)} group(s) with IDENTICAL objective values (for example thresholds that never "
                  f"trigger irrigation behave exactly like rainfed): " + "; ".join(" = ".join(g) for g in ties) + ".",)
    analysis = ParetoAnalysis(
        objectives=OBJECTIVES, dominance_definition=DOMINANCE_DEFINITION, population="all evaluated candidates", frontier_ids=tuple(p.id for p in frontier),
        excluded_ids=tuple(excluded), notes=notes,
    )
    return analysis, dominated_by
