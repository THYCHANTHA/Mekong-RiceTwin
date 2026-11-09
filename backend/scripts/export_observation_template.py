"""Write (or --check) data/templates/field_observations/: the JSON Schema of the field-observation contract and a BLANK template.

    backend/.venv/Scripts/python.exe backend/scripts/export_observation_template.py [--check]

The template contains NO measurement: every value is null and every field states its unit and meaning. It must be filled from real field work only.
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "backend" / "src"))
from ricetwin.calibration.observations import OBSERVATION_SCHEMA_VERSION, FieldSeasonObservation  # noqa: E402

OUT = ROOT / "data" / "templates" / "field_observations"


def blank(schema: dict, node: dict, depth: int = 0):
    """A blank instance: objects -> their properties, arrays -> one blank item, scalars -> null. Never a value."""
    if "$ref" in node:
        return blank(schema, schema["$defs"][node["$ref"].split("/")[-1]], depth)
    if "anyOf" in node:
        for alt in node["anyOf"]:
            if alt.get("type") != "null":
                return blank(schema, alt, depth)
        return None
    if node.get("type") == "object" or "properties" in node:
        return {k: blank(schema, v, depth + 1) for k, v in node.get("properties", {}).items()}
    if node.get("type") == "array" and "items" in node:
        return [blank(schema, node["items"], depth + 1)]
    return None


def build() -> dict[str, str]:
    schema = FieldSeasonObservation.model_json_schema()
    template = {
        "_TEMPLATE": "BLANK FIELD-OBSERVATION TEMPLATE - contains no data. Fill only with real, measured or recorded field information. Do not invent values.",
        "_privacy": "Use pseudonymous ids (e.g. FLD-0001). No names, phone numbers or national ids. Coordinates are PROTECTED: never publish or commit them.",
        "_units": "Units are part of every field name (mm, ha, m2, kg, pct, c, m_s, mj_m2_day, g_m2, cm, m3_m3). Dates: ISO 8601 (YYYY-MM-DD).",
        "_required_for_yield": "harvest.paddy_grain_weight_kg AND harvest.moisture_pct AND harvest.harvested_area_m2 (a paddy weight without moisture is rejected).",
        "_schema_version": OBSERVATION_SCHEMA_VERSION,
        "record": blank(schema, schema),
    }
    harvest_csv = ("observation_id,farm_pseudonym,field_id,season_id,province,district,commune,rice_type,variety,planting_method,planting_date,transplanting_date,harvest_date,"
                   "harvested_area_m2,paddy_grain_weight_kg,moisture_pct,moisture_method,measurement_method,crop_cut_sample_count,observer_pseudonym,verification_status\n")
    return {
        "field_observation.schema.json": json.dumps(schema, indent=1, sort_keys=True) + "\n",
        "field_observation_template.json": json.dumps(template, indent=1) + "\n",
        "harvest_sheet_template.csv": harvest_csv,
    }


if __name__ == "__main__":
    files = build()
    if "--check" in sys.argv:
        bad = [n for n, t in files.items() if not (OUT / n).exists() or (OUT / n).read_text(encoding="utf-8") != t]
        print("observation template matches the contract:", not bad, bad)
        raise SystemExit(1 if bad else 0)
    OUT.mkdir(parents=True, exist_ok=True)
    for n, t in files.items():
        (OUT / n).write_text(t, encoding="utf-8", newline="\n")
        print("written", OUT / n)
