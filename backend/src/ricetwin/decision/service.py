"""Decision-lab orchestration: every strategy is executed by the REAL engine through the existing `SimulationService` (same single worker, wait limit,
error codes, provenance verification and disabled-source guard). Nothing about irrigation is computed here; outcomes are read from the returned daily arrays.

Order of a search (sequential, deterministic):
  1. NORMAL reference  : rainfed, recorded weather (the Day 8 NORMAL scenario) with the same crop, planting and initial conditions
  2. baseline          : full-irrigation reference under the chosen weather (Y_baseline)
  3. candidates        : the bounded grid (strategies.generate_candidates) + the visitor's own strategy, in candidate order
Before anything runs, every candidate is prepared and validated by the engine adapter (an invalid configuration executes nothing).
After the runs, every candidate must have received the SAME weather and the SAME non-irrigation inputs as the baseline (else the search is refused).

Cache: content key = engine name + exact version + full input hash (crop, soil, field, irrigation, initial water, planting, weather binding) + weather series hash.
Identical model runs are executed once; hits and misses are counted per request.
"""
from __future__ import annotations

import threading
import time
from collections import OrderedDict
from dataclasses import dataclass, field

from ricetwin.api.simulation_models import SimulationProvenance, SimulationRunRequest
from ricetwin.api.simulation_service import SCIENTIFIC_LIMITATIONS, ApiError, SimulationService, build_provenance
from ricetwin.crop_engine.exceptions import InvalidConfigurationError, UnsupportedEngineVersionError, WeatherDataError
from ricetwin.crop_engine.models import EngineMetadata, InitialWaterSpec, SimulationRequest, SimulationResult, WeatherSeries, sha256_of
from ricetwin.decision import optimizer as opt
from ricetwin.decision import strategies as st
from ricetwin.decision.models import (
    DECISION_API_VERSION, MAX_CANDIDATES, CandidateEvaluation, DecisionContext, EconomicsSummary, IrrigationStrategy, ObjectiveStatement, OptimizationReport,
    OptimizationRequest, Performance, SearchSummary, StrategyEvaluation, StrategyRequest, StrategyRun,
)
from ricetwin.scenarios import economics as eco
from ricetwin.scenarios.definitions import NO_FLOOD_DAMAGE_STATEMENT, STRESS_TEST_STATEMENT, definitions, transformed_weather
from ricetwin.scenarios.metrics import compute_deltas, compute_metrics
from ricetwin.scenarios.models import content_hash

MAX_CACHED_RUNS = 256
CANDIDATE_FAILURE_CODES = frozenset({"SIMULATION_INCOMPLETE", "ENGINE_ERROR"})  # a candidate the engine cannot complete is recorded as FAILED; integrity errors abort

EXPERIMENT_STATEMENT = (
    "SIMULATED EXPERIMENT, NOT AGRICULTURAL ADVICE. Every number comes from the provisional, uncalibrated AquaCrop-OSPy model run on this computer; "
    "irrigation 'savings' are differences between simulations, not real-world water savings."
)
SCOPE_STATEMENT = (
    "The selected strategy is the best candidate WITHIN THE EVALUATED, BOUNDED SET under this objective. It is not a global optimum and not a guarantee "
    "of the best real-world farming strategy."
)
DECISION_LIMITATIONS = (
    "Threshold irrigation (engine method 1) is triggered by ROOT-ZONE DEPLETION. While water stands on the field the root zone is saturated, so it never "
    "maintains a ponding depth: AquaCrop-OSPy has no ponding-depth irrigation rule.",
    "Irrigation is one field-average depth per day: no canal hydraulics, no water source, no conveyance or plot-to-plot differences. The 3D plots show the "
    "same field-average value.",
    "Per-event and seasonal caps are enforced by the engine (MaxIrr, MaxIrrSeason, both on GROSS depth); with an application efficiency below 100 % the lost "
    "fraction never enters the field and is not tracked anywhere.",
    "The candidate search is a finite grid with documented ranges and resolution; strategies between grid points were not evaluated.",
    "No measured irrigation, yield or water-use observations exist for the study site; nothing here is validated.",
)


@dataclass
class _Stats:
    hits: int = 0
    misses: int = 0
    t0: float = field(default_factory=time.perf_counter)


@dataclass(frozen=True)
class _Run:
    strategy: IrrigationStrategy
    context: DecisionContext
    result: SimulationResult
    provenance: SimulationProvenance
    simulation_id: str
    cached: bool


def run_cache_key(engine: EngineMetadata, sreq: SimulationRequest, sw: WeatherSeries) -> str:
    return sha256_of({"engine_name": engine.name, "engine_version": engine.version, "input_sha256": sreq.input_sha256, "weather_series_sha256": sw.series_sha256})


def economics_summary(e: eco.EconomicsResult) -> EconomicsSummary:
    irrigation = sum(line.usd_total for line in e.cost_lines if line.item == "Irrigation")
    return EconomicsSummary(
        estimated_revenue_usd=e.gross_revenue_usd, irrigation_cost_usd=irrigation, other_farming_costs_usd=e.total_cost_usd - irrigation,
        estimated_total_cost_usd=e.total_cost_usd, estimated_net_profit_usd=e.profit_usd,
    )


class DecisionService:
    def __init__(self, simulations: SimulationService, *, max_cached: int = MAX_CACHED_RUNS):
        self._sim = simulations
        self._max = max_cached
        self._lock = threading.RLock()
        self._cache: OrderedDict[str, SimulationResult] = OrderedDict()
        self.executions = 0  # engine executions requested through this service (tests, monitoring)

    # ------------------------------------------------------------------------------------------ preparing and executing ONE strategy
    def _prepare(self, ctx: DecisionContext, s: IrrigationStrategy) -> tuple[SimulationRunRequest, SimulationRequest, WeatherSeries]:
        sim_req = SimulationRunRequest(source="local_scientific", scenario=ctx.weather_scenario, engine_crop=ctx.engine_crop, planting_date=ctx.planting_date)
        spec = st.to_irrigation_spec(s)
        ic = ctx.initial_conditions
        try:
            sreq, sw, original = self._sim.scenario_inputs(sim_req, irrigation=spec, initial_ponding_mm=ic.initial_ponding_mm,
                                                          initial_water=InitialWaterSpec(per_layer=ic.soil_water_per_layer))
        except WeatherDataError as exc:
            raise ApiError(503, "WEATHER_DATA_UNAVAILABLE", "the weather data cannot be used; nothing was executed", tuple({"field": e.field, "message": e.message} for e in exc.errors)) from exc
        except InvalidConfigurationError as exc:
            raise ApiError(422, "INVALID_CONFIGURATION", "the simulation configuration was rejected; nothing was executed", tuple({"field": e.field, "message": e.message} for e in exc.errors)) from exc
        # Independent check (as on Day 8): the weather the engine receives must equal the documented transformation of the ORIGINAL series.
        defn = definitions()[ctx.weather_scenario]
        if sw.series_sha256 != transformed_weather(original, defn.rainfall, sreq.crop.planting_date).series_sha256:
            raise ApiError(500, "WEATHER_TRANSFORMATION_MISMATCH", f"{defn.name}: the weather given to the engine differs from the documented transformation")
        if sreq.irrigation != spec:
            raise ApiError(500, "PROVENANCE_MISMATCH", f"{s.strategy_id}: the prepared engine request does not carry the strategy's irrigation settings")
        return sim_req, sreq, sw

    def _validate(self, ctx: DecisionContext, s: IrrigationStrategy) -> None:
        _, sreq, sw = self._prepare(ctx, s)
        try:
            self._sim.validate_prepared(sreq, sw)
        except ApiError as exc:
            raise ApiError(exc.status, exc.code, f"strategy {s.strategy_id!r}: {exc.message}", exc.details) from exc

    def _execute(self, ctx: DecisionContext, s: IrrigationStrategy, engine: EngineMetadata, stats: _Stats) -> _Run:
        sim_req, sreq, sw = self._prepare(ctx, s)
        key = run_cache_key(engine, sreq, sw)
        with self._lock:
            hit = self._cache.get(key)
            if hit is not None:
                self._cache.move_to_end(key)
        if hit is not None:
            stats.hits += 1
            result, cached = hit, True
        else:
            result = self._sim.run_prepared(sim_req, sreq, sw)
            self.executions += 1
            stats.misses += 1
            cached = False
            with self._lock:
                self._cache[key] = result
                while len(self._cache) > self._max:
                    self._cache.popitem(last=False)
        if result.request.irrigation != st.to_irrigation_spec(s) or result.engine.version != engine.version:
            raise ApiError(500, "PROVENANCE_MISMATCH", f"{s.strategy_id}: the result was not produced from this strategy's irrigation settings or engine version")
        return _Run(s, ctx, result, build_provenance(sim_req, result), f"sim_{result.result_sha256[:20]}", cached)

    def _strategy_run(self, role: str, run: _Run, normal: SimulationResult, inputs: eco.EconomicsInputs, wc: eco.IrrigationWaterCost) -> StrategyRun:
        r = run.result
        try:
            outcome = opt.outcome_of(r, run.strategy)
        except opt.BudgetAccountingError as exc:
            raise ApiError(500, "BUDGET_ACCOUNTING_MISMATCH", str(exc)) from exc
        economics = eco.evaluate(inputs, r.summary.dry_yield_t_ha, r.summary.fresh_yield_t_ha, irrigation_mm=outcome.irrigation_gross_mm, water_cost=wc)
        metrics = compute_metrics(r)
        return StrategyRun(
            role=role, strategy=run.strategy, weather_scenario=run.context.weather_scenario, simulation_id=run.simulation_id, provenance=run.provenance, result=r,
            outcome=outcome, irrigation_events=opt.irrigation_events(r), metrics=metrics, deltas_vs_normal=compute_deltas(metrics, compute_metrics(normal)),
            economics=economics, economics_summary=economics_summary(economics),
        )

    def _engine(self) -> EngineMetadata:
        try:
            return self._sim.engine_metadata()
        except UnsupportedEngineVersionError as exc:
            raise ApiError(503, "ENGINE_UNAVAILABLE", str(exc)) from exc

    @staticmethod
    def _normal_context(ctx: DecisionContext) -> DecisionContext:
        return ctx.model_copy(update={"weather_scenario": "normal"})

    @staticmethod
    def _statements(ctx: DecisionContext) -> tuple[str, ...]:
        weather = (STRESS_TEST_STATEMENT,) if ctx.weather_scenario != "normal" else ()
        return (EXPERIMENT_STATEMENT, SCOPE_STATEMENT, *weather, NO_FLOOD_DAMAGE_STATEMENT, eco.STATEMENT)

    # ------------------------------------------------------------------------------------------ one strategy in full
    def evaluate(self, req: StrategyRequest) -> StrategyEvaluation:
        engine, stats = self._engine(), _Stats()
        if not st.same_context(req.strategy, req.context):
            raise ApiError(422, "INVALID_CONFIGURATION", "the strategy's planting date and initial conditions must equal the context's",
                           ({"field": "strategy", "message": "planting_date / initial_conditions differ from context"},))
        self._validate(req.context, req.strategy)
        normal = self._execute(self._normal_context(req.context), st.rainfed(req.context, origin="reference"), engine, stats)
        run = self._execute(req.context, req.strategy, engine, stats)
        inputs, wc = req.economics or eco.EconomicsInputs(), req.water_cost or eco.IrrigationWaterCost()
        draft = StrategyEvaluation(
            api_version=DECISION_API_VERSION, evaluation_id="", context=req.context, run=self._strategy_run("inspected", run, normal.result, inputs, wc),
            normal_reference_result_sha256=normal.result.result_sha256, economics_inputs=inputs, water_cost=wc, statements=self._statements(req.context),
            limitations=SCIENTIFIC_LIMITATIONS + DECISION_LIMITATIONS, evaluation_sha256="",
        )
        digest = content_hash(draft, {"evaluation_sha256", "evaluation_id"})
        return draft.model_copy(update={"evaluation_sha256": digest, "evaluation_id": f"eva_{digest[:20]}"})

    # ------------------------------------------------------------------------------------------ the constrained search
    def optimize(self, req: OptimizationRequest) -> OptimizationReport:
        engine, stats = self._engine(), _Stats()
        ctx, alpha, budget = req.context, req.yield_retention_target, req.season_water_budget_mm
        inputs, wc = req.economics or eco.EconomicsInputs(), req.water_cost or eco.IrrigationWaterCost()

        baseline_strategy = st.full_irrigation_reference(ctx)
        _, base_req, _ = self._prepare(ctx, baseline_strategy)
        planting = base_req.crop.planting_date
        try:
            generated = st.generate_candidates(ctx, req.search, budget, planting)
        except st.SearchSpaceError as exc:
            raise ApiError(422, "INVALID_CONFIGURATION", str(exc), ({"field": "search", "message": str(exc)},)) from exc
        candidates = list(generated)
        if req.user_strategy is not None:
            u = req.user_strategy
            if not st.same_context(u, ctx):
                raise ApiError(422, "INVALID_CONFIGURATION", "user_strategy: planting date and initial conditions must equal the context's",
                               ({"field": "user_strategy", "message": "planting_date / initial_conditions differ from context"},))
            if any(c.strategy_id == u.strategy_id for c in candidates) or u.strategy_id == baseline_strategy.strategy_id:
                raise ApiError(422, "INVALID_CONFIGURATION", f"user_strategy id {u.strategy_id!r} collides with a generated candidate id",
                               ({"field": "user_strategy.strategy_id", "message": "choose another id"},))
            if len(candidates) + 1 > MAX_CANDIDATES:
                raise ApiError(422, "INVALID_CONFIGURATION", f"at most {MAX_CANDIDATES} candidates (including the user strategy)", ({"field": "search", "message": "too many"},))
            candidates.append(u)
        # Reject invalid configurations BEFORE anything is executed.
        for s in [baseline_strategy, *candidates]:
            self._validate(ctx, s)

        normal = self._execute(self._normal_context(ctx), st.rainfed(ctx, origin="reference"), engine, stats)
        base = self._execute(ctx, baseline_strategy, engine, stats)
        baseline_run = self._strategy_run("baseline", base, normal.result, inputs, wc)
        y_base = baseline_run.outcome.yield_t_ha
        ref_inputs = base.result.request.model_dump(mode="json", exclude={"irrigation", "label"})

        evaluations: list[CandidateEvaluation] = []
        runs: dict[str, StrategyRun] = {}
        points: list[opt.Point] = []
        failed: list[str] = []
        for i, s in enumerate(candidates):
            try:
                run = self._execute(ctx, s, engine, stats)
            except ApiError as exc:
                if exc.code not in CANDIDATE_FAILURE_CODES:
                    raise
                failed.append(s.strategy_id)
                evaluations.append(CandidateEvaluation(
                    candidate_id=s.strategy_id, index=i, strategy=s, status="FAILED", error_code=exc.code, error_message=exc.message, simulation_id=None,
                    input_sha256=None, result_sha256=None, weather_series_sha256=None, cached=False, outcome=None, yield_ratio_vs_baseline=None,
                    meets_yield_target=None, within_budget=None, feasible=False, infeasibility_reasons=(f"the engine could not complete this candidate ({exc.code})",),
                    pareto_optimal=False, dominated_by=(), economics=None, economics_summary=None,
                ))
                continue
            if run.result.weather_series_sha256 != base.result.weather_series_sha256 or run.result.request.model_dump(mode="json", exclude={"irrigation", "label"}) != ref_inputs:
                raise ApiError(500, "SCENARIO_INPUT_MISMATCH", f"{s.strategy_id}: inputs other than irrigation differ from the baseline; the search was refused")
            sr = self._strategy_run("selected", run, normal.result, inputs, wc)
            runs[s.strategy_id] = sr
            f = opt.feasibility(sr.outcome, y_base, alpha, budget)
            points.append(opt.Point(s.strategy_id, i, sr.outcome.yield_t_ha, opt.decision_mm(sr.outcome.irrigation_gross_mm), sr.outcome.water_productivity_kg_m3, f.feasible))
            evaluations.append(CandidateEvaluation(
                candidate_id=s.strategy_id, index=i, strategy=s, status="EVALUATED", simulation_id=run.simulation_id, input_sha256=run.result.input_sha256,
                result_sha256=run.result.result_sha256, weather_series_sha256=run.result.weather_series_sha256, cached=run.cached, outcome=sr.outcome,
                yield_ratio_vs_baseline=f.ratio, meets_yield_target=f.meets_yield, within_budget=f.within_budget, feasible=f.feasible,
                infeasibility_reasons=f.reasons, pareto_optimal=False, dominated_by=(), economics=sr.economics, economics_summary=sr.economics_summary,
            ))

        analysis, dominated_by = opt.pareto(points, failed)
        frontier = set(analysis.frontier_ids)
        evaluations = [e if e.status == "FAILED" else e.model_copy(update={"pareto_optimal": e.candidate_id in frontier, "dominated_by": dominated_by[e.candidate_id]})
                       for e in evaluations]
        chosen = opt.select(points) if y_base > 0.0 else None
        status = "BASELINE_YIELD_ZERO" if y_base <= 0.0 else ("FEASIBLE_STRATEGY_FOUND" if chosen else "NO_FEASIBLE_STRATEGY")
        selected = runs[chosen.id] if chosen else None
        user = runs.get(req.user_strategy.strategy_id) if req.user_strategy is not None else None
        n_feasible = sum(1 for e in evaluations if e.feasible)

        draft = OptimizationReport(
            api_version=DECISION_API_VERSION, optimization_id="", status=status, objective=self._objective(alpha, budget), request=req, economics_inputs=inputs,
            water_cost=wc, economics_inputs_are_defaults=req.economics is None and req.water_cost is None, engine_name=engine.name, engine_version=engine.version,
            weather_dataset_id=base.result.request.weather.dataset_id, weather_source_raw_sha256=base.result.weather_source_raw_sha256,
            weather_series_sha256=base.result.weather_series_sha256, baseline=baseline_run, baseline_yield_t_ha=y_base,
            yield_threshold_t_ha=alpha * y_base if y_base > 0.0 else None, normal_reference=self._strategy_run("normal_reference", normal, normal.result, inputs, wc),
            user=user.model_copy(update={"role": "user"}) if user else None, selected=selected, selected_candidate_id=chosen.id if chosen else None,
            candidates=tuple(evaluations), pareto=analysis,
            search=SearchSummary(
                candidate_count=len(candidates), evaluated_count=len(points), failed_count=len(failed), feasible_count=n_feasible, max_candidates=MAX_CANDIDATES,
                families=st.family_lines(req.search, budget) + (("user: 1 candidate (the visitor's strategy, evaluated as designed)",) if req.user_strategy else ()),
                budget_applied_as_engine_cap=True,
                notes=("Generated candidates receive the budget as their engine seasonal cap (water availability). The visitor's strategy keeps its own cap; "
                       "the budget constraint is checked for every candidate on the irrigation the engine actually applied.",),
            ),
            explanation=self._explain(status, chosen, runs, evaluations, baseline_run, alpha, budget, n_feasible), statements=self._statements(ctx),
            limitations=SCIENTIFIC_LIMITATIONS + DECISION_LIMITATIONS,
            performance=Performance(engine_executions=stats.misses, cache_hits=stats.hits, cache_misses=stats.misses,
                                    cache_hit_rate=stats.hits / (stats.hits + stats.misses) if stats.hits + stats.misses else 0.0, wall_seconds=time.perf_counter() - stats.t0),
            report_sha256="",
        )
        digest = content_hash(draft, {"report_sha256", "optimization_id", "performance"})
        return draft.model_copy(update={"report_sha256": digest, "optimization_id": f"opt_{digest[:20]}"})

    # ------------------------------------------------------------------------------------------ text, from the numbers
    @staticmethod
    def _objective(alpha: float, budget: float) -> ObjectiveStatement:
        return ObjectiveStatement(
            formula=f"minimize I_total subject to Y_candidate >= {alpha:g} x Y_baseline and I_total <= {budget:g} mm",
            decision_variable="I_total: seasonal GROSS irrigation in mm, the sum of the engine's daily IrrDay over the simulated season (1 mm on 1 ha = 10 m3)",
            yield_measure="Y: simulated dry grain yield on the harvest day, t/ha (AquaCrop-OSPy, provisional, uncalibrated)",
            baseline_definition="Y_baseline: yield of the full-irrigation reference (soil-moisture targets 100 % TAW in every growth stage, max 25 mm per event, "
                                "no seasonal cap) under the SAME weather, crop, planting date and initial conditions",
            budget_rule="I_budget is passed to generated candidates as the engine seasonal cap (MaxIrrSeason) and checked for every candidate on the applied irrigation",
            tie_break="equal I_total (compared at 1e-6 mm resolution, below which differences are engine floating-point arithmetic) -> higher yield -> "
                      "lower candidate index (generation order)",
            scope=SCOPE_STATEMENT,
        )

    @staticmethod
    def _explain(status, chosen, runs, evaluations, baseline: StrategyRun, alpha, budget, n_feasible) -> tuple[str, ...]:
        n = sum(1 for e in evaluations if e.status == "EVALUATED")
        yb, ib = baseline.outcome.yield_t_ha, baseline.outcome.irrigation_gross_mm
        lines = [f"{n} candidates were executed by the engine; {n_feasible} met both constraints (yield >= {alpha * 100:g} % of the baseline, "
                 f"irrigation <= {budget:g} mm). Baseline (full-irrigation reference): {yb:.3f} t/ha with {ib:.1f} mm."]
        if status == "BASELINE_YIELD_ZERO":
            lines.append("The baseline yield is zero, so a yield-retention target is undefined. No strategy was selected; every candidate is still listed.")
            return tuple(lines)
        if status == "NO_FEASIBLE_STRATEGY":
            within = [e for e in evaluations if e.status == "EVALUATED" and e.within_budget]
            lines.append(f"NO_FEASIBLE_STRATEGY: no evaluated candidate reached {alpha * 100:g} % of the baseline yield within {budget:g} mm.")
            if within:
                best = max(within, key=lambda e: (e.outcome.yield_t_ha, -e.outcome.irrigation_gross_mm, -e.index))
                lines.append(f"Highest yield within the budget: {best.strategy.name} with {best.outcome.yield_t_ha:.3f} t/ha "
                             f"({best.yield_ratio_vs_baseline * 100:.1f} % of the baseline) using {best.outcome.irrigation_gross_mm:.1f} mm.")
            lines.append("Nothing was relaxed to manufacture a result: lower the target, raise the budget, or widen the search.")
            return tuple(lines)
        sel = runs[chosen.id]
        o = sel.outcome
        e_sel = next(e for e in evaluations if e.candidate_id == chosen.id)
        lines.append(f"Selected: {sel.strategy.name}. It uses {o.irrigation_gross_mm:.1f} mm, the least irrigation among the {n_feasible} feasible candidates.")
        lines.append(f"Its simulated yield is {o.yield_t_ha:.3f} t/ha = {e_sel.yield_ratio_vs_baseline * 100:.1f} % of the baseline (target >= {alpha * 100:g} %), "
                     f"and it stays within the {budget:g} mm budget.")
        lines.append(f"Compared with the full-irrigation reference it uses {ib - o.irrigation_gross_mm:.1f} mm less simulated irrigation, with a simulated yield "
                     f"difference of {o.yield_t_ha - yb:+.3f} t/ha (model differences, not measured savings).")
        mine = opt.decision_mm(o.irrigation_gross_mm)
        cheaper = [e for e in evaluations if e.status == "EVALUATED" and opt.decision_mm(e.outcome.irrigation_gross_mm) < mine and not e.feasible]
        if cheaper:
            nearest = max(cheaper, key=lambda e: (opt.decision_mm(e.outcome.irrigation_gross_mm), e.outcome.yield_t_ha, -e.index))
            lines.append(f"Why not less water: the next cheaper candidate, {nearest.strategy.name} ({nearest.outcome.irrigation_gross_mm:.1f} mm), was rejected because "
                         f"{'; '.join(nearest.infeasibility_reasons)}.")
        lines.append("On the Pareto frontier." if e_sel.pareto_optimal else "Not on the Pareto frontier: another candidate has at least as much yield with no more water.")
        lines.append(SCOPE_STATEMENT)
        return tuple(lines)
