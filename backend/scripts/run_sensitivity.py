"""Run the Day 10 crop-parameter sensitivity experiment (NOT a calibration) and write docs/evidence/day10/sensitivity_report.json and sensitivity_summary.csv.

    backend/.venv/Scripts/python.exe backend/scripts/run_sensitivity.py [--lhs 8]

The baseline must reproduce the registered Day 4/7 baseline result hash (read from the recorded API response used by the front-end tests) or the run stops.
"""
from __future__ import annotations

import csv
import io
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "backend" / "src"))
from ricetwin.calibration import sensitivity  # noqa: E402
from ricetwin.crop_engine.scenarios import baseline_request  # noqa: E402
from ricetwin.crop_engine.weather import load_weather_series  # noqa: E402

OUT = ROOT / "docs" / "evidence" / "day10"
REGISTERED = json.loads((ROOT / "frontend" / "src" / "test-data" / "ospy_normal_2021_envelope.json").read_text(encoding="utf-8"))["result"]["result_sha256"]


def main() -> int:
    n = int(sys.argv[sys.argv.index("--lhs") + 1]) if "--lhs" in sys.argv else 8
    req, w = baseline_request(load_weather_series(ROOT / "data" / "weather" / "prey_veng_angkor_tret_2019_2023"))
    r = sensitivity.run(req, w, expected_baseline_sha256=REGISTERED, lhs_samples=n)
    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / "sensitivity_report.json").write_text(r.model_dump_json(indent=1) + "\n", encoding="utf-8", newline="\n")
    buf = io.StringIO()
    w_ = csv.writer(buf, lineterminator="\n")
    buf.write(f"# {r.title}\n# report_sha256 {r.report_sha256}; engine {r.engine_name} {r.engine_version}; baseline result {r.baseline_result_sha256}; weather {r.weather_series_sha256}\n")
    for s in r.statements:
        buf.write(f"# {s}\n")
    w_.writerow(["experiment_id", "design", "status", "parameter_changes", "dry_yield_t_ha", "biomass_at_harvest_g_m2", "season_length_days", "evapotranspiration_mm",
                 "rel_change_dry_yield", "normalized_sensitivity_dry_yield", "configuration_sha256", "result_sha256", "reason"])
    for e in r.experiments:
        o = e.outputs
        w_.writerow([e.experiment_id, e.design, e.status, json.dumps(e.parameter_changes, sort_keys=True), o.dry_yield_t_ha if o else "", o.biomass_at_harvest_g_m2 if o else "",
                     o.season_length_days if o else "", o.evapotranspiration_mm if o else "", (e.relative_change_vs_baseline or {}).get("dry_yield_t_ha", ""),
                     (e.normalized_sensitivity or {}).get("dry_yield_t_ha", ""), e.configuration_sha256, e.result_sha256 or "", e.reason or ""])
    (OUT / "sensitivity_summary.csv").write_text(buf.getvalue(), encoding="utf-8", newline="\n")
    print("report", r.report_sha256, "baseline", r.baseline_result_sha256, "experiments", len(r.experiments), "ranking", r.ranking_by_abs_yield_sensitivity)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
