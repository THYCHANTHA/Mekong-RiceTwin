"""Test helper: drive AquaCrop-OSPy DIRECTLY (no RiceTwin adapter) and account water from its raw DataFrames.

Used by the scientific tests so that water-balance closure is checked independently of the adapter's own derived fields.
"""
from __future__ import annotations

from datetime import date

import numpy as np
import pandas as pd

ORDER = ["MinTemp", "MaxTemp", "Precipitation", "ReferenceET", "Date"]


def weather_df(w, start: date, end: date, rain_windows=()):
    """rain_windows: iterable of (first_date, last_date, factor)."""
    i = (start - w.dates[0]).days
    j = (end - w.dates[0]).days + 1
    rain = np.array(w.rain_mm[i:j], dtype=float)
    dates = w.dates[i:j]
    for a, b, f in rain_windows:
        for k, d in enumerate(dates):
            if a <= d <= b:
                rain[k] *= f
    return pd.DataFrame({"MinTemp": w.tmin_c[i:j], "MaxTemp": w.tmax_c[i:j], "Precipitation": rain, "ReferenceET": w.eto_mm[i:j],
                         "Date": pd.to_datetime([d.isoformat() for d in dates])})[ORDER]


def run_raw(w, *, crop="PaddyRice", planting=date(2021, 6, 15), end=date(2021, 12, 31), bunds=True, bund_mm=150.0, ponding_mm=0.0, irrigation=None,
            soil_kwargs=None, rain_windows=(), iwc=("SAT", "SAT")):
    from aquacrop import AquaCropModel, Crop, FieldMngt, InitialWaterContent, IrrigationManagement, Soil

    df = weather_df(w, planting, end, rain_windows)
    fm = lambda: FieldMngt(bunds=bunds, z_bund=(bund_mm / 1000.0) if bunds else 0, bund_water=ponding_mm)  # noqa: E731
    m = AquaCropModel(planting.strftime("%Y/%m/%d"), end.strftime("%Y/%m/%d"), df.copy(), Soil("Paddy", **(soil_kwargs or {})),
                      Crop(crop, planting_date=f"{planting.month:02d}/{planting.day:02d}"),
                      InitialWaterContent(wc_type="Prop", method="Layer", depth_layer=[1, 2], value=list(iwc)),
                      irrigation_management=irrigation or IrrigationManagement(irrigation_method=0), field_management=fm(), fallow_field_management=fm())
    m.run_model(till_termination=True)
    return m, df


def raw_balance(m, df, *, ponding_mm=0.0, bunds=True, iwc=("SAT", "SAT")):
    """Daily residual (mm) of  dS - (P + Irr_eff + CR + GwIn - Runoff - DeepPerc - TileDrain - Es - Tr),  from the raw getters."""
    fs = m.get_simulation_results()
    n = int(fs["Harvest Date (Step)"].iloc[0]) + 1
    fl, ws = m.get_water_flux().iloc[:n], m.get_water_storage().iloc[:n]
    prof = m.soil.profile
    dz = prof["dz"].to_numpy()
    th = ws[[c for c in ws.columns if c.startswith("th")]].to_numpy()
    s = (th * dz[None, :] * 1000).sum(axis=1) + fl["surface_storage"].to_numpy()
    col = {"SAT": "th_s", "FC": "th_fc", "WP": "th_wp"}
    layer = prof["Layer"].to_numpy(dtype=int)
    th0 = np.array([prof[col[iwc[layer[i] - 1]]].iloc[i] for i in range(len(dz))])
    s0 = (th0 * dz * 1000).sum() + (ponding_mm if bunds else 0.0)
    ds = np.diff(np.concatenate([[s0], s]))
    rain = df["Precipitation"].to_numpy()[:n]
    irr = m.irrigation_management
    eff = 1.0 if irr.irrigation_method == 4 else irr.AppEff / 100.0
    inp = rain + fl["IrrDay"].to_numpy() * eff + fl["CR"].to_numpy() + fl["GwIn"].to_numpy()
    out = fl["Runoff"].to_numpy() + fl["DeepPerc"].to_numpy() + fl["TileDrain"].to_numpy() + fl["Es"].to_numpy() + fl["Tr"].to_numpy()
    return {"residual": inp - out - ds, "n": n, "flux": fl, "rain": rain, "dS": ds, "inp": inp, "out": out, "yield": float(fs["Dry yield (tonne/ha)"].iloc[0])}
