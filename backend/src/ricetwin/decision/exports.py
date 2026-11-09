"""Decision-lab downloads. ONE implementation (server side), built from the OptimizationReport only. Every file states the engine and version, weather hashes,
input and result hashes, irrigation schedule, units, objective, search parameters, economic assumptions and limitations."""
from __future__ import annotations

import csv
import io
import json
from typing import Callable

from ricetwin.decision.models import CandidateEvaluation, IrrigationStrategy, OptimizationReport, StrategyRun

TITLE = "Mekong RiceTwin smart irrigation decision lab (SIMULATED EXPERIMENT - not agricultural advice)"
UNITS = {
    "yield": "t/ha dry grain (simulated)", "irrigation": "mm per season, GROSS applied (1 mm on 1 ha = 10 m3)", "water_productivity": "kg/m3",
    "ponded_depth": "mm", "money": "USD (illustrative estimates)", "dates": "ISO 8601, planting day = day 1 after planting",
}


def _strategy_dict(s: IrrigationStrategy) -> dict:
    return json.loads(s.model_dump_json())


def export_header(r: OptimizationReport) -> dict:
    return {
        "title": TITLE, "optimization_id": r.optimization_id, "report_sha256": r.report_sha256, "status": r.status,
        "model_status": "PROVISIONAL", "calibration_status": "NOT_CALIBRATED_NOT_LOCALLY_VALIDATED",
        "engine": {"name": r.engine_name, "version": r.engine_version},
        "weather": {"dataset_id": r.weather_dataset_id, "scenario": r.request.context.weather_scenario, "source_raw_sha256": r.weather_source_raw_sha256,
                    "series_sha256_used_by_all_candidates": r.weather_series_sha256},
        "objective": json.loads(r.objective.model_dump_json()),
        "constraints": {"yield_retention_target": r.request.yield_retention_target, "season_water_budget_mm": r.request.season_water_budget_mm,
                        "baseline_yield_t_ha": r.baseline_yield_t_ha, "yield_threshold_t_ha": r.yield_threshold_t_ha},
        "search_parameters": json.loads(r.request.search.model_dump_json()), "search_families": list(r.search.families),
        "baseline": {"strategy_id": r.baseline.strategy.strategy_id, "input_sha256": r.baseline.result.input_sha256, "result_sha256": r.baseline.result.result_sha256},
        "normal_reference": {"input_sha256": r.normal_reference.result.input_sha256, "result_sha256": r.normal_reference.result.result_sha256},
        "selected_candidate_id": r.selected_candidate_id,
        "economics_inputs": json.loads(r.economics_inputs.model_dump_json()), "water_cost": json.loads(r.water_cost.model_dump_json()),
        "economics_inputs_are_defaults": r.economics_inputs_are_defaults, "units": UNITS,
        "statements": list(r.statements), "limitations": list(r.limitations),
    }


def _comments(r: OptimizationReport, extra: list[str]) -> list[str]:
    h = export_header(r)
    e, w = h["economics_inputs"], h["water_cost"]
    lines = [f"# {TITLE}", f"# optimization_id: {r.optimization_id}  report_sha256: {r.report_sha256}  status: {r.status}",
             "# model status: PROVISIONAL; calibration: NOT_CALIBRATED_NOT_LOCALLY_VALIDATED",
             f"# engine: {r.engine_name} {r.engine_version}",
             f"# weather: {r.weather_dataset_id}, scenario {h['weather']['scenario']}; raw source sha256 {r.weather_source_raw_sha256}; series sha256 used by every candidate {r.weather_series_sha256}",
             f"# objective: {r.objective.formula}", f"# decision variable: {r.objective.decision_variable}", f"# baseline: {r.objective.baseline_definition}",
             f"# baseline yield {r.baseline_yield_t_ha!r} t/ha; yield threshold {r.yield_threshold_t_ha!r} t/ha; budget {r.request.season_water_budget_mm!r} mm",
             f"# baseline input sha256 {h['baseline']['input_sha256']}; result sha256 {h['baseline']['result_sha256']}",
             f"# NORMAL reference input sha256 {h['normal_reference']['input_sha256']}; result sha256 {h['normal_reference']['result_sha256']}"]
    lines += [f"# search family: {x}" for x in r.search.families]
    lines.append(f"# economics ({'illustrative DEFAULT placeholders' if r.economics_inputs_are_defaults else 'user-configured'}; {e['currency']}): price {e['price_per_kg_usd']}/kg, "
                 f"seed {e['seed_cost_per_ha_usd']}/ha, fertilizer {e['fertilizer_cost_per_ha_usd']}/ha, labor {e['labor_cost_per_ha_usd']}/ha, fixed irrigation "
                 f"{e['irrigation_cost_per_ha_usd']}/ha, water {w['cost_per_mm_per_ha_usd']}/mm/ha, other {e['other_cost_per_ha_usd']}/ha, area {e['area_ha']} ha, yield basis {e['yield_basis']}")
    lines.append("# units: " + "; ".join(f"{k} = {v}" for k, v in UNITS.items()))
    lines += [f"# STATEMENT: {s}" for s in r.statements]
    lines += [f"# LIMITATION: {x}" for x in r.limitations]
    lines += [f"# {x}" for x in extra]
    return lines


def _csv(preamble: list[str], rows: list[list]) -> str:
    buf = io.StringIO()
    for line in preamble:
        buf.write(line + "\n")
    csv.writer(buf, lineterminator="\n").writerows(rows)
    return buf.getvalue()


def _cell(v) -> str:
    return "" if v is None else (repr(v) if isinstance(v, float) else str(v).lower() if isinstance(v, bool) else str(v))


def _schedule_text(s: IrrigationStrategy) -> str:
    if s.method == "fixed_schedule":
        return " ".join(f"{e.date.isoformat()}:{e.depth_mm:g}" for e in s.schedule)
    if s.method == "threshold" and s.threshold:
        return "SMT " + "/".join(f"{x:g}" for x in s.threshold.soil_moisture_targets_pct) + " % TAW"
    return ""


CANDIDATE_COLUMNS = ["index", "candidate_id", "name", "method", "family", "origin", "status", "error_code", "schedule_or_thresholds", "max_depth_per_event_mm",
                     "season_cap_mm", "application_efficiency_pct", "yield_t_ha", "irrigation_gross_mm", "irrigation_to_field_mm", "planned_irrigation_mm",
                     "irrigation_events", "season_cap_reached", "rain_mm", "evapotranspiration_mm", "runoff_mm", "deep_percolation_mm", "mean_ponded_mm",
                     "max_ponded_mm", "water_productivity_kg_m3", "yield_ratio_vs_baseline", "meets_yield_target", "within_budget", "feasible", "selected",
                     "pareto_optimal", "dominated_by", "infeasibility_reasons", "estimated_revenue_usd", "irrigation_cost_usd", "other_farming_costs_usd",
                     "estimated_total_cost_usd", "estimated_net_profit_usd", "input_sha256", "result_sha256", "weather_series_sha256"]


def _candidate_row(c: CandidateEvaluation, selected_id: str | None) -> list:
    s, o, e = c.strategy, c.outcome, c.economics_summary
    g = (lambda name: getattr(o, name) if o else None)
    m = (lambda name: getattr(e, name) if e else None)
    return [c.index, c.candidate_id, s.name, s.method, s.provenance.family, s.provenance.origin, c.status, c.error_code or "", _schedule_text(s), _cell(s.max_depth_per_event_mm),
            _cell(s.season_water_budget_mm), _cell(s.application_efficiency_pct), _cell(g("yield_t_ha")), _cell(g("irrigation_gross_mm")), _cell(g("irrigation_to_field_mm")),
            _cell(g("planned_irrigation_mm")), _cell(g("irrigation_event_count")), _cell(g("season_cap_reached")), _cell(g("rain_mm")), _cell(g("evapotranspiration_mm")),
            _cell(g("runoff_mm")), _cell(g("deep_percolation_mm")), _cell(g("mean_ponded_depth_mm")), _cell(g("max_ponded_depth_mm")), _cell(g("water_productivity_kg_m3")),
            _cell(c.yield_ratio_vs_baseline), _cell(c.meets_yield_target), _cell(c.within_budget), _cell(c.feasible), _cell(c.candidate_id == selected_id),
            _cell(c.pareto_optimal), " ".join(c.dominated_by), " | ".join(c.infeasibility_reasons), _cell(m("estimated_revenue_usd")), _cell(m("irrigation_cost_usd")),
            _cell(m("other_farming_costs_usd")), _cell(m("estimated_total_cost_usd")), _cell(m("estimated_net_profit_usd")), c.input_sha256 or "", c.result_sha256 or "",
            c.weather_series_sha256 or ""]


def candidates_csv(r: OptimizationReport) -> str:
    rows = [CANDIDATE_COLUMNS] + [_candidate_row(c, r.selected_candidate_id) for c in r.candidates]
    return _csv(_comments(r, ["one row per evaluated candidate, in generation order; empty cell = not available (failed candidate or undefined value)"]), rows)


def pareto_csv(r: OptimizationReport) -> str:
    by_id = {c.candidate_id: c for c in r.candidates}
    rows = [["rank", *CANDIDATE_COLUMNS]] + [[i + 1, *_candidate_row(by_id[cid], r.selected_candidate_id)] for i, cid in enumerate(r.pareto.frontier_ids)]
    extra = [f"Pareto objective: {o.label} ({o.direction}, {o.unit}): {o.definition}" for o in r.pareto.objectives]
    extra += [f"dominance: {r.pareto.dominance_definition}", f"population: {r.pareto.population}"] + [f"note: {n}" for n in r.pareto.notes]
    return _csv(_comments(r, extra), rows)


def _run_dict(run: StrategyRun | None) -> dict | None:
    if run is None:
        return None
    return {"role": run.role, "strategy": _strategy_dict(run.strategy), "weather_scenario": run.weather_scenario, "simulation_id": run.simulation_id,
            "input_sha256": run.result.input_sha256, "result_sha256": run.result.result_sha256, "weather_series_sha256": run.result.weather_series_sha256,
            "outcome": json.loads(run.outcome.model_dump_json()), "irrigation_events_applied": [json.loads(e.model_dump_json()) for e in run.irrigation_events]}


def strategy_json(r: OptimizationReport) -> str:
    body = {"export_header": export_header(r), "context": json.loads(r.request.context.model_dump_json()),
            "selected": _run_dict(r.selected), "user": _run_dict(r.user), "baseline": _run_dict(r.baseline), "normal_reference": _run_dict(r.normal_reference)}
    return json.dumps(body, indent=2, ensure_ascii=True) + "\n"


def optimization_json(r: OptimizationReport) -> str:
    return json.dumps({"export_header": export_header(r), "report": json.loads(r.model_dump_json())}, indent=1, ensure_ascii=True) + "\n"


def _fmt(v, nd=3) -> str:
    return "n/a" if v is None else f"{v:.{nd}f}"


def comparison_report_md(r: OptimizationReport) -> str:
    runs = [("Selected", r.selected), ("Your strategy", r.user), ("Full-irrigation reference (baseline)", r.baseline), ("NORMAL (rainfed, recorded weather)", r.normal_reference)]
    out = [f"# {TITLE}", "", f"* Optimization id: `{r.optimization_id}`; report SHA-256 `{r.report_sha256}`", f"* Status: **{r.status}**",
           f"* Engine: {r.engine_name} {r.engine_version}; model status PROVISIONAL; not calibrated or validated for Cambodia",
           f"* Weather: `{r.weather_dataset_id}`, scenario **{r.request.context.weather_scenario}**; series SHA-256 `{r.weather_series_sha256}`",
           f"* Objective: {r.objective.formula}", f"* Baseline: {r.objective.baseline_definition}", f"* Scope: {r.objective.scope}", "", "## Statements", ""]
    out += [f"* {s}" for s in r.statements]
    out += ["", "## Comparison", "", "| Strategy | Irrigation schedule | Yield (t/ha) | Irrigation gross (mm) | Events | Water productivity (kg/m3) | Mean ponded (mm) | "
            "Revenue (USD) | Irrigation cost (USD) | Other costs (USD) | Total cost (USD) | Net profit (USD) |", "|" + "---|" * 12]
    for label, run in runs:
        if run is None:
            continue
        o, e = run.outcome, run.economics_summary
        out.append(f"| {label}: {run.strategy.name} | {_schedule_text(run.strategy) or 'none'} | {_fmt(o.yield_t_ha)} | {_fmt(o.irrigation_gross_mm, 1)} | {o.irrigation_event_count} | "
                   f"{_fmt(o.water_productivity_kg_m3)} | {_fmt(o.mean_ponded_depth_mm, 1)} | {_fmt(e.estimated_revenue_usd, 2)} | {_fmt(e.irrigation_cost_usd, 2)} | "
                   f"{_fmt(e.other_farming_costs_usd, 2)} | {_fmt(e.estimated_total_cost_usd, 2)} | {_fmt(e.estimated_net_profit_usd, 2)} |")
    out += ["", "## Hashes (full SHA-256)", ""]
    for label, run in runs:
        if run is not None:
            out.append(f"* {label}: input `{run.result.input_sha256}`, result `{run.result.result_sha256}`, weather series `{run.result.weather_series_sha256}`")
    out += ["", "## Applied irrigation events (engine, field average, gross mm)", ""]
    for label, run in runs:
        if run is not None:
            ev = ", ".join(f"{e.date.isoformat()} (day {e.day_after_planting}) {e.gross_mm:.1f}" for e in run.irrigation_events) or "none"
            out.append(f"* {label}: {ev}")
    out += ["", "## Why", ""] + [f"* {x}" for x in r.explanation]
    out += ["", "## Search", ""] + [f"* {x}" for x in r.search.families] + [f"* {r.search.candidate_count} candidates, {r.search.evaluated_count} evaluated, "
                                                                          f"{r.search.failed_count} failed, {r.search.feasible_count} feasible; Pareto frontier: {', '.join(r.pareto.frontier_ids)}"]
    out += ["", "## Economic assumptions (illustrative placeholders unless user-configured)", "", f"```json\n{r.economics_inputs.model_dump_json(indent=1)}\n{r.water_cost.model_dump_json(indent=1)}\n```"]
    out += ["", "## Units", ""] + [f"* {k}: {v}" for k, v in UNITS.items()]
    out += ["", "## Limitations", ""] + [f"* {x}" for x in r.limitations]
    return "\n".join(out) + "\n"


EXPORTS: dict[str, tuple[Callable[[OptimizationReport], str], str, str]] = {
    "strategy_json": (strategy_json, "application/json", "json"),
    "candidates_csv": (candidates_csv, "text/csv; charset=utf-8", "csv"),
    "optimization_json": (optimization_json, "application/json", "json"),
    "pareto_csv": (pareto_csv, "text/csv; charset=utf-8", "csv"),
    "comparison_report": (comparison_report_md, "text/markdown; charset=utf-8", "md"),
}
