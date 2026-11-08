"""Day 4 evidence generator: PaddyRice vs PaddyRiceGDD, three scenarios, sensitivities, reference cross-check.

    backend\\.venv\\Scripts\\python.exe backend\\scripts\\engine_experiments.py --weather data\\weather\\prey_veng_angkor_tret_2019_2023 --out docs\\evidence\\day04
Writes engine_experiments.json (+ a markdown summary). All numbers come from the adapter / contracts; nothing is typed in.
"""
from __future__ import annotations

import argparse
import json
import sys
from datetime import date
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src"))
from ricetwin.crop_engine import reference_check  # noqa: E402
from ricetwin.crop_engine.adapter import OspyAdapter  # noqa: E402
from ricetwin.crop_engine.scenarios import baseline_request, deltas_vs_baseline, make_scenario  # noqa: E402
from ricetwin.crop_engine.weather import load_weather_series  # noqa: E402


def brief(r) -> dict:
    s = r.summary
    return {"yield_dry_t_ha": s.dry_yield_t_ha, "yield_potential_t_ha": s.yield_potential_t_ha, "season_days": s.season_length_days, "harvest_date": s.harvest_date.isoformat(),
            "rain_mm": s.rain_mm, "irrigation_mm": s.irrigation_reported_mm, "et_mm": s.evapotranspiration_mm, "transpiration_mm": s.transpiration_mm,
            "soil_evaporation_mm": s.soil_evaporation_mm, "runoff_mm": s.runoff_mm, "deep_percolation_mm": s.deep_percolation_mm, "peak_biomass_g_m2": s.peak_biomass_g_m2,
            "phenology": s.phenology.model_dump(), "wb_max_abs_residual_mm": r.water_balance.max_abs_daily_residual_mm, "wb_closes": r.water_balance.closes_within_tolerance,
            "excess": {k: v for k, v in r.excess_water.model_dump().items() if k != "interpretation"}, "result_sha256": r.result_sha256}


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--weather", type=Path, required=True)
    ap.add_argument("--out", type=Path, required=True)
    a = ap.parse_args()
    a.out.mkdir(parents=True, exist_ok=True)
    w = load_weather_series(a.weather)
    eng = OspyAdapter()
    out: dict = {"engine": eng.metadata().model_dump(), "weather_series_sha256_full": w.series_sha256}

    # --- A. PaddyRice vs PaddyRiceGDD, identical everything else, plus the three scenarios for both
    out["scenarios"] = {}
    full: dict = {}
    for crop in ("PaddyRice", "PaddyRiceGDD"):
        req, wb = baseline_request(w, crop)
        res = {k: eng.run(*make_scenario(k, req, wb)) for k in ("normal", "drought", "excess_water")}
        full[crop] = res
        out["scenarios"][crop] = {"results": {k: brief(v) for k, v in res.items()}, "deltas_vs_normal": deltas_vs_baseline(res)}

    n_cd, n_gdd = full["PaddyRice"]["normal"], full["PaddyRiceGDD"]["normal"]

    def at_dap(r, d):
        i = r.daily.crop.days_after_planting.index(d)
        return {"canopy_cover": r.daily.crop.canopy_cover_fraction[i], "biomass_g_m2": r.daily.crop.biomass_g_m2[i], "root_depth_m": r.daily.crop.root_depth_m[i],
                "harvest_index": r.daily.crop.harvest_index[i], "ponded_mm": r.daily.water.ponded_water_mm[i], "soil_water_mm": r.daily.water.soil_water_mm[i]}

    common = min(n_cd.summary.season_length_days, n_gdd.summary.season_length_days)
    cd_cc, gdd_cc = np.array(n_cd.daily.crop.canopy_cover_fraction[:common]), np.array(n_gdd.daily.crop.canopy_cover_fraction[:common])
    out["cd_vs_gdd_normal"] = {
        "common_days": common, "canopy_rmse_fraction": float(np.sqrt(np.mean((cd_cc - gdd_cc) ** 2))), "canopy_max_abs_diff": float(np.abs(cd_cc - gdd_cc).max()),
        "snapshots_by_dap": {str(d): {"PaddyRice": at_dap(n_cd, d), "PaddyRiceGDD": at_dap(n_gdd, d)} for d in (10, 21, 40, 60, 75, 90, 100)},
        "configured_stage_lengths": {c: {k: full[c]["normal"].resolved.crop_parameters.get(k) for k in ("EmergenceCD", "MaxRootingCD", "SenescenceCD", "MaturityCD", "HIstartCD", "FloweringCD", "YldFormCD", "Emergence", "MaxRooting", "Senescence", "Maturity", "HIstart", "Flowering", "YldForm", "CGC", "CDC", "CGC_CD", "CDC_CD", "CalendarType")} for c in ("PaddyRice", "PaddyRiceGDD")},
        "gdd_accumulated_at_last_day": {"PaddyRice": n_cd.daily.crop.gdd_cumulative_c_day[-1], "PaddyRiceGDD": n_gdd.daily.crop.gdd_cumulative_c_day[-1]},
    }

    # --- B. season length of both crops in every non-flagged year (phenology sensitivity to temperature)
    years = {}
    for y in (2019, 2021, 2022, 2023):
        row = {}
        for crop in ("PaddyRice", "PaddyRiceGDD"):
            req, wb = baseline_request(w, crop, planting=date(y, 6, 15), end=date(y, 12, 31))
            r = eng.run(req, wb)
            row[crop] = {"days": r.summary.season_length_days, "yield": r.summary.dry_yield_t_ha, "rain_mm": r.summary.rain_mm, "gdd_total": r.daily.crop.gdd_cumulative_c_day[-1]}
        years[str(y)] = row
    out["years_normal_rainfed"] = years

    # --- C. sensitivity of the baseline to synthetic assumptions (PaddyRice)
    sens: dict = {"initial_ponding_mm": {}, "bund_height_mm": {}}
    for p in (0.0, 25.0, 40.0, 50.0, 100.0):
        r = eng.run(*baseline_request(w, "PaddyRice", initial_ponding_mm=p))
        sens["initial_ponding_mm"][str(p)] = {"yield": r.summary.dry_yield_t_ha, "peak_canopy": r.summary.phenology.peak_canopy_cover_fraction}
    for b in (50.0, 100.0, 150.0, 250.0):
        r = eng.run(*baseline_request(w, "PaddyRice", bund_mm=b, initial_ponding_mm=min(40.0, b)))
        sens["bund_height_mm"][str(b)] = {"yield": r.summary.dry_yield_t_ha, "runoff_mm": r.summary.runoff_mm, "deep_percolation_mm": r.summary.deep_percolation_mm, "max_ponded_mm": r.excess_water.max_ponded_depth_mm}
    out["sensitivity_paddyrice"] = sens

    # --- D. determinism
    r1 = eng.run(*make_scenario("normal", *baseline_request(w, "PaddyRice")))
    r2 = eng.run(*make_scenario("normal", *baseline_request(w, "PaddyRice")))
    out["determinism"] = {"hash_run1": r1.result_sha256, "hash_run2": r2.result_sha256, "identical": r1.result_sha256 == r2.result_sha256}

    # --- E. reference cross-check (package-shipped Windows AquaCrop 6.1 output)
    out["reference_cross_check"] = reference_check.compare()

    (a.out / "engine_experiments.json").write_text(json.dumps(out, indent=2, default=str) + "\n", encoding="utf-8")
    print(json.dumps({k: out[k] for k in ("determinism",)}, indent=2))
    for crop in out["scenarios"]:
        for k, v in out["scenarios"][crop]["results"].items():
            print(f"{crop:13s} {k:13s} yield {v['yield_dry_t_ha']:.3f} days {v['season_days']} rain {v['rain_mm']:.0f} ET {v['et_mm']:.0f} RO {v['runoff_mm']:.0f} DP {v['deep_percolation_mm']:.0f} wb {v['wb_max_abs_residual_mm']:.1e}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
