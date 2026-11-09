"""Day 9 (G8): the pure parts of the decision lab: contracts, strategy -> engine mapping, the bounded candidate grid, feasibility, selection,
Pareto dominance and the shared economics. No engine is executed in this file except where a real result is taken from the session fixtures."""
from __future__ import annotations

import itertools
import math
from datetime import date, timedelta

import pytest
from pydantic import ValidationError

from ricetwin.crop_engine.models import IrrigationEvent, IrrigationSpec
from ricetwin.decision import optimizer as opt
from ricetwin.decision import strategies as st
from ricetwin.decision.models import (
    MAX_CANDIDATES, DecisionContext, InitialConditions, IrrigationStrategy, OptimizationRequest, ScheduleSearch, SearchSpace, StrategyProvenance,
    ThresholdParameters, ThresholdSearch,
)
from ricetwin.scenarios import economics as eco

P = StrategyProvenance(origin="user_defined", family="user", note="test")
PLANT = date(2021, 6, 15)


def sched(*days_depths, **kw) -> IrrigationStrategy:
    return IrrigationStrategy(strategy_id="u", name="u", method="fixed_schedule", provenance=P,
                              schedule=tuple(IrrigationEvent(date=PLANT + timedelta(days=d - 1), depth_mm=x) for d, x in days_depths), **kw)


def thr(level=50.0, **kw) -> IrrigationStrategy:
    return IrrigationStrategy(strategy_id="t", name="t", method="threshold", provenance=P, threshold=ThresholdParameters(soil_moisture_targets_pct=(level,) * 4), **kw)


# ---------------------------------------------------------------------------------------------------------------- contracts
def test_supported_methods_are_exactly_the_engine_backed_ones():
    for m in ("rainfed", "fixed_schedule", "threshold"):
        assert m in IrrigationStrategy.model_fields["method"].annotation.__args__
    for unsupported in ("net", "constant_depth", "fixed_interval", "optimized", "ponding_target"):
        with pytest.raises(ValidationError):
            IrrigationStrategy(strategy_id="x", name="x", method=unsupported, provenance=P)


@pytest.mark.parametrize("extra", [{"interval_days": 3}, {"net_target_pct_taw": 80}, {"wetted_surface_pct": 50}, {"ponding_target_mm": 50}])
def test_unsupported_settings_are_rejected_not_ignored(extra):
    with pytest.raises(ValidationError, match="Extra inputs are not permitted"):
        IrrigationStrategy(strategy_id="x", name="x", method="rainfed", provenance=P, **extra)


def test_rainfed_accepts_no_irrigation_settings():
    IrrigationStrategy(strategy_id="r", name="r", method="rainfed", provenance=P)
    for bad in ({"season_water_budget_mm": 100}, {"application_efficiency_pct": 70}, {"max_depth_per_event_mm": 10},
                {"threshold": {"soil_moisture_targets_pct": (50, 50, 50, 50)}}, {"schedule": [{"date": "2021-07-01", "depth_mm": 10}]}):
        with pytest.raises(ValidationError):
            IrrigationStrategy(strategy_id="r", name="r", method="rainfed", provenance=P, **bad)


def test_schedule_validation():
    assert sched((20, 10), (27, 25)).planned_irrigation_mm == 35.0
    with pytest.raises(ValidationError, match="at least one"):
        IrrigationStrategy(strategy_id="u", name="u", method="fixed_schedule", provenance=P)
    with pytest.raises(ValidationError, match="strictly increasing"):
        sched((27, 10), (20, 10))
    with pytest.raises(ValidationError, match="strictly increasing"):
        sched((20, 10), (20, 15))
    with pytest.raises(ValidationError, match="silently cap"):
        sched((20, 30.0))  # above the default 25 mm per event
    assert sched((20, 30.0), max_depth_per_event_mm=30.0).schedule[0].depth_mm == 30.0
    with pytest.raises(ValidationError):
        sched((20, 0.0))  # IrrigationEvent requires a positive depth
    with pytest.raises(ValidationError, match="before planting"):
        sched((20, 10), planting_date=PLANT + timedelta(days=30))
    with pytest.raises(ValidationError, match="threshold may not"):
        sched((20, 10), threshold={"soil_moisture_targets_pct": (50, 50, 50, 50)})


def test_threshold_validation():
    thr(100.0)
    for bad in (0.0, -5.0, 100.1):
        with pytest.raises(ValidationError):
            thr(bad)
    with pytest.raises(ValidationError, match="targets are required"):
        IrrigationStrategy(strategy_id="t", name="t", method="threshold", provenance=P)
    with pytest.raises(ValidationError):
        ThresholdParameters(soil_moisture_targets_pct=(50, 50, 50))  # exactly four growth stages
    for bad in ({"season_water_budget_mm": 0}, {"season_water_budget_mm": 2001}, {"application_efficiency_pct": 0.5}, {"max_depth_per_event_mm": 101},
                {"season_water_budget_mm": float("nan")}):
        with pytest.raises(ValidationError):
            thr(**bad)


def test_ids_initial_conditions_and_request_bounds():
    with pytest.raises(ValidationError):
        IrrigationStrategy(strategy_id="Bad Id!", name="x", method="rainfed", provenance=P)
    with pytest.raises(ValidationError):
        InitialConditions(initial_ponding_mm=151)
    with pytest.raises(ValidationError):
        InitialConditions(soil_water_per_layer=("SAT",))
    for bad in ({"yield_retention_target": 0}, {"yield_retention_target": 1.01}, {"season_water_budget_mm": -1}, {"season_water_budget_mm": 2001}):
        with pytest.raises(ValidationError):
            OptimizationRequest(**bad)
    OptimizationRequest(yield_retention_target=1.0, season_water_budget_mm=0)


def test_search_ranges_are_canonical_and_bounded():
    t = ThresholdSearch(levels_pct=(30, 10, 20))
    assert t.levels_pct == (10, 20, 30)
    assert ScheduleSearch(intervals_days=(14, 7)).intervals_days == (7, 14)
    for bad in (dict(levels_pct=(10, 10)), dict(levels_pct=()), dict(levels_pct=tuple(range(1, 22))), dict(levels_pct=(0,)), dict(max_depths_per_event_mm=(1, 2, 3, 4, 5))):
        with pytest.raises(ValidationError):
            ThresholdSearch(**bad)
    for bad in (dict(first_day_after_planting=50, last_day_after_planting=40), dict(intervals_days=(0,)), dict(depths_mm=(1, 2, 3, 4, 5, 6, 7))):
        with pytest.raises(ValidationError):
            ScheduleSearch(**bad)


# ---------------------------------------------------------------------------------------------------------------- mapping to the engine
def test_strategy_to_engine_irrigation_settings():
    assert st.to_irrigation_spec(st.rainfed(DecisionContext())) == IrrigationSpec()
    s = st.to_irrigation_spec(thr(40.0, max_depth_per_event_mm=15, season_water_budget_mm=120, application_efficiency_pct=80))
    assert (s.method, s.soil_moisture_targets_pct, s.max_irrigation_mm_per_day, s.max_season_irrigation_mm, s.application_efficiency_pct) == (
        "soil_moisture_threshold", (40.0,) * 4, 15.0, 120.0, 80.0)
    s = st.to_irrigation_spec(sched((20, 10), (27, 12)))
    assert s.method == "schedule" and [e.depth_mm for e in s.schedule] == [10, 12] and s.max_season_irrigation_mm == 10_000.0  # no cap -> engine default
    ref = st.full_irrigation_reference(DecisionContext())
    assert ref.threshold.soil_moisture_targets_pct == (100.0,) * 4 and ref.season_water_budget_mm is None and ref.max_depth_per_event_mm == 25.0


# ---------------------------------------------------------------------------------------------------------------- candidate grid
def test_default_grid_is_complete_ordered_bounded_and_capped():
    ctx = DecisionContext()
    space = SearchSpace()
    c = st.generate_candidates(ctx, space, 300.0, PLANT)
    t, s = space.threshold, space.schedule
    assert len(c) == 1 + len(t.levels_pct) * len(t.max_depths_per_event_mm) + len(s.intervals_days) * len(s.depths_mm) == 37
    assert c[0].method == "rainfed"
    assert [x.method for x in c[1:21]] == ["threshold"] * 20 and [x.method for x in c[21:]] == ["fixed_schedule"] * 16
    assert len({x.strategy_id for x in c}) == len(c)
    assert all(x.season_water_budget_mm == 300.0 for x in c[1:])  # the budget is the engine cap of every irrigated candidate
    assert c == st.generate_candidates(ctx, space, 300.0, PLANT)  # deterministic


def test_schedule_dates_count_planting_as_day_one():
    d = st.schedule_dates(PLANT, 15, 43, 7)
    assert d[0] == PLANT + timedelta(days=14) and d == tuple(PLANT + timedelta(days=x - 1) for x in (15, 22, 29, 36, 43))
    grid = st.generate_candidates(DecisionContext(), SearchSpace(include_rainfed=False, threshold=ThresholdSearch(enabled=False),
                                                                  schedule=ScheduleSearch(intervals_days=(10,), depths_mm=(20,))), 500.0, PLANT)
    assert len(grid) == 1 and grid[0].planned_irrigation_mm == 20.0 * len(range(15, 96, 10))


def test_zero_budget_leaves_only_rainfed_and_empty_or_oversized_searches_are_refused():
    c = st.generate_candidates(DecisionContext(), SearchSpace(), 0.0, PLANT)
    assert [x.method for x in c] == ["rainfed"]
    with pytest.raises(st.SearchSpaceError, match="empty"):
        st.generate_candidates(DecisionContext(), SearchSpace(include_rainfed=False), 0.0, PLANT)
    big = SearchSpace(threshold=ThresholdSearch(levels_pct=tuple(range(5, 101, 5)), max_depths_per_event_mm=(10, 15, 20, 25)),
                      schedule=ScheduleSearch(intervals_days=(3, 5, 7, 10, 14, 21), depths_mm=(5, 10, 15, 20, 25, 30)))
    with pytest.raises(st.SearchSpaceError, match=f"at most {MAX_CANDIDATES}"):
        st.generate_candidates(DecisionContext(), big, 300.0, PLANT)


# ---------------------------------------------------------------------------------------------------------------- feasibility and selection
def outcome(y, i):
    return opt.StrategyOutcome(yield_t_ha=y, fresh_yield_t_ha=y, irrigation_gross_mm=i, irrigation_to_field_mm=i, planned_irrigation_mm=None, irrigation_event_count=1,
                               season_cap_mm=None, season_cap_reached=False, rain_mm=500, evapotranspiration_mm=400, runoff_mm=0, deep_percolation_mm=0,
                               mean_ponded_depth_mm=0, max_ponded_depth_mm=0, water_productivity_kg_m3=y * 100 / (500 + i), season_length_days=100)


def test_feasibility_enforces_both_constraints():
    f = opt.feasibility(outcome(9.5, 100), 10.0, 0.95, 100)
    assert f.feasible and f.meets_yield and f.within_budget and f.ratio == 0.95  # boundary values are feasible (>= and <=)
    f = opt.feasibility(outcome(9.49, 50), 10.0, 0.95, 100)
    assert not f.feasible and f.meets_yield is False and f.within_budget and "below the 95 % target" in f.reasons[0]
    f = opt.feasibility(outcome(10.0, 100.01), 10.0, 0.95, 100)
    assert not f.feasible and f.within_budget is False and "above the 100 mm budget" in f.reasons[0]
    # engine floating-point noise at the cap is not an overrun; a real overrun of 1e-5 mm is
    assert opt.feasibility(outcome(10.0, 100.0 + 1e-9), 10.0, 0.95, 100).within_budget
    assert not opt.feasibility(outcome(10.0, 100.0 + 1e-5), 10.0, 0.95, 100).within_budget


def test_zero_baseline_yield_makes_the_constraint_undefined():
    f = opt.feasibility(outcome(0.0, 0.0), 0.0, 0.95, 100)
    assert not f.feasible and f.ratio is None and f.meets_yield is None and "undefined" in " ".join(f.reasons)


def pt(i, y, irr, feasible=True, idx=None):
    return opt.Point(f"c{i}", i if idx is None else idx, y, irr, y * 100 / (500 + irr), feasible)


def test_selection_minimises_irrigation_with_documented_tie_breaks():
    pts = [pt(0, 9.0, 0, False), pt(1, 9.6, 80), pt(2, 9.7, 60), pt(3, 9.9, 60), pt(4, 9.9, 60, idx=9), pt(5, 9.5, 40, False)]
    assert opt.select(pts).id == "c3"  # least water among FEASIBLE (c5 is cheaper but infeasible), tie -> higher yield -> lower index
    assert opt.select([pt(0, 9.0, 0, False)]) is None  # nothing is manufactured
    assert opt.select([]) is None


def test_selection_brute_force_agrees_on_random_sets():
    import random

    rng = random.Random(7)
    for _ in range(200):
        pts = [pt(i, round(rng.uniform(5, 8), 2), rng.choice([0, 25, 50, 75, 100]), rng.random() < 0.6) for i in range(rng.randint(1, 12))]
        feas = [p for p in pts if p.feasible]
        got = opt.select(pts)
        if not feas:
            assert got is None
            continue
        least = min(p.irrigation_mm for p in feas)
        best = [p for p in feas if p.irrigation_mm == least]
        top = max(p.yield_t_ha for p in best)
        assert got is next(p for p in best if p.yield_t_ha == top)


# ---------------------------------------------------------------------------------------------------------------- Pareto
def test_dominance_definition():
    a, b = pt(0, 9.0, 50), pt(1, 8.0, 60)
    assert opt.dominates(a, b) and not opt.dominates(b, a)
    assert not opt.dominates(a, pt(2, 9.0, 50))  # identical vectors do not dominate each other
    assert not opt.dominates(pt(3, 9.5, 80), pt(4, 9.0, 50))  # a trade-off: neither dominates
    no_water = opt.Point("dry", 5, 1.0, 0.0, None, False)
    assert opt.dominates(pt(6, 1.0, 0.0), no_water)  # undefined productivity ranks lowest


def test_frontier_is_exactly_the_non_dominated_set_and_ties_are_kept():
    pts = [pt(0, 6.0, 0), pt(1, 6.0, 0), pt(2, 7.0, 50), pt(3, 6.5, 50), pt(4, 7.4, 100), pt(5, 7.4, 150), pt(6, 7.2, 120)]
    analysis, dom = opt.pareto(pts, ["failed_one"])
    brute = [p.id for p in pts if not any(opt.dominates(q, p) for q in pts if q is not p)]
    assert set(analysis.frontier_ids) == set(brute) == {"c0", "c1", "c2", "c4"}
    assert analysis.frontier_ids == ("c0", "c1", "c2", "c4")  # ordered by irrigation, then yield (descending), then index
    assert dom["c3"] == ("c2",) and set(dom["c5"]) == {"c4"} and dom["c6"] == ("c4",)
    assert analysis.excluded_ids == ("failed_one",)
    assert any("IDENTICAL objective values" in n and "c0 = c1" in n for n in analysis.notes)
    assert [o.id for o in analysis.objectives] == ["yield_t_ha", "irrigation_gross_mm", "water_productivity_kg_m3"]


def test_three_objective_frontier_equals_two_objective_frontier_when_rain_is_equal():
    """The documented consequence of identical weather: WP = Y / (R + I) adds no non-dominated point."""
    import random

    rng = random.Random(3)
    for _ in range(100):
        pts = [pt(i, round(rng.uniform(3, 8), 1), rng.choice([0, 20, 40, 60, 80])) for i in range(10)]
        f3 = set(opt.pareto(pts, [])[0].frontier_ids)
        f2 = {p.id for p in pts if not any(q.yield_t_ha >= p.yield_t_ha and q.irrigation_mm <= p.irrigation_mm and (q.yield_t_ha, -q.irrigation_mm) != (p.yield_t_ha, -p.irrigation_mm) for q in pts)}
        assert f3 == f2


# ---------------------------------------------------------------------------------------------------------------- real result accounting
def test_outcome_and_events_from_a_real_rainfed_result(scenario_results):
    r = scenario_results["PaddyRice"]["normal"]
    o = opt.outcome_of(r, st.rainfed(DecisionContext()))
    assert o.irrigation_gross_mm == 0.0 and o.irrigation_event_count == 0 and opt.irrigation_events(r) == ()
    assert o.yield_t_ha == r.summary.dry_yield_t_ha and math.isclose(o.rain_mm, r.summary.rain_mm, rel_tol=1e-12)
    assert math.isclose(o.water_productivity_kg_m3, r.summary.dry_yield_t_ha * 1000 / (r.summary.rain_mm * 10), rel_tol=1e-12)
    assert math.isclose(o.mean_ponded_depth_mm, sum(r.daily.water.ponded_water_mm) / len(r.daily.dates), rel_tol=1e-12)


def test_budget_accounting_refuses_inconsistent_or_over_cap_results(scenario_results):
    r = scenario_results["PaddyRice"]["normal"]
    w = r.daily.water
    irr = list(w.irrigation_reported_mm)
    irr[30] = 60.0
    tampered = r.model_copy(update={"daily": r.daily.model_copy(update={"water": w.model_copy(update={"irrigation_reported_mm": tuple(irr)})})})
    with pytest.raises(opt.BudgetAccountingError, match="season total"):
        opt.outcome_of(tampered, thr(50, season_water_budget_mm=100))  # daily sum differs from the engine's season total
    consistent = tampered.model_copy(update={"summary": tampered.summary.model_copy(update={"irrigation_reported_mm": 60.0})})
    with pytest.raises(opt.BudgetAccountingError, match="engine cap is 50"):
        opt.outcome_of(consistent, thr(50, season_water_budget_mm=50))
    with pytest.raises(opt.BudgetAccountingError, match="rainfed"):
        opt.outcome_of(consistent, st.rainfed(DecisionContext()))
    assert opt.outcome_of(consistent, thr(50, season_water_budget_mm=60)).season_cap_reached


# ---------------------------------------------------------------------------------------------------------------- shared economics
def test_economics_water_cost_extends_the_day8_calculator_without_changing_it():
    i = eco.EconomicsInputs()
    assert eco.evaluate(i, 7.0, 8.0) == eco.evaluate(i, 7.0, 8.0, irrigation_mm=0.0)  # Day 8 call: identical
    plain = eco.evaluate(i, 7.0, 8.0, irrigation_mm=123.0)  # no water cost given -> irrigation volume is not priced
    assert plain == eco.evaluate(i, 7.0, 8.0)
    wc = eco.IrrigationWaterCost(cost_per_mm_per_ha_usd=0.5)
    e = eco.evaluate(i.model_copy(update={"area_ha": 2.0, "irrigation_cost_per_ha_usd": 10.0}), 7.0, 8.0, irrigation_mm=100.0, water_cost=wc)
    line = next(x for x in e.cost_lines if x.item == "Irrigation")
    assert line.usd_per_ha == 10.0 + 0.5 * 100.0 and line.usd_total == 2 * 60.0
    assert e.total_cost_usd == sum(x.usd_total for x in e.cost_lines) and e.profit_usd == e.gross_revenue_usd - e.total_cost_usd
    assert e.gross_revenue_usd == 7.0 * 1000 * 2.0 * i.price_per_kg_usd and eco.WATER_COST_FORMULA in e.formulas
    with pytest.raises(ValueError):
        eco.evaluate(i, 7.0, 8.0, irrigation_mm=-1.0, water_cost=wc)
    with pytest.raises(ValidationError):
        eco.IrrigationWaterCost(cost_per_mm_per_ha_usd=-0.1)


def test_same_price_assumptions_give_ordered_profits():
    """With shared assumptions, profit differences between strategies are exactly revenue differences minus water-cost differences."""
    i, wc = eco.EconomicsInputs(), eco.IrrigationWaterCost()
    for (y1, i1), (y2, i2) in itertools.combinations([(7.4, 198.0), (7.28, 100.0), (3.49, 0.0)], 2):
        a, b = eco.evaluate(i, y1, y1, irrigation_mm=i1, water_cost=wc), eco.evaluate(i, y2, y2, irrigation_mm=i2, water_cost=wc)
        expected = (y1 - y2) * 1000 * i.price_per_kg_usd - (i1 - i2) * wc.cost_per_mm_per_ha_usd
        assert math.isclose(a.profit_usd - b.profit_usd, expected, rel_tol=1e-12, abs_tol=1e-9)
