"""Water-balance closure of AquaCrop-OSPy 3.1.0, demonstrated independently of the adapter, then through the adapter's contract.

    dS(soil + ponding) = P + Irr_to_field + CR + GwIn - Runoff - DeepPerc - TileDrain - Es - Tr      (infiltration is internal)

Tolerance 1e-9 mm per day (float64 round-off is ~1e-13 mm at these magnitudes; see ricetwin.crop_engine.water_balance).
The tolerance is a property of arithmetic precision and was never adjusted to obtain a pass.
"""
from datetime import date

import numpy as np
import pandas as pd
import pytest
from raw_ospy import raw_balance, run_raw

from ricetwin.crop_engine import water_balance as wbmod

TOL = wbmod.TOLERANCE_MM
P = date(2021, 6, 15)
SCHEDULE = pd.DataFrame({"Date": pd.to_datetime(["2021-06-20", "2021-07-05", "2021-07-20"]), "Depth": [40.0, 40.0, 40.0]})


def irr(**kw):
    from aquacrop import IrrigationManagement

    return IrrigationManagement(**kw)


# name -> kwargs for run_raw. Together they cover ordinary days, heavy-rain days, irrigation events (several methods/efficiencies),
# bund overtopping, no-bund runoff, tile drainage, both crop variants, drought and doubled rain, different years.
CONFIGS = {
    "rainfed_bund150": dict(),
    "rainfed_bund50": dict(bund_mm=50.0),
    "rainfed_bund250": dict(bund_mm=250.0),
    "no_bunds_curve_number_runoff": dict(bunds=False),
    "initial_ponding_50": dict(ponding_mm=50.0),
    "initial_fc": dict(iwc=("FC", "FC")),
    "initial_wp_dry_start": dict(iwc=("WP", "WP")),
    "schedule_3x40_eff100": dict(irrigation=lambda: irr(irrigation_method=3, Schedule=SCHEDULE, MaxIrr=100)),
    "schedule_3x40_eff70": dict(irrigation=lambda: irr(irrigation_method=3, Schedule=SCHEDULE, MaxIrr=100, AppEff=70)),
    "constant_20_mm_per_day": dict(irrigation=lambda: irr(irrigation_method=5, depth=20, MaxIrr=100)),
    "soil_moisture_threshold": dict(irrigation=lambda: irr(irrigation_method=1, SMT=[100] * 4, MaxIrr=25)),
    "net_irrigation_eff100": dict(irrigation=lambda: irr(irrigation_method=4)),
    "net_irrigation_eff70": dict(irrigation=lambda: irr(irrigation_method=4, AppEff=70)),
    "tile_drainage": dict(soil_kwargs=dict(tile_drainage=True, drain_depth=0.3, drain_coeff=0.5)),
    "paddyrice_gdd": dict(crop="PaddyRiceGDD"),
    "drought_window": dict(rain_windows=[(date(2021, 7, 14), date(2021, 8, 28), 0.0)]),
    "rain_x2": dict(rain_windows=[(date(2021, 6, 15), date(2021, 12, 31), 2.0)]),
    "year_2019": dict(planting=date(2019, 6, 15), end=date(2019, 12, 31)),
    "year_2022": dict(planting=date(2022, 6, 15), end=date(2022, 12, 31)),
    "year_2023": dict(planting=date(2023, 6, 15), end=date(2023, 12, 31)),
}


def run_config(w, name):
    kw = dict(CONFIGS[name])
    if callable(kw.get("irrigation")):
        kw["irrigation"] = kw["irrigation"]()
    m, df = run_raw(w, **kw)
    return m, df, raw_balance(m, df, ponding_mm=kw.get("ponding_mm", 0.0), bunds=kw.get("bunds", True), iwc=kw.get("iwc", ("SAT", "SAT")))


@pytest.fixture(scope="module")
def runs(weather_full):
    return {name: run_config(weather_full, name) for name in CONFIGS}


@pytest.mark.parametrize("name", list(CONFIGS))
def test_water_balance_closes_every_day_in_every_configuration(runs, name):
    res = runs[name][2]["residual"]
    assert np.isfinite(res).all()
    assert np.abs(res).max() <= TOL, f"{name}: max |residual| = {np.abs(res).max():.3e} mm on day index {int(np.abs(res).argmax())}"


def test_the_test_set_really_exercises_the_required_day_types(runs):
    """Closure on ordinary days, rainfall events, irrigation events and drainage - with counts, so the claim cannot be vacuous."""
    ordinary = rain_events = overtopping = irr_days = tile_days = total_days = 0
    for name, (_, _, b) in runs.items():
        fl, rain = b["flux"], b["rain"]
        res = np.abs(b["residual"])
        mask_ord = (rain < 1.0) & (fl["IrrDay"].to_numpy() == 0)
        mask_rain = rain >= 20.0
        mask_over = fl["Runoff"].to_numpy() > 0
        mask_irr = fl["IrrDay"].to_numpy() > 0
        mask_tile = fl["TileDrain"].to_numpy() > 0
        for mask in (mask_ord, mask_rain, mask_over, mask_irr, mask_tile):
            if mask.any():
                assert res[mask].max() <= TOL
        ordinary += int(mask_ord.sum()); rain_events += int(mask_rain.sum()); overtopping += int(mask_over.sum()); irr_days += int(mask_irr.sum()); tile_days += int(mask_tile.sum())
        total_days += int(len(res))
    # coverage floors (observed on Day 4: 467 ordinary, 266 heavy-rain (>=20 mm), 441 bund-overtopping/runoff, 147 irrigation, 104 tile-drain days of 2076)
    assert ordinary >= 400 and rain_events >= 200 and overtopping >= 400 and irr_days >= 100 and tile_days >= 100 and total_days >= 2000


def test_every_process_term_is_active_somewhere(runs):
    """Each balance term is non-zero in at least one run, except capillary rise / groundwater inflow (no water table configured)."""
    totals = {k: 0.0 for k in ("IrrDay", "Runoff", "DeepPerc", "TileDrain", "Es", "Tr", "CR", "GwIn", "surface_storage")}
    for _, _, b in runs.values():
        for k in totals:
            totals[k] += float(np.abs(b["flux"][k].to_numpy()).sum())
    assert all(totals[k] > 0 for k in ("IrrDay", "Runoff", "DeepPerc", "TileDrain", "Es", "Tr", "surface_storage"))
    assert totals["CR"] == 0 and totals["GwIn"] == 0  # no groundwater table: zero by construction


def test_double_counting_infiltration_would_break_closure(runs):
    _, _, b = runs["rainfed_bund150"]
    wrong = b["residual"] + b["flux"]["Infl"].to_numpy()  # infiltration added as if it were an external input
    assert np.abs(wrong).max() > 1.0


def test_irrigation_efficiency_is_handled_exactly(runs):
    _, _, b70 = runs["schedule_3x40_eff70"]
    fl = b70["flux"]
    assert fl["IrrDay"].sum() == pytest.approx(120.0)  # reported gross amount
    gross_as_input = b70["residual"] + 0.3 * fl["IrrDay"].to_numpy()  # what the residual would be if the lost 30 % were (wrongly) counted as entering the field
    assert np.abs(gross_as_input).max() == pytest.approx(0.3 * 40.0)
    _, _, bnet = runs["net_irrigation_eff70"]
    assert np.abs(bnet["residual"]).max() <= TOL  # net irrigation: efficiency is NOT applied by the engine


def test_tile_drainage_removes_water_only_through_its_own_flux(runs):
    _, _, b = runs["tile_drainage"]
    _, _, b0 = runs["rainfed_bund150"]
    assert b["flux"]["TileDrain"].sum() > 100 and b0["flux"]["TileDrain"].sum() == 0
    assert b["flux"]["DeepPerc"].sum() < b0["flux"]["DeepPerc"].sum()  # the tile pathway takes over from deep percolation


def test_wilting_point_start_does_not_create_water(runs):
    _, _, b = runs["initial_wp_dry_start"]
    assert b["dS"].sum() > 100 and np.abs(b["residual"]).max() <= TOL  # the soil gains hundreds of mm, all of it from rain


# ------------------------------------------------------------------------------------------------ through the adapter's contract
def test_contract_residual_equals_an_independent_recomputation_and_closes(scenario_results):
    for crop, by_scn in scenario_results.items():
        for scn, r in by_scn.items():
            w, d = r.daily.water, r.daily.weather
            rain = np.array(d.rain_mm)
            inp = rain + np.array(w.irrigation_to_field_mm) + np.array(w.capillary_rise_mm) + np.array(w.groundwater_inflow_mm)
            out = np.array(w.runoff_mm) + np.array(w.deep_percolation_mm) + np.array(w.tile_drainage_mm) + np.array(w.soil_evaporation_mm) + np.array(w.transpiration_mm)
            dz = np.array(r.resolved.soil.compartment_thickness_m)
            storage = (np.array(w.soil_water_content_m3_m3) * dz * 1000).sum(axis=1) + np.array(w.ponded_water_mm)
            s0 = float((np.array(r.resolved.initial_theta_m3_m3) * dz * 1000).sum() + r.resolved.initial_ponding_mm)
            resid = inp - out - np.diff(np.concatenate([[s0], storage]))
            assert np.abs(resid).max() <= TOL, (crop, scn)
            assert np.allclose(resid, w.water_balance_residual_mm, atol=1e-12)
            assert r.water_balance.closes_within_tolerance and r.water_balance.max_abs_daily_residual_mm <= TOL
            assert r.summary.initial_storage_mm == pytest.approx(s0) and r.summary.final_storage_mm == pytest.approx(storage[-1])
            # season-level bookkeeping
            assert r.water_balance.cumulative_input_mm - r.water_balance.cumulative_output_mm == pytest.approx(storage[-1] - s0, abs=1e-6)
            assert r.summary.rain_mm == pytest.approx(rain.sum())
            assert r.summary.evapotranspiration_mm == pytest.approx(r.summary.soil_evaporation_mm + r.summary.transpiration_mm)


def test_closure_statement_lists_terms_and_limitations(scenario_results):
    wb = scenario_results["PaddyRice"]["normal"].water_balance
    assert "infiltration is internal" in wb.equation and wb.terms_not_available == ()
    assert {"rain", "runoff", "deep_percolation", "tile_drainage", "soil_evaporation", "transpiration", "capillary_rise", "groundwater_inflow"} <= set(wb.terms_included)
    assert any("Groundwater table is not configured" in n for n in wb.notes) and any("efficiency" in n for n in wb.notes)
