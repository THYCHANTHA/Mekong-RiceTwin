"""Write the real scenario-comparison outputs of the local scientific run as EVIDENCE (Day 8):

  docs/evidence/day08/exports/            the four downloadable exports exactly as the API serves them
  docs/evidence/day08/scenario_summary.json   per scenario: ids, hashes, configuration facts and the metrics

They contain only numbers and configuration produced by running the pip-installed AquaCrop-OSPy locally; no source code of any dependency.

    python backend/scripts/export_scenario_evidence.py
"""
from __future__ import annotations

import json
import sys
import warnings
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "backend" / "src"))
warnings.filterwarnings("ignore")
from fastapi.testclient import TestClient  # noqa: E402

from ricetwin.api.app import create_app  # noqa: E402
from ricetwin.scenarios.exports import EXPORTS  # noqa: E402

OUT = ROOT / "docs" / "evidence" / "day08"


def main() -> int:
    client = TestClient(create_app(), client=("127.0.0.1", 50000), base_url="http://127.0.0.1:8000")
    (OUT / "exports").mkdir(parents=True, exist_ok=True)
    report = client.post("/api/comparisons", json={})
    report.raise_for_status()
    rep = report.json()
    for kind in EXPORTS:
        r = client.post(f"/api/comparisons/export/{kind}", json={})
        r.raise_for_status()
        name = r.headers["content-disposition"].split('filename="')[1].rstrip('"')
        (OUT / "exports" / name).write_bytes(r.content)
        print("wrote", name, len(r.content) // 1024, "KB")
    summary = {
        "comparison_id": rep["comparison_id"],
        "report_sha256": rep["report_sha256"],
        "manifest_sha256": rep["manifest"]["manifest_sha256"],
        "engine": f'{rep["manifest"]["engine_name"]} {rep["manifest"]["engine_version"]}',
        "model_status": "PROVISIONAL",
        "statements": rep["statements"],
        "economics_inputs": rep["economics_inputs"],
        "economics_inputs_are_defaults": rep["economics_inputs_are_defaults"],
        "scenarios": [
            {
                "scenario_id": o["manifest"]["scenario_id"], "name": o["manifest"]["name"], "kind": o["manifest"]["kind"], "simulation_id": o["simulation_id"],
                "rainfall_transformation": o["manifest"]["rainfall_transformation"]["description"],
                "transformation_first_date": o["manifest"]["transformation_first_date"], "transformation_last_date": o["manifest"]["transformation_last_date"],
                "planting_date": o["manifest"]["planting_date"], "simulation_start": o["manifest"]["simulation_start"], "simulation_end": o["manifest"]["simulation_end"],
                "last_simulated_date": o["result"]["summary"]["last_simulated_date"],
                "original_weather_sha256": o["manifest"]["original_weather_sha256"], "transformed_weather_sha256": o["manifest"]["transformed_weather_sha256"],
                "input_sha256": o["manifest"]["input_sha256"], "result_sha256": o["manifest"]["result_sha256"], "cache_key": o["manifest"]["cache_key"],
                "metrics": {m["id"]: {"value": m["value"], "unit": m["unit"], "available": m["available"], "unavailable_reason": m["unavailable_reason"]} for m in o["metrics"]},
                "deltas_vs_normal": {d["id"]: {"absolute": d["absolute"], "percent": d["percent"], "reason": d["percent_unavailable_reason"]} for d in o["deltas_vs_normal"]},
                "economics": {k: o["economics"][k] for k in ("harvest_quantity_kg", "gross_revenue_usd", "total_cost_usd", "profit_usd", "profit_per_ha_usd", "break_even_price_per_kg_usd")},
            }
            for o in rep["outcomes"]
        ],
    }
    (OUT / "scenario_summary.json").write_text(json.dumps(summary, indent=2) + "\n", encoding="utf-8", newline="\n")
    print("wrote scenario_summary.json", summary["comparison_id"])
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
