"""Export the JSON Schemas the front end validates against (single source of truth = the Pydantic models).

  frontend/src/contracts/simulation_result.schema.json     the crop-engine SimulationResult (Day 6, unchanged)
  frontend/src/contracts/simulation_api.schema.json        the simulation API: {envelope, sources} (Day 7; the envelope embeds SimulationResult)
  frontend/src/contracts/simulation_comparison.schema.json the scenario comparison report (Day 8; embeds SimulationResult and SimulationProvenance)
  frontend/src/contracts/decision_report.schema.json       the decision-lab optimization report (Day 9; embeds the request, strategies, SimulationResult)
  frontend/src/contracts/decision_evaluation.schema.json   one strategy evaluated in full (Day 9)
  frontend/src/contracts/decision_capabilities.schema.json supported / unsupported irrigation methods, limits and challenge configurations (Day 9)

    python backend/scripts/export_contract_schema.py [--check]
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "backend" / "src"))
from ricetwin.api.simulation_models import ErrorResponse, SimulationEnvelope, SourcesResponse  # noqa: E402
from ricetwin.crop_engine.models import SimulationResult  # noqa: E402
from ricetwin.decision.models import DecisionCapabilities, OptimizationReport, StrategyEvaluation  # noqa: E402
from ricetwin.scenarios.models import ComparisonReport  # noqa: E402

OUT_DIR = ROOT / "frontend" / "src" / "contracts"


def dump(schema: dict) -> str:
    return json.dumps(schema, indent=1, sort_keys=True) + "\n"


def targets() -> dict[Path, str]:
    return {
        OUT_DIR / "simulation_result.schema.json": dump(SimulationResult.model_json_schema(mode="serialization")),
        OUT_DIR / "simulation_envelope.schema.json": dump(SimulationEnvelope.model_json_schema(mode="serialization")),
        OUT_DIR / "simulation_sources.schema.json": dump(SourcesResponse.model_json_schema(mode="serialization")),
        OUT_DIR / "simulation_error.schema.json": dump(ErrorResponse.model_json_schema(mode="serialization")),
        OUT_DIR / "simulation_comparison.schema.json": dump(ComparisonReport.model_json_schema(mode="serialization")),
        OUT_DIR / "decision_report.schema.json": dump(OptimizationReport.model_json_schema(mode="serialization")),
        OUT_DIR / "decision_evaluation.schema.json": dump(StrategyEvaluation.model_json_schema(mode="serialization")),
        OUT_DIR / "decision_capabilities.schema.json": dump(DecisionCapabilities.model_json_schema(mode="serialization")),
    }


if __name__ == "__main__":
    t = targets()
    if "--check" in sys.argv:
        ok = all(p.exists() and p.read_text(encoding="utf-8") == text for p, text in t.items())
        print("schemas match models:", ok)
        raise SystemExit(0 if ok else 1)
    for p, text in t.items():
        p.write_text(text, encoding="utf-8", newline="\n")
        print("written", p)
