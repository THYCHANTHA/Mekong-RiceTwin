"""Build data/processed/cambodia_agriculture/ from the preserved NIS originals (never modified) and the source register.

    backend/.venv/Scripts/python.exe backend/scripts/ingest_cambodia_agriculture.py [--check]

Outputs (committed; derived published aggregate statistics with attribution, not the original files):
  cas_rice_reference_statistics.csv / .json   every Table 4.a rice record of CAS 2023 and CAS 2024 (national, zones, provinces), as published, with cell references
  quality_report.json                          every quality issue (missing values are reported, never filled)
  comparability_assessment.json                national / Prey Veng / season / basis comparisons with the simulated baseline, each labelled
--check rebuilds everything in memory and compares it with the committed files (fails if anything differs, e.g. a changed source file).
"""
from __future__ import annotations

import csv
import io
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "backend" / "src"))
from ricetwin.calibration.comparability import ModelOutput, Reference, assess  # noqa: E402
from ricetwin.calibration.ingest import ingest_cas_table_4a  # noqa: E402
from ricetwin.calibration.sources import load_register, verify_files  # noqa: E402
from ricetwin.crop_engine.adapter import OspyAdapter  # noqa: E402
from ricetwin.crop_engine.scenarios import baseline_request  # noqa: E402
from ricetwin.crop_engine.weather import load_weather_series  # noqa: E402

REF = ROOT / "data" / "reference" / "cambodia_agriculture"
OUT = ROOT / "data" / "processed" / "cambodia_agriculture"
WEATHER = ROOT / "data" / "weather" / "prey_veng_angkor_tret_2019_2023"
TABLES = (("nis_cas_2023", "CAS2023_TabPlan_Final_ENG.xlsx"), ("nis_cas_2024", "CAS_2024_Data_Tabulations.xlsx"))
CSV_COLUMNS = ["source_id", "geography", "geography_level", "rice_type", "season", "yield_basis", "moisture_basis", "reference_period_start", "reference_period_end",
               "area_planted_ha", "area_harvested_ha", "quantity_paddy_t", "yield_published_t_ha", "yield_from_quantity_t_ha", "table", "cell_reference", "source_file", "source_file_sha256"]


def build() -> dict[str, str]:
    sources = {s.source_id: s for s in load_register(REF / "SOURCES.json")}
    for sid, _ in TABLES:
        problems = verify_files(sources[sid], REF / "raw")
        if problems:
            raise SystemExit("source files not verified: " + "; ".join(problems))
    results = [ingest_cas_table_4a(REF / "raw" / f, sources[sid]) for sid, f in TABLES]
    records = [r for res in results for r in res.records]
    buf = io.StringIO()
    w = csv.writer(buf, lineterminator="\n")
    for line in ("# Derived from official NIS/MAFF Cambodia Agriculture Survey tabulations (Table 4.a). Values AS PUBLISHED; missing cells left empty (never filled).",
                 "# yield_basis paddy_as_reported: self-reported harvested paddy; moisture basis NOT STATED by the source; all seasons of the 12-month reference period.",
                 "# NOT field observations; NOT usable for calibration (Level 1/2 evidence). Attribution: NIS, Ministry of Planning, and MAFF, Cambodia Agriculture Survey 2023 and 2024."):
        buf.write(line + "\n")
    w.writerow(CSV_COLUMNS)
    for r in records:
        d = json.loads(r.model_dump_json())
        w.writerow(["" if d[c] is None else d[c] for c in CSV_COLUMNS])
    stats_json = {"description": "Rice reference statistics (CAS Table 4.a) as published", "records": [json.loads(r.model_dump_json()) for r in records]}
    quality = {"tables": [{"source_id": res.source_id, "source_file": res.source_file, "source_file_sha256": res.source_file_sha256, "table_title": res.table_title,
                           "issue_counts": _counts(res.issues), "issues": [json.loads(i.model_dump_json()) for i in res.issues]} for res in results]}
    # the simulated value being assessed: the documented Day 4 baseline, executed now (deterministic) and identified by its hash
    req, w_ = baseline_request(load_weather_series(WEATHER))
    res = OspyAdapter().run(req, w_)
    model = ModelOutput(description=f"RiceTwin baseline DryYield (AquaCrop-OSPy {res.engine.version} PaddyRice, Prey Veng point, planting {req.crop.planting_date}, 2021 weather; "
                                    f"result {res.result_sha256[:16]}...)", value_t_ha=res.summary.dry_yield_t_ha, geography="Prey Veng / Svay Antor / Angkor Tret", weather_year=2021)
    by = {(r.source_id, r.geography, r.rice_type): r for r in records}
    refs = []
    for sid, period in (("nis_cas_2024", "2023-07..2024-06 (title says 2022-07..2023-06)"), ("nis_cas_2023", "2022-07..2023-06")):
        for geo, level in (("Cambodia", "country"), ("Prey Veng", "province")):
            for rice in ("non_aromatic_paddy", "aromatic_paddy"):
                r = by[(sid, geo, rice)]
                refs.append(Reference(reference_id=f"{sid}_{geo.lower().replace(' ', '_')}_{rice}", source_id=sid, description=f"CAS {sid[-4:]} {geo} {rice.replace('_', ' ')}, Table 4.a",
                                      value_t_ha=r.yield_published_t_ha, rice_type=rice, season="agricultural_year_all_seasons", yield_basis="paddy_as_reported", moisture_pct=None,
                                      geography=geo, geography_level=level, period=period, statistic_type="official_survey_self_reported"))
    refs += [
        Reference(reference_id="nis_cac_2023_cambodia_non_aromatic", source_id="nis_cac_2023", description="Census of Agriculture 2023, Table 4.1, non-aromatic rice", value_t_ha=3.4,
                  rice_type="non_aromatic_paddy", season="agricultural_year_all_seasons", yield_basis="paddy_as_reported", moisture_pct=None, geography="Cambodia", geography_level="country",
                  period="2022-04..2023-03", statistic_type="official_census_self_reported"),
        Reference(reference_id="nis_cac_2023_cambodia_aromatic", source_id="nis_cac_2023", description="Census of Agriculture 2023, Table 4.1, aromatic rice", value_t_ha=3.0,
                  rice_type="aromatic_paddy", season="agricultural_year_all_seasons", yield_basis="paddy_as_reported", moisture_pct=None, geography="Cambodia", geography_level="country",
                  period="2022-04..2023-03", statistic_type="official_census_self_reported"),
        Reference(reference_id="usda_gain_wet_season_my2024_25", source_id="usda_fas_gain_cb2025_0006", description="USDA FAS GAIN CB2025-0006 Table 1, wet season, MY 2024/25, rough basis",
                  value_t_ha=3.40, rice_type="all_rice", season="wet_season", yield_basis="paddy_rough_rice", moisture_pct=None, geography="Cambodia", geography_level="country",
                  period="2025 wet season (MY 2024/25)", statistic_type="secondary_estimate"),
        Reference(reference_id="usda_gain_dry_season_my2024_25", source_id="usda_fas_gain_cb2025_0006", description="USDA FAS GAIN CB2025-0006 Table 1, dry season, MY 2024/25, rough basis",
                  value_t_ha=4.30, rice_type="all_rice", season="dry_season", yield_basis="paddy_rough_rice", moisture_pct=None, geography="Cambodia", geography_level="country",
                  period="2024-25 dry season (MY 2024/25)", statistic_type="secondary_estimate"),
        Reference(reference_id="usda_gain_milled_production", source_id="usda_fas_gain_cb2025_0006", description="USDA PSD milled production (not a yield; milled basis)", value_t_ha=None,
                  rice_type="all_rice", season="agricultural_year_all_seasons", yield_basis="milled_rice", moisture_pct=None, geography="Cambodia", geography_level="country",
                  period="MY 2024/25", statistic_type="secondary_estimate"),
    ]
    assessments = [json.loads(assess(r, model).model_dump_json()) for r in refs]
    comp = {"model": json.loads(model.model_dump_json()), "model_result_sha256": res.result_sha256, "model_fresh_yield_engine_t_ha": res.summary.fresh_yield_t_ha,
            "model_fresh_yield_note": "Engine FreshYield = DryYield / (YldWC/100) with YldWC = 90 for PaddyRice, i.e. grain at 10 % moisture by the engine's own formula.",
            "screening_moisture_range_pct": [12.0, 14.0], "assessments": assessments}
    return {
        "cas_rice_reference_statistics.csv": buf.getvalue(),
        "cas_rice_reference_statistics.json": json.dumps(stats_json, indent=1) + "\n",
        "quality_report.json": json.dumps(quality, indent=1) + "\n",
        "comparability_assessment.json": json.dumps(comp, indent=1) + "\n",
    }


def _counts(issues) -> dict[str, int]:
    out: dict[str, int] = {}
    for i in issues:
        k = f"{i.severity}:{i.code}"
        out[k] = out.get(k, 0) + 1
    return dict(sorted(out.items()))


if __name__ == "__main__":
    files = build()
    if "--check" in sys.argv:
        bad = [n for n, t in files.items() if not (OUT / n).exists() or (OUT / n).read_text(encoding="utf-8") != t]
        print("processed agriculture data match a fresh build:", not bad, bad)
        raise SystemExit(1 if bad else 0)
    OUT.mkdir(parents=True, exist_ok=True)
    for n, t in files.items():
        (OUT / n).write_text(t, encoding="utf-8", newline="\n")
        print("written", OUT / n)
