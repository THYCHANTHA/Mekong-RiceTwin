"""Day 9 evidence: run the three challenge configurations (and the default request) through the REAL decision service and record what the engine returned.

    backend/.venv/Scripts/python.exe backend/scripts/export_decision_evidence.py

Writes docs/evidence/day09/decision_summary.json (per configuration: status, baseline, selected, the complete candidate table, the Pareto frontier,
hashes, performance of a cold and a cached run) and docs/evidence/day09/exports/ (the five downloads of Challenge A). Deterministic except timings.
"""
from __future__ import annotations

import json
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "backend" / "src"))
from ricetwin.api.simulation_service import SimulationService  # noqa: E402
from ricetwin.decision.capabilities import CHALLENGES  # noqa: E402
from ricetwin.decision.exports import EXPORTS  # noqa: E402
from ricetwin.decision.models import OptimizationRequest  # noqa: E402
from ricetwin.decision.service import DecisionService  # noqa: E402

OUT = ROOT / "docs" / "evidence" / "day09"


def run_summary(r) -> dict:
    def run(x):
        return None if x is None else {"strategy_id": x.strategy.strategy_id, "name": x.strategy.name, "weather": x.weather_scenario,
                                        "yield_t_ha": x.outcome.yield_t_ha, "irrigation_gross_mm": x.outcome.irrigation_gross_mm, "events": x.outcome.irrigation_event_count,
                                        "water_productivity_kg_m3": x.outcome.water_productivity_kg_m3, "mean_ponded_mm": x.outcome.mean_ponded_depth_mm,
                                        "net_profit_usd": x.economics_summary.estimated_net_profit_usd, "input_sha256": x.result.input_sha256, "result_sha256": x.result.result_sha256}
    return {
        "optimization_id": r.optimization_id, "report_sha256": r.report_sha256, "status": r.status, "objective": r.objective.formula,
        "engine": f"{r.engine_name} {r.engine_version}", "weather_series_sha256": r.weather_series_sha256,
        "baseline_yield_t_ha": r.baseline_yield_t_ha, "yield_threshold_t_ha": r.yield_threshold_t_ha,
        "baseline": run(r.baseline), "normal_reference": run(r.normal_reference), "selected": run(r.selected),
        "search": json.loads(r.search.model_dump_json()), "pareto_frontier": list(r.pareto.frontier_ids), "explanation": list(r.explanation),
        "candidates": [{"id": c.candidate_id, "status": c.status, "yield_t_ha": c.outcome.yield_t_ha if c.outcome else None,
                        "irrigation_gross_mm": c.outcome.irrigation_gross_mm if c.outcome else None, "cap_reached": c.outcome.season_cap_reached if c.outcome else None,
                        "ratio": c.yield_ratio_vs_baseline, "feasible": c.feasible, "pareto": c.pareto_optimal,
                        "profit_usd": c.economics_summary.estimated_net_profit_usd if c.economics_summary else None, "result_sha256": c.result_sha256} for c in r.candidates],
    }


def main() -> int:
    lab = DecisionService(SimulationService())
    configs = {"default_request": OptimizationRequest()} | {f"challenge_{c.challenge_id}": c.request for c in CHALLENGES}
    out = {"generated_by": "backend/scripts/export_decision_evidence.py", "note": "Real AquaCrop-OSPy 3.1.0 runs. SIMULATED EXPERIMENT, provisional, not calibrated, not agricultural advice.",
           "configurations": {}}
    for name, req in configs.items():
        t0 = time.perf_counter()
        a = lab.optimize(req)
        cold = time.perf_counter() - t0
        t1 = time.perf_counter()
        b = lab.optimize(req)
        warm = time.perf_counter() - t1
        assert a.report_sha256 == b.report_sha256, name
        entry = run_summary(a)
        entry["request"] = json.loads(req.model_dump_json())
        entry["performance"] = {"first_call": json.loads(a.performance.model_dump_json()), "first_call_wall_s": round(cold, 3),
                                "repeat_call": json.loads(b.performance.model_dump_json()), "repeat_call_wall_s": round(warm, 3), "repeat_identical_report": True}
        out["configurations"][name] = entry
        print(name, a.status, a.selected_candidate_id, f"{cold:.1f}s cold / {warm:.2f}s cached", f"execs {a.performance.engine_executions}, hits {a.performance.cache_hits}")
    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / "decision_summary.json").write_text(json.dumps(out, indent=1) + "\n", encoding="utf-8", newline="\n")
    report = lab.optimize(CHALLENGES[0].request)
    ex = OUT / "exports"
    ex.mkdir(exist_ok=True)
    for kind, (build, _, ext) in EXPORTS.items():
        (ex / f"mekong_ricetwin_{kind}_{report.optimization_id}.{ext}").write_text(build(report), encoding="utf-8", newline="\n")
    print("written", OUT / "decision_summary.json", "and", len(EXPORTS), "exports")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
