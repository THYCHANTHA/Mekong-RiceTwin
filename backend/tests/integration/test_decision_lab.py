"""Day 9 (G8): the decision lab against the REAL engine (OspyAdapter on the frozen weather). Expected values come from independent adapter runs and independent
arithmetic in this file, never from agricultural constants typed here. Wrapped engines are used only to count executions or to provoke specific failures."""
from __future__ import annotations

import csv
import io
import json
import math
import warnings

import pytest

warnings.filterwarnings("ignore", message=".*httpx.*")
from fastapi.testclient import TestClient  # noqa: E402

from ricetwin.api.app import create_app  # noqa: E402
from ricetwin.api.simulation_service import ApiError, SimulationService  # noqa: E402
from ricetwin.crop_engine.models import InitialWaterSpec, IrrigationEvent  # noqa: E402
from ricetwin.crop_engine.scenarios import baseline_request, make_scenario  # noqa: E402
from ricetwin.decision import optimizer as opt  # noqa: E402
from ricetwin.decision import strategies as st  # noqa: E402
from ricetwin.decision.capabilities import CHALLENGES  # noqa: E402
from ricetwin.decision.exports import CANDIDATE_COLUMNS, EXPORTS, candidates_csv, comparison_report_md, optimization_json, pareto_csv, strategy_json  # noqa: E402
from ricetwin.decision.models import (  # noqa: E402
    DecisionContext, IrrigationStrategy, OptimizationReport, OptimizationRequest, ScheduleSearch, SearchSpace, StrategyProvenance, StrategyRequest,
    ThresholdParameters, ThresholdSearch,
)
from ricetwin.decision.service import DecisionService, run_cache_key  # noqa: E402
from ricetwin.scenarios import economics as eco  # noqa: E402

LOCAL = ("127.0.0.1", 50000)
LOCAL_URL = "http://127.0.0.1:8000"  # Day 18: engine requests must name this computer in the Host header (ricetwin.api.access)
REMOTE = ("203.0.113.9", 50000)
DROUGHT = DecisionContext(weather_scenario="drought")
SMALL = SearchSpace(threshold=ThresholdSearch(levels_pct=(20.0, 40.0, 60.0, 100.0), max_depths_per_event_mm=(25.0,)),
                    schedule=ScheduleSearch(intervals_days=(7, 14), depths_mm=(15.0, 25.0)))
USER = StrategyProvenance(origin="user_defined", family="user", note="test visitor strategy")


class CountingEngine:
    def __init__(self, adapter, calls, mutate=None):
        self._a, self._calls, self._mutate = adapter, calls, mutate

    def metadata(self):
        return self._a.metadata()

    def validate(self, request, weather):
        self._a.validate(request, weather)

    def run(self, request, weather):
        self._calls.append(request.input_sha256)
        r = self._a.run(request, weather)
        return self._mutate(r) if self._mutate else r


def service(adapter, mutate=None):
    calls: list = []
    sim = SimulationService(engine_factory=lambda: CountingEngine(adapter, calls, mutate))
    return DecisionService(sim), calls


@pytest.fixture(scope="module")
def counted(adapter):
    return service(adapter)


@pytest.fixture(scope="module")
def lab(counted):
    return counted[0]


@pytest.fixture(scope="module")
def drought_report(lab) -> OptimizationReport:
    return lab.optimize(OptimizationRequest(context=DROUGHT, yield_retention_target=0.95, season_water_budget_mm=300.0, search=SMALL))


def independent(adapter, weather_full, scenario: str, strategy: IrrigationStrategy):
    """The same engine input built WITHOUT the decision service: Day 4 baseline_request + make_scenario + the strategy's irrigation."""
    req, w = baseline_request(weather_full, "PaddyRice", irrigation=st.to_irrigation_spec(strategy))
    req = req.model_copy(update={"initial_water": InitialWaterSpec(per_layer=strategy.initial_conditions.soil_water_per_layer)})
    return adapter.run(*make_scenario(scenario, req, w))


def cand(report, cid):
    return next(c for c in report.candidates if c.candidate_id == cid)


# ---------------------------------------------------------------------------------------------------------------- real strategies execute
def test_every_supported_method_executes_on_the_real_engine_and_matches_an_independent_run(drought_report, adapter, weather_full):
    methods = {c.strategy.method for c in drought_report.candidates if c.status == "EVALUATED"}
    assert methods == {"rainfed", "threshold", "fixed_schedule"}
    for cid in ("rainfed", "threshold_smt40_d25", "schedule_every7d_15mm"):
        c = cand(drought_report, cid)
        direct = independent(adapter, weather_full, "drought", c.strategy)
        assert c.result_sha256 == direct.result_sha256 and c.input_sha256 == direct.input_sha256, cid
        assert c.outcome.yield_t_ha == direct.summary.dry_yield_t_ha
        assert math.isclose(c.outcome.irrigation_gross_mm, sum(direct.daily.water.irrigation_reported_mm), rel_tol=1e-12, abs_tol=1e-12)
    assert drought_report.baseline.result.result_sha256 == independent(adapter, weather_full, "drought", drought_report.baseline.strategy).result_sha256


def test_irrigation_changes_the_engine_outcome(drought_report):
    """Under the drought stress test the engine responds to irrigation: rainfed and irrigated candidates differ in yield, water and ponding."""
    rain, ref = cand(drought_report, "rainfed").outcome, drought_report.baseline.outcome
    assert rain.irrigation_gross_mm == 0.0 and ref.irrigation_gross_mm > 0.0
    assert ref.yield_t_ha > rain.yield_t_ha and ref.mean_ponded_depth_mm != rain.mean_ponded_depth_mm
    assert drought_report.baseline.irrigation_events and all(e.gross_mm <= 25.0 + 1e-9 for e in drought_report.baseline.irrigation_events)


def test_normal_reference_is_the_day8_normal_scenario(drought_report, scenario_results):
    assert drought_report.normal_reference.result.result_sha256 == scenario_results["PaddyRice"]["normal"].result_sha256
    assert drought_report.normal_reference.weather_scenario == "normal" and drought_report.normal_reference.outcome.irrigation_gross_mm == 0.0
    # deltas vs NORMAL are computed against that result (Day 8 metric functions)
    y = next(d for d in drought_report.selected.deltas_vs_normal if d.id == "dry_yield_t_ha")
    assert math.isclose(y.absolute, drought_report.selected.outcome.yield_t_ha - scenario_results["PaddyRice"]["normal"].summary.dry_yield_t_ha, abs_tol=1e-12)


# ---------------------------------------------------------------------------------------------------------------- constraints and selection
def test_budget_is_enforced_by_the_engine_cap_and_verified(drought_report):
    budget = drought_report.request.season_water_budget_mm
    for c in drought_report.candidates:
        if c.strategy.provenance.origin == "candidate_search" and c.strategy.method != "rainfed":
            assert c.strategy.season_water_budget_mm == budget
            assert c.outcome.irrigation_gross_mm <= budget + 1e-6 and c.within_budget
    assert drought_report.search.budget_applied_as_engine_cap


def test_a_tight_budget_is_binding_and_honest(lab):
    r = lab.optimize(OptimizationRequest(context=DROUGHT, yield_retention_target=0.5, season_water_budget_mm=50.0, search=SMALL))
    capped = [c for c in r.candidates if c.outcome and c.outcome.season_cap_reached]
    assert capped, "with 50 mm the engine cap must stop some candidates"
    for c in capped:
        assert math.isclose(c.outcome.irrigation_gross_mm, 50.0, abs_tol=1e-6)
    sched = [c for c in r.candidates if c.strategy.method == "fixed_schedule"]
    assert all(c.outcome.planned_irrigation_mm > c.outcome.irrigation_gross_mm for c in sched)  # planned more than the cap allowed: reported, not hidden


def test_selection_is_the_least_irrigation_feasible_candidate(drought_report):
    r = drought_report
    assert r.status == "FEASIBLE_STRATEGY_FOUND"
    alpha, yb, budget = r.request.yield_retention_target, r.baseline_yield_t_ha, r.request.season_water_budget_mm
    assert r.yield_threshold_t_ha == alpha * yb
    feas = [c for c in r.candidates if c.status == "EVALUATED" and c.outcome.yield_t_ha >= alpha * yb and opt.decision_mm(c.outcome.irrigation_gross_mm) <= budget]
    assert {c.candidate_id for c in feas} == {c.candidate_id for c in r.candidates if c.feasible}
    least = min(opt.decision_mm(c.outcome.irrigation_gross_mm) for c in feas)
    assert opt.decision_mm(r.selected.outcome.irrigation_gross_mm) == least
    assert r.selected.strategy.strategy_id == r.selected_candidate_id and cand(r, r.selected_candidate_id).feasible
    for c in r.candidates:  # every infeasible candidate says why
        assert c.feasible or c.infeasibility_reasons
    assert any("not a global optimum" in x for x in r.explanation) and "not a global optimum" in r.objective.scope


def test_selected_is_always_on_the_pareto_frontier(drought_report):
    assert drought_report.selected_candidate_id in drought_report.pareto.frontier_ids
    assert cand(drought_report, drought_report.selected_candidate_id).pareto_optimal


def test_pareto_flags_equal_brute_force_dominance(drought_report):
    pts = [opt.Point(c.candidate_id, c.index, c.outcome.yield_t_ha, opt.decision_mm(c.outcome.irrigation_gross_mm), c.outcome.water_productivity_kg_m3, c.feasible)
           for c in drought_report.candidates if c.status == "EVALUATED"]
    brute = {p.id for p in pts if not any(q is not p and opt.dominates(q, p) for q in pts)}
    assert set(drought_report.pareto.frontier_ids) == brute
    for c in drought_report.candidates:
        assert c.pareto_optimal == (c.candidate_id in brute)
        for d in c.dominated_by:
            dom = cand(drought_report, d).outcome
            assert dom.yield_t_ha >= c.outcome.yield_t_ha and opt.decision_mm(dom.irrigation_gross_mm) <= opt.decision_mm(c.outcome.irrigation_gross_mm)
    assert len(drought_report.pareto.frontier_ids) < drought_report.search.evaluated_count  # trade-offs exist and some candidates are dominated


def test_infeasible_target_is_reported_honestly(lab):
    r = lab.optimize(OptimizationRequest(context=DROUGHT, yield_retention_target=1.0, season_water_budget_mm=20.0, search=SMALL))
    assert r.status == "NO_FEASIBLE_STRATEGY" and r.selected is None and r.selected_candidate_id is None
    assert not any(c.feasible for c in r.candidates) and len(r.candidates) == r.search.candidate_count  # the complete evaluation set is still returned
    assert any(x.startswith("NO_FEASIBLE_STRATEGY") for x in r.explanation) and any("Nothing was relaxed" in x for x in r.explanation)


def test_zero_budget_runs_rainfed_only(lab):
    r = lab.optimize(OptimizationRequest(context=DROUGHT, yield_retention_target=0.3, season_water_budget_mm=0.0, search=SMALL))
    assert [c.strategy.method for c in r.candidates] == ["rainfed"] and r.status == "FEASIBLE_STRATEGY_FOUND" and r.selected.outcome.irrigation_gross_mm == 0.0


def test_zero_baseline_yield_is_handled(adapter):
    def zero(r):  # a self-consistent result with zero yield (hash recomputed), as a failing crop would produce
        c = r.daily.crop.model_copy(update={"dry_yield_t_ha": (0.0,) * len(r.daily.dates), "fresh_yield_t_ha": (0.0,) * len(r.daily.dates)})
        z = r.model_copy(update={"daily": r.daily.model_copy(update={"crop": c}), "summary": r.summary.model_copy(update={"dry_yield_t_ha": 0.0, "fresh_yield_t_ha": 0.0})})
        return z.model_copy(update={"result_sha256": z.compute_hash()})

    lab, _ = service(adapter, zero)
    r = lab.optimize(OptimizationRequest(context=DROUGHT, search=SearchSpace(threshold=ThresholdSearch(levels_pct=(50.0,), max_depths_per_event_mm=(25.0,)),
                                                                            schedule=ScheduleSearch(enabled=False))))
    assert r.status == "BASELINE_YIELD_ZERO" and r.selected is None and r.yield_threshold_t_ha is None
    assert all(c.yield_ratio_vs_baseline is None and not c.feasible for c in r.candidates)
    assert any("undefined" in x for x in r.explanation)


# ---------------------------------------------------------------------------------------------------------------- determinism and cache
def test_search_is_deterministic_and_the_cache_is_correct(adapter, drought_report):
    req = drought_report.request
    fresh, calls = service(adapter)
    a = fresh.optimize(req)
    n = len(calls)
    assert n == a.performance.engine_executions == a.performance.cache_misses
    assert a.report_sha256 == drought_report.report_sha256 and a.optimization_id == drought_report.optimization_id  # a fresh process gives the same report
    b = fresh.optimize(req)
    assert len(calls) == n and b.performance.cache_hits == n and b.performance.cache_hit_rate == 1.0  # identical runs are not executed again
    assert b.report_sha256 == a.report_sha256 and all(c.cached for c in b.candidates)
    assert [c.result_sha256 for c in a.candidates] == [c.result_sha256 for c in b.candidates]
    # distinct inputs never share a cache entry: every distinct input hash was executed exactly once
    assert len(set(calls)) == len(calls)
    assert len({c.input_sha256 for c in a.candidates}) == len(a.candidates)


def test_cache_key_covers_engine_input_and_weather(lab):
    ctx = DROUGHT
    _, sreq, sw = lab._prepare(ctx, st.rainfed(ctx))
    meta = lab._sim.engine_metadata()
    k = run_cache_key(meta, sreq, sw)
    assert k != run_cache_key(meta.model_copy(update={"version": "9.9.9"}), sreq, sw)
    _, sreq2, sw2 = lab._prepare(ctx, st.full_irrigation_reference(ctx))
    assert k != run_cache_key(meta, sreq2, sw)
    _, sreq3, sw3 = lab._prepare(DecisionContext(), st.rainfed(DecisionContext()))
    assert sw3.series_sha256 != sw.series_sha256 and k != run_cache_key(meta, sreq, sw3)


def test_candidate_reevaluation_reproduces_the_recorded_hash(lab, drought_report):
    c = cand(drought_report, "threshold_smt60_d25")
    e = lab.evaluate(StrategyRequest(context=DROUGHT, strategy=c.strategy))
    assert e.run.result.result_sha256 == c.result_sha256 and e.run.simulation_id == c.simulation_id
    assert e.run.outcome == c.outcome and e.evaluation_id == f"eva_{e.evaluation_sha256[:20]}"
    assert [ev.gross_mm for ev in e.run.irrigation_events] == [x for x in e.run.result.daily.water.irrigation_reported_mm if x > 0]


# ---------------------------------------------------------------------------------------------------------------- the visitor's own strategy
def test_user_schedule_is_evaluated_as_designed_and_checked_against_the_budget(lab, drought_report):
    plant = drought_report.baseline.result.request.crop.planting_date
    from datetime import timedelta

    events = tuple(IrrigationEvent(date=plant + timedelta(days=d - 1), depth_mm=25.0) for d in range(30, 76, 7))
    u = IrrigationStrategy(strategy_id="my_weekly", name="Weekly 25 mm", method="fixed_schedule", schedule=events, provenance=USER)
    r = lab.optimize(OptimizationRequest(context=DROUGHT, season_water_budget_mm=100.0, search=SMALL, user_strategy=u))
    c = cand(r, "my_weekly")
    assert c.strategy.season_water_budget_mm is None and c.outcome.planned_irrigation_mm == 25.0 * len(events)
    assert c.outcome.irrigation_gross_mm == pytest.approx(25.0 * len(events)) and c.within_budget is False and not c.feasible
    assert r.user is not None and r.user.role == "user" and r.user.result.result_sha256 == c.result_sha256
    assert [e.date for e in r.user.irrigation_events] == [e.date for e in events]  # the engine applied exactly the scheduled days


def test_invalid_configurations_execute_nothing(adapter):
    lab, calls = service(adapter)
    from datetime import date

    bad_date = IrrigationStrategy(strategy_id="late", name="late", method="fixed_schedule", provenance=USER,
                                  schedule=(IrrigationEvent(date=date(2022, 5, 1), depth_mm=10.0),))
    with pytest.raises(ApiError) as e:
        lab.optimize(OptimizationRequest(user_strategy=bad_date, search=SMALL))
    assert e.value.code == "INVALID_CONFIGURATION" and calls == []
    clash = IrrigationStrategy(strategy_id="rainfed", name="x", method="rainfed", provenance=USER)
    with pytest.raises(ApiError, match="collides"):
        lab.optimize(OptimizationRequest(user_strategy=clash, search=SMALL))
    other = IrrigationStrategy(strategy_id="other", name="x", method="rainfed", provenance=USER, initial_conditions={"initial_ponding_mm": 10.0})
    with pytest.raises(ApiError, match="initial conditions"):
        lab.optimize(OptimizationRequest(user_strategy=other, search=SMALL))
    big = SearchSpace(threshold=ThresholdSearch(levels_pct=tuple(range(5, 101, 5)), max_depths_per_event_mm=(10, 15, 20, 25)),
                      schedule=ScheduleSearch(intervals_days=(3, 5, 7, 10, 14, 21), depths_mm=(5, 10, 15, 20, 25, 30)))
    with pytest.raises(ApiError, match="at most 100"):
        lab.optimize(OptimizationRequest(search=big))
    assert calls == []


def test_a_candidate_the_engine_cannot_complete_is_recorded_not_hidden(adapter):
    from ricetwin.crop_engine.exceptions import EngineExecutionError

    def boom(r):
        if r.request.irrigation.method == "schedule":
            raise EngineExecutionError("provoked")
        return r

    lab, _ = service(adapter, boom)
    r = lab.optimize(OptimizationRequest(context=DROUGHT, search=SMALL))
    failed = [c for c in r.candidates if c.status == "FAILED"]
    assert failed and all(c.strategy.method == "fixed_schedule" and c.error_code == "ENGINE_ERROR" and not c.feasible for c in failed)
    assert set(r.pareto.excluded_ids) == {c.candidate_id for c in failed} and r.search.failed_count == len(failed)


def test_integrity_failures_abort_the_search(adapter):
    def tamper(r):  # a result whose hash no longer matches its content
        return r.model_copy(update={"summary": r.summary.model_copy(update={"dry_yield_t_ha": r.summary.dry_yield_t_ha + 1})})

    lab, _ = service(adapter, tamper)
    with pytest.raises(ApiError) as e:
        lab.optimize(OptimizationRequest(search=SMALL))
    assert e.value.code == "PROVENANCE_MISMATCH"


def test_weather_transformation_is_checked_independently(lab, monkeypatch):
    import ricetwin.decision.service as svc

    monkeypatch.setattr(svc, "transformed_weather", lambda w, t, p: w.model_copy(update={"rain_mm": tuple(x + 1 for x in w.rain_mm)}))
    with pytest.raises(ApiError) as e:
        lab.evaluate(StrategyRequest(context=DROUGHT, strategy=st.rainfed(DROUGHT)))
    assert e.value.code == "WEATHER_TRANSFORMATION_MISMATCH"


# ---------------------------------------------------------------------------------------------------------------- economics and provenance
def test_economics_reuse_the_shared_calculator_with_shared_assumptions(lab, drought_report):
    r = drought_report
    assert r.economics_inputs_are_defaults and r.economics_inputs == eco.EconomicsInputs() and r.water_cost == eco.IrrigationWaterCost()
    for c in r.candidates:
        expected = eco.evaluate(r.economics_inputs, c.outcome.yield_t_ha, c.outcome.fresh_yield_t_ha, irrigation_mm=c.outcome.irrigation_gross_mm, water_cost=r.water_cost)
        assert c.economics == expected and c.economics.status == "ILLUSTRATIVE_ESTIMATE"
        s = c.economics_summary
        assert math.isclose(s.irrigation_cost_usd, r.water_cost.cost_per_mm_per_ha_usd * c.outcome.irrigation_gross_mm + r.economics_inputs.irrigation_cost_per_ha_usd, abs_tol=1e-9)
        assert math.isclose(s.estimated_total_cost_usd, s.irrigation_cost_usd + s.other_farming_costs_usd, abs_tol=1e-9)
        assert math.isclose(s.estimated_net_profit_usd, s.estimated_revenue_usd - s.estimated_total_cost_usd, abs_tol=1e-9)
    custom = r.request.model_copy(update={"economics": eco.EconomicsInputs(price_per_kg_usd=0.5), "water_cost": eco.IrrigationWaterCost(cost_per_mm_per_ha_usd=2.0)})
    r2 = lab.optimize(custom)
    assert not r2.economics_inputs_are_defaults and r2.performance.engine_executions == 0  # an economics change re-uses every engine run
    assert all(c.economics.price_per_kg_usd == 0.5 for c in r2.candidates) and r2.selected_candidate_id == r.selected_candidate_id


def test_provenance_hashes_statements_and_limitations(drought_report):
    r = drought_report
    assert r.engine_name == "AquaCrop-OSPy" and r.engine_version == "3.1.0"
    assert r.optimization_id == f"opt_{r.report_sha256[:20]}"
    assert all(c.weather_series_sha256 == r.weather_series_sha256 for c in r.candidates)
    for run in (r.baseline, r.normal_reference, r.selected):
        p = run.provenance
        assert p.model_status == "PROVISIONAL" and p.is_crop_model_output and not p.is_synthetic and not p.official_fao
        assert p.result_sha256 == run.result.result_sha256 == run.result.compute_hash() and run.simulation_id == f"sim_{p.result_sha256[:20]}"
    text = " ".join(r.statements + r.limitations)
    for phrase in ("NOT AGRICULTURAL ADVICE", "not a global optimum", "stress-test scenarios", "Flood damage is NOT simulated", "ILLUSTRATIVE ESTIMATE", "ROOT-ZONE DEPLETION",
                   "not calibrated", "BLOCKED BY PERMISSION"):
        assert phrase.lower() in text.lower(), phrase


# ---------------------------------------------------------------------------------------------------------------- exports
def test_exports_carry_the_required_provenance(drought_report):
    r = drought_report
    for build in (candidates_csv, pareto_csv, strategy_json, optimization_json, comparison_report_md):
        text = build(r)
        for needle in (r.engine_version, r.weather_series_sha256, r.baseline.result.result_sha256, r.optimization_id, "PROVISIONAL", "NOT AGRICULTURAL ADVICE", "mm"):
            assert needle in text, (build.__name__, needle)
    rows = list(csv.reader(io.StringIO("\n".join(x for x in candidates_csv(r).splitlines() if not x.startswith("#")))))
    assert rows[0] == CANDIDATE_COLUMNS and len(rows) - 1 == len(r.candidates)
    by_id = {row[1]: dict(zip(rows[0], row)) for row in rows[1:]}
    for c in r.candidates:
        assert by_id[c.candidate_id]["result_sha256"] == c.result_sha256 and float(by_id[c.candidate_id]["irrigation_gross_mm"]) == c.outcome.irrigation_gross_mm
    assert by_id[r.selected_candidate_id]["selected"] == "true"
    prow = [x for x in pareto_csv(r).splitlines() if not x.startswith("#")]
    assert [x.split(",")[2] for x in prow[1:]] == list(r.pareto.frontier_ids)
    sj = json.loads(strategy_json(r))
    assert sj["selected"]["result_sha256"] == r.selected.result.result_sha256 and sj["selected"]["strategy"]["strategy_id"] == r.selected_candidate_id
    assert sj["export_header"]["economics_inputs"] == json.loads(r.economics_inputs.model_dump_json())
    assert json.loads(optimization_json(r))["report"]["report_sha256"] == r.report_sha256
    assert "## Limitations" in comparison_report_md(r) and "NORMAL (rainfed, recorded weather)" in comparison_report_md(r)


# ---------------------------------------------------------------------------------------------------------------- HTTP
@pytest.fixture(scope="module")
def client(lab):
    app = create_app(lab._sim)
    app.state.decision_service = lab
    return TestClient(app, client=LOCAL, base_url=LOCAL_URL)


def test_api_capabilities_and_challenges(client):
    r = client.get("/api/decisions/capabilities")
    assert r.status_code == 200
    d = r.json()
    supported = {m["id"] for m in d["methods"] if m["supported_in_lab"]}
    assert supported == {"rainfed", "fixed_schedule", "threshold", "optimized"}
    assert {m["id"] for m in d["methods"] if not m["supported_in_lab"]} >= {"net", "constant_depth", "fixed_interval", "ponding_target"}
    assert [c["challenge_id"] for c in d["challenges"]] == ["A", "B", "C"] and all(c["label"] == "EXPERIMENT - NOT AGRICULTURAL ADVICE" for c in d["challenges"])
    assert d["challenges"][0]["request"]["yield_retention_target"] == 0.95 and d["engine_version"] == "3.1.0"
    assert CHALLENGES[1].request.season_water_budget_mm < CHALLENGES[0].request.season_water_budget_mm


def test_api_optimize_evaluate_and_exports(client, drought_report):
    body = json.loads(drought_report.request.model_dump_json())
    r = client.post("/api/decisions/optimize", json=body)
    assert r.status_code == 200 and r.json()["report_sha256"] == drought_report.report_sha256
    c = cand(drought_report, drought_report.selected_candidate_id)
    e = client.post("/api/decisions/evaluate", json={"context": body["context"], "strategy": json.loads(c.strategy.model_dump_json())})
    assert e.status_code == 200 and e.json()["run"]["result"]["result_sha256"] == c.result_sha256
    for kind, (_, media, ext) in EXPORTS.items():
        x = client.post(f"/api/decisions/export/{kind}", json=body)
        assert x.status_code == 200, kind
        assert x.headers["content-type"].startswith(media.split(";")[0]) and f'{drought_report.optimization_id}.{ext}"' in x.headers["content-disposition"]
    assert client.post("/api/decisions/export/nope", json=body).json()["error"]["code"] == "INVALID_REQUEST"


def test_api_rejects_invalid_and_remote_requests(client, lab):
    bad = client.post("/api/decisions/optimize", json={"user_strategy": {"strategy_id": "x", "name": "x", "method": "net", "provenance": {"origin": "user_defined", "family": "user", "note": "n"}}})
    assert bad.status_code == 422 and bad.json()["error"]["code"] == "INVALID_REQUEST"
    assert client.post("/api/decisions/optimize", json={"season_water_budget_mm": -5}).status_code == 422
    assert client.post("/api/decisions/optimize", json={"unknown": 1}).status_code == 422
    remote = TestClient(client.app, client=REMOTE)
    for path in ("/api/decisions/optimize", "/api/decisions/export/candidates_csv"):
        x = remote.post(path, json={})
        assert x.status_code == 403 and x.json()["error"]["code"] == "LOCAL_ONLY"
    x = remote.post("/api/decisions/evaluate", json={"strategy": json.loads(st.rainfed(DecisionContext()).model_dump_json())})
    assert x.status_code == 403


def test_disabled_scientific_source_runs_nothing(adapter):
    calls: list = []
    sim = SimulationService(engine_factory=lambda: CountingEngine(adapter, calls), scientific_enabled=False)
    with pytest.raises(ApiError) as e:
        DecisionService(sim).optimize(OptimizationRequest(search=SMALL))
    assert e.value.code == "LOCAL_SCIENTIFIC_DISABLED" and calls == []


def test_threshold_parameters_reach_the_engine(drought_report):
    for c in drought_report.candidates:
        if c.strategy.method == "threshold":
            run_spec = st.to_irrigation_spec(c.strategy)
            assert run_spec.soil_moisture_targets_pct == c.strategy.threshold.soil_moisture_targets_pct
    lo, hi = cand(drought_report, "threshold_smt20_d25").outcome, cand(drought_report, "threshold_smt100_d25").outcome
    assert hi.irrigation_event_count > lo.irrigation_event_count  # a higher target triggers more often (engine behaviour, not assumed elsewhere)
    assert isinstance(ThresholdParameters(soil_moisture_targets_pct=(50, 60, 70, 80)), ThresholdParameters)


def test_prepared_runs_obey_the_wait_limit(adapter):
    """Strategy runs go through the same single worker and wait limit as every simulation (504, nothing returned)."""
    import time

    class Slow(CountingEngine):
        def run(self, request, weather):
            time.sleep(1.0)
            return super().run(request, weather)

    sim = SimulationService(engine_factory=lambda: Slow(adapter, []), timeout_s=0.2)
    with pytest.raises(ApiError) as e:
        DecisionService(sim).evaluate(StrategyRequest(context=DROUGHT, strategy=st.rainfed(DROUGHT)))
    assert e.value.code == "SIMULATION_TIMEOUT" and e.value.status == 504


def test_an_integrity_failure_of_one_candidate_aborts_the_search(adapter):
    """Only engine failures (incomplete / engine error) may become a FAILED candidate; a candidate whose result fails an integrity check (here: content no longer
    matches its hash) must abort the whole search, never be recorded as a mere failed candidate."""

    def tamper_schedules(r):
        if r.request.irrigation.method != "schedule":
            return r
        return r.model_copy(update={"summary": r.summary.model_copy(update={"dry_yield_t_ha": r.summary.dry_yield_t_ha + 1})})

    lab, _ = service(adapter, tamper_schedules)
    with pytest.raises(ApiError) as e:
        lab.optimize(OptimizationRequest(context=DROUGHT, search=SMALL))
    assert e.value.code == "PROVENANCE_MISMATCH"
