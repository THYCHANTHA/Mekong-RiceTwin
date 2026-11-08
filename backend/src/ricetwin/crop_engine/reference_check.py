"""Cross-check of AquaCrop-OSPy against the Windows AquaCrop 6.1 paddy-rice output that the package itself ships
(`aquacrop/data/paddyrice_hyderabad_windows.OUT` + `hyderabad_climate.txt`). The data are READ from the installed package at run
time; nothing from it is copied into this repository.

What this is: a plausibility cross-check of the engine's water and crop machinery under a configuration found by search
(bunds 0.20 m, field-capacity start). What it is NOT: a validation. The reference's own inputs (crop file, management) are not
published with the package: its cycle lengths (92-102 days) match neither built-in rice crop, so season length cannot agree.
"""
from __future__ import annotations

from importlib import resources
from pathlib import Path

import numpy as np

COLUMNS = ("RunNr Day1 Month1 Year1 Rain ETo GD CO2 Irri Infilt Runoff Drain Upflow E EEx Tr TrW TrTrx SaltIn SaltOut SaltUp SaltProf Cycle SaltStr "
           "FertStr WeedStr TempStr ExpStr StoStr BioMass Brelative HI Yield WPet DayN MonthN YearN").split()
BUND_M = 0.20
INITIAL_STATE = "FC"
PLANTING_MM_DD = "08/01"


def data_dir() -> Path:
    return Path(str(resources.files("aquacrop").joinpath("data")))


def read_windows_reference() -> list[dict]:
    rows = []
    for line in (data_dir() / "paddyrice_hyderabad_windows.OUT").read_text(encoding="latin1").splitlines():
        t = line.split()
        if len(t) == len(COLUMNS) and t[0].isdigit():
            rows.append(dict(zip(COLUMNS, (float(x) for x in t))))
    return rows


def run_ospy_seasons(crop_name: str = "PaddyRice") -> list[dict]:
    import pandas as pd
    from aquacrop import AquaCropModel, Crop, FieldMngt, InitialWaterContent, IrrigationManagement, Soil

    c = pd.read_csv(data_dir() / "hyderabad_climate.txt", sep=r"\s+")
    c.columns = ["Day", "Month", "Year", "MinTemp", "MaxTemp", "Precipitation", "ReferenceET"]
    c["Date"] = pd.to_datetime(c[["Year", "Month", "Day"]])
    c = c.drop(columns=["Day", "Month", "Year"])
    c["ReferenceET"] = c["ReferenceET"].clip(lower=0.1)  # what the package's own prepare_weather does
    out = []
    for year in range(2000, 2011):
        w = c[(c.Date >= f"{year}-01-01") & (c.Date <= f"{year + 1}-12-31")]
        fm = FieldMngt(bunds=True, z_bund=BUND_M, bund_water=0)
        m = AquaCropModel(f"{year}/08/01", f"{year}/12/31", w.copy(), Soil("Paddy"), Crop(crop_name, planting_date=PLANTING_MM_DD),
                          InitialWaterContent(wc_type="Prop", method="Layer", depth_layer=[1, 2], value=[INITIAL_STATE, INITIAL_STATE]),
                          irrigation_management=IrrigationManagement(irrigation_method=0), field_management=fm, fallow_field_management=fm)
        m.run_model(till_termination=True)
        fs, fl = m.get_simulation_results(), m.get_water_flux()
        n = int(fs["Harvest Date (Step)"].iloc[0]) + 1
        out.append({"year": year, "yield_t_ha": float(fs["Dry yield (tonne/ha)"].iloc[0]), "days": n, "runoff_mm": float(fl.Runoff.iloc[:n].sum()),
                    "drainage_mm": float(fl.DeepPerc.iloc[:n].sum()), "transpiration_mm": float(fl.Tr.iloc[:n].sum()), "soil_evaporation_mm": float(fl.Es.iloc[:n].sum())})
    return out


def compare() -> dict:
    ref = read_windows_reference()
    ours = run_ospy_seasons()
    rows = []
    for r, o in zip(ref, ours):
        rows.append({"year": o["year"], "yield_ospy": o["yield_t_ha"], "yield_windows": r["Yield"], "yield_diff_pct": 100.0 * (o["yield_t_ha"] / r["Yield"] - 1.0),
                     "days_ospy": o["days"], "days_windows": r["Cycle"], "runoff_ospy": o["runoff_mm"], "runoff_windows": r["Runoff"],
                     "drain_ospy": o["drainage_mm"], "drain_windows": r["Drain"], "tr_ospy": o["transpiration_mm"], "tr_windows": r["Tr"],
                     "e_ospy": o["soil_evaporation_mm"], "e_windows": r["E"]})
    yd = np.array([x["yield_diff_pct"] for x in rows])
    return {
        "reference": "aquacrop/data/paddyrice_hyderabad_windows.OUT (AquaCrop 6.1, May 2018, created 04/02/2020)", "n_seasons": len(rows), "rows": rows,
        "yield_diff_pct_mean": float(yd.mean()), "yield_diff_pct_mean_abs": float(np.abs(yd).mean()), "yield_diff_pct_max_abs": float(np.abs(yd).max()),
        "runoff_max_abs_diff_mm": float(max(abs(x["runoff_ospy"] - x["runoff_windows"]) for x in rows)),
        "drain_max_abs_diff_mm": float(max(abs(x["drain_ospy"] - x["drain_windows"]) for x in rows)),
        "predeclared_yield_criteria": {"mean_abs_pct_le": 2.0, "max_abs_pct_le": 5.0},
        "predeclared_yield_criteria_met": bool(np.abs(yd).mean() <= 2.0 and np.abs(yd).max() <= 5.0),
        "configuration": {"crop": "PaddyRice", "soil": "Paddy", "bund_m": BUND_M, "initial_water": INITIAL_STATE, "planting": PLANTING_MM_DD, "irrigation": "none",
                          "how_found": "searched bunds x bund height x initial water on season 1 only, then applied unchanged to all 11 seasons"},
    }
