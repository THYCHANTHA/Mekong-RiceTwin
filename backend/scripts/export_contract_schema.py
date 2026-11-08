"""Export the JSON Schema of the SimulationResult contract for the front end (single source of truth = the Pydantic models).

    python backend/scripts/export_contract_schema.py [--check]
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "backend" / "src"))
from ricetwin.crop_engine.models import SimulationResult  # noqa: E402

OUT = ROOT / "frontend" / "src" / "contracts" / "simulation_result.schema.json"


def text() -> str:
    return json.dumps(SimulationResult.model_json_schema(mode="serialization"), indent=1, sort_keys=True) + "\n"


if __name__ == "__main__":
    if "--check" in sys.argv:
        ok = OUT.exists() and OUT.read_text(encoding="utf-8") == text()
        print("schema matches models:", ok)
        raise SystemExit(0 if ok else 1)
    OUT.write_text(text(), encoding="utf-8", newline="\n")
    print("written", OUT)
