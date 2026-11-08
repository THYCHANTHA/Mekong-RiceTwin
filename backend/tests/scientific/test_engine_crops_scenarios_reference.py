"""PaddyRice (calendar days) vs PaddyRiceGDD (thermal time) under identical conditions; NORMAL / DROUGHT / EXCESS scenarios;
and the plausibility cross-check against the Windows AquaCrop 6.1 output that ships with the engine package."""
from datetime import timedelta

import numpy as np
import pytest

from ricetwin.crop_engine import reference_check
from ricetwin.crop_engine.models import WeatherModification
from ricetwin.crop_engine.scenarios import (
    BASELINE_PLANTING,
    DROUGHT_DAP_FIRST,
    DROUGHT_DAP_LAST,
    EXCESS_FACTOR,
    baseline_request,
    deltas_vs_baseline,
    make_scenario,
)

STAGES = ("first_green_canopy_dap", "max_root_depth_reached_dap", "peak_canopy_dap", "senescence_start_dap", "maturity_dap")


# ===================================================================================================== PaddyRice vs PaddyRiceGDD
@pytest.fixture(scope="module")
def pair(scenario_results):
    return scenario_results["PaddyRice"]["normal"], scenario_results["PaddyRiceGDD"]["normal"]


def test_comparison_changes_only_the_crop(pair):
    cd, gdd = pair
    assert cd.weather_series_sha256 == gdd.weather_series_sha256 and cd.weather_source_raw_sha256 == gdd.weather_source_raw_sha256
    a, b = cd.request.model_dump(mode="json"), gdd.request.model_dump(mode="json")
    differing = {k for k in a if a[k] != b[k]}
    assert differing == {"label", "crop"} and a["crop"]["planting_date"] == b["crop"]["planting_date"]
    assert cd.resolved.soil == gdd.resolved.soil and cd.resolved.initial_theta_m3_m3 == gdd.resolved.initial_theta_m3_m3
    assert (cd.resolved.bund_height_mm, cd.resolved.initial_ponding_mm, cd.resolved.co2_ppm_for_simulation_year, cd.resolved.irrigation) == \
           (gdd.resolved.bund_height_mm, gdd.resolved.initial_ponding_mm, gdd.resolved.co2_ppm_for_simulation_year, gdd.resolved.irrigation)
    assert cd.daily.dates[:100] == gdd.daily.dates and cd.daily.weather.rain_mm[:100] == gdd.daily.weather.rain_mm


def test_calendar_crop_ends_on_its_configured_day_and_thermal_crop_on_its_configured_thermal_time(pair):
    cd, gdd = pair
    assert cd.resolved.crop_parameters["CalendarType"] == 1 and gdd.resolved.crop_parameters["CalendarType"] == 2
    assert cd.summary.season_length_days == cd.resolved.crop_parameters["MaturityCD"] == 104
    cum = gdd.daily.crop.gdd_cumulative_c_day
    target = gdd.resolved.crop_parameters["Maturity"]
    # measured engine behaviour (Day 4, four years): the season ends on the day whose cumulative growing degree days is NEAREST to the
    # 1900 target - within half a day's thermal time - not necessarily on the first day at or above it (2021: 1894.9, last day gdd 18.7)
    assert target == 1900.0 and abs(cum[-1] - target) <= 0.5 * gdd.daily.crop.gdd_c_day[-1] + 1e-9 and cum[-2] < target
    assert gdd.summary.season_length_days == 100 < cd.summary.season_length_days
    # the same daily thermal time is accumulated by both models (it is a weather quantity)
    n = gdd.summary.season_length_days
    assert np.allclose(cd.daily.crop.gdd_c_day[:n], gdd.daily.crop.gdd_c_day)


def test_gdd_matures_earlier_because_of_warm_weather_not_by_construction(scenario_results, adapter, weather_full):
    """Across the four warning-free years the thermal-time season varies with temperature; the calendar season never does."""
    from datetime import date

    lengths = {"PaddyRice": set(), "PaddyRiceGDD": set()}
    for y in (2019, 2021, 2022, 2023):
        for crop in lengths:
            r = adapter.run(*baseline_request(weather_full, crop, planting=date(y, 6, 15), end=date(y, 12, 31)))
            lengths[crop].add(r.summary.season_length_days)
    assert lengths["PaddyRice"] == {104} and len(lengths["PaddyRiceGDD"]) >= 2 and max(lengths["PaddyRiceGDD"]) <= 104


def test_development_stages_are_ordered_in_both_models_and_hi_builds_before_maturity(pair):
    for r in pair:
        ph = r.summary.phenology
        seq = [getattr(ph, s) for s in STAGES]
        assert all(x is not None for x in seq) and seq == sorted(seq) and len(set(seq)) == len(seq)
        assert ph.harvest_index_build_start_dap < ph.maturity_dap and ph.max_root_depth_m == pytest.approx(0.5)
        assert 0.94 < ph.peak_canopy_cover_fraction < 0.96  # CCx = 0.95 in both parameter sets
    cd, gdd = pair
    assert gdd.summary.phenology.peak_canopy_dap < cd.summary.phenology.peak_canopy_dap  # warm weather speeds thermal development


def test_documented_mathematical_differences_between_the_parameter_sets(pair):
    cd, gdd = (r.resolved.crop_parameters for r in pair)
    # canopy growth/decline coefficients are per DAY for the calendar crop and per GROWING-DEGREE-DAY for the thermal crop
    assert cd["CGC"] == cd["CGC_CD"] == 0.12257 and gdd["CGC"] == 0.007004 and gdd["CGC_CD"] == 0.12257
    assert cd["CDC"] == cd["CDC_CD"] == 0.0933 and gdd["CDC"] == 0.005003
    mean_gdd = np.mean(pair[0].daily.crop.gdd_c_day)
    assert gdd["CGC"] * mean_gdd == pytest.approx(cd["CGC"], rel=0.15)  # same order of magnitude once converted with the mean daily thermal time
    # stage lengths: days (cd) vs growing degree days (gdd)
    assert (cd["Maturity"], cd["Senescence"], cd["MaxRooting"]) == (104.0, 73.0, 21.0) and (gdd["Maturity"], gdd["Senescence"], gdd["MaxRooting"]) == (1900.0, 1300.0, 370.0)
    # parameters that are identical in both sets
    for k in ("CCx", "WP", "HI0", "Zmax", "Zmin", "PlantPop", "Tbase", "Tupp", "Kcb", "Aer", "LagAer"):
        assert cd[k] == gdd[k], k


def test_both_variants_close_the_balance_and_differ_by_less_than_the_unknown_calibration_error(pair):
    cd, gdd = pair
    assert cd.water_balance.closes_within_tolerance and gdd.water_balance.closes_within_tolerance
    rel = abs(gdd.summary.dry_yield_t_ha - cd.summary.dry_yield_t_ha) / cd.summary.dry_yield_t_ha
    assert 0.0 < rel < 0.10  # reported, not used to choose a variant (see docs/decisions/ADR-001)
    assert 0.0 < np.sqrt(np.mean((np.array(cd.daily.crop.canopy_cover_fraction[:100]) - np.array(gdd.daily.crop.canopy_cover_fraction)) ** 2)) < 0.15


def test_variant_choice_is_documented_independent_of_yield():
    from pathlib import Path

    adr = (Path(__file__).resolve().parents[3] / "docs/decisions/ADR-001-crop-variant.md").read_text(encoding="utf-8")
    assert "PaddyRice" in adr and "not chosen because" in adr.lower() and "yield" in adr.lower() and "PaddyRiceGDD" in adr


# ===================================================================================================== scenarios
@pytest.fixture(scope="module")
def scn(scenario_results):
    return scenario_results["PaddyRice"]


def test_all_scenarios_share_one_baseline_and_differ_only_in_weather(scn):
    base = scn["normal"].request.model_dump(mode="json")
    for k in ("drought", "excess_water"):
        other = scn[k].request.model_dump(mode="json")
        assert {x for x in base if base[x] != other[x]} == {"scenario_id", "label", "weather"}
        assert scn[k].resolved.crop_parameters == scn["normal"].resolved.crop_parameters  # crop parameters untouched
        assert scn[k].resolved.soil == scn["normal"].resolved.soil and scn[k].resolved.initial_theta_m3_m3 == scn["normal"].resolved.initial_theta_m3_m3
        assert scn[k].daily.weather.tmin_c == scn["normal"].daily.weather.tmin_c and scn[k].daily.weather.eto_mm == scn["normal"].daily.weather.eto_mm
    assert scn["normal"].request.weather.modifications == ()


def test_drought_removes_rain_only_in_the_documented_window(scn):
    n, d = scn["normal"], scn["drought"]
    first = BASELINE_PLANTING + timedelta(days=DROUGHT_DAP_FIRST - 1)
    last = BASELINE_PLANTING + timedelta(days=DROUGHT_DAP_LAST - 1)
    (mod,) = d.request.weather.modifications
    assert (mod.kind, mod.start, mod.end, mod.factor) == ("rain_multiplier", first, last, 0.0) and "drought" in mod.reason
    for i, day in enumerate(d.daily.dates):
        expected = 0.0 if first <= day <= last else n.daily.weather.rain_mm[i]
        assert d.daily.weather.rain_mm[i] == expected
    assert first == BASELINE_PLANTING + timedelta(days=29) and (last - first).days + 1 == 46
    assert any(w.code == "WEATHER_MODIFIED" for w in d.warnings)


def test_excess_water_doubles_every_days_rain_and_nothing_else(scn):
    n, e = scn["normal"], scn["excess_water"]
    (mod,) = e.request.weather.modifications
    assert mod.factor == EXCESS_FACTOR == 2.0 and (mod.start, mod.end) == (e.request.simulation_start, e.request.simulation_end)
    assert np.allclose(e.daily.weather.rain_mm, 2 * np.array(n.daily.weather.rain_mm), rtol=0, atol=1e-12)
    assert e.summary.irrigation_reported_mm == 0.0 == n.summary.irrigation_reported_mm


def test_drought_reduces_yield_and_water_use_with_consistent_balance(scn):
    n, d = scn["normal"].summary, scn["drought"].summary
    assert d.dry_yield_t_ha < 0.75 * n.dry_yield_t_ha and d.transpiration_mm < n.transpiration_mm and d.rain_mm < n.rain_mm
    assert d.runoff_mm < n.runoff_mm and scn["drought"].excess_water.days_ponding_at_bund_capacity == 0
    assert scn["drought"].water_balance.closes_within_tolerance


def test_excess_water_has_no_yield_penalty_and_is_reported_through_separate_indicators(scenario_results):
    """The engine has no waterlogging response (Aer=-1e10, LagAer=1e10). We neither add one nor hide the surplus."""
    for crop, by in scenario_results.items():
        n, e = by["normal"], by["excess_water"]
        assert e.summary.dry_yield_t_ha >= n.summary.dry_yield_t_ha - 1e-9, crop  # more water never reduces yield here
        assert e.summary.dry_yield_t_ha <= n.summary.dry_yield_t_ha * 1.05  # ...and the water-supply benefit is small (soil already wet)
        assert e.excess_water.overtopping_runoff_mm > 3 * n.excess_water.overtopping_runoff_mm
        assert e.excess_water.rain_lost_to_runoff_and_percolation_fraction > n.excess_water.rain_lost_to_runoff_and_percolation_fraction + 0.15
        assert e.excess_water.days_ponding_at_bund_capacity >= n.excess_water.days_ponding_at_bund_capacity
        assert "NOT yield effects" in e.excess_water.interpretation
        assert e.resolved.crop_parameters["Aer"] == -1e10 and e.resolved.crop_parameters["LagAer"] == 1e10
        assert any(w.code == "AERATION_STRESS_DISABLED" for w in e.warnings)
        assert e.water_balance.closes_within_tolerance


def test_rainfall_sweep_biomass_is_monotone_and_yield_is_non_monotone_only_through_the_bounded_harvest_index_adjustment(adapter, weather_full):
    """SCI-5 (revised on Day 4): scale the drought-window rain by 0, 0.25, 0.5, 0.75, 1.0.
    AquaCrop's documented 'positive effect on HI of restricted vegetative growth' (a_HI, capped at +15 %) lets a MILD water deficit RAISE the
    harvest index slightly (a severe one lowers it), so final YIELD is not strictly monotone in water supply (measured: x0.5 gives +0.66 % over x1.0 with identical
    biomass). What must be monotone is the water-driven biomass and transpiration, and yield must equal biomass x adjusted HI."""
    from ricetwin.crop_engine.weather import apply_modifications, binding_of

    req, w = baseline_request(weather_full)
    first = BASELINE_PLANTING + timedelta(days=DROUGHT_DAP_FIRST - 1)
    last = BASELINE_PLANTING + timedelta(days=DROUGHT_DAP_LAST - 1)
    rows = []
    for f in (0.0, 0.25, 0.5, 0.75, 1.0):
        ww = apply_modifications(w, (WeatherModification(kind="rain_multiplier", start=first, end=last, factor=f, reason=f"rain sweep x{f}"),))
        r = adapter.run(req.model_copy(update={"weather": binding_of(ww)}), ww)
        c = r.daily.crop
        rows.append((r.summary.dry_yield_t_ha, c.biomass_g_m2[-1], r.summary.transpiration_mm, c.harvest_index_adjusted[-1] / c.harvest_index[-1]))
    ys, bio, tr, hi_ratio = (np.array(x) for x in zip(*rows))
    # relative 1e-6: biomass accumulates over 104 days along different trajectories; observed float noise is ~2e-9 relative, physical effects are >1e-3
    assert (np.diff(bio) >= -1e-6 * bio[1:]).all() and (np.diff(tr) >= -1e-6 * tr[1:]).all(), (bio, tr)  # more water never means less biomass or transpiration
    assert ys[-1] > ys[0] * 1.5 and ys[1] > ys[0]  # the sweep spans a real, strongly positive response overall
    assert np.allclose(ys, bio / 100.0 * hi_ratio * 0.43, rtol=1e-9)  # yield = biomass x adjusted HI (HI0 = 0.43)
    # HI adjustment is two-sided: severe stress during yield formation LOWERS it (x0: -24 %), a mild deficit slightly RAISES it (x0.25, x0.5: <= +1.5 %); upward cap is +15 %
    assert hi_ratio[0] < 0.9 and hi_ratio[1] > 1.0 and hi_ratio[2] > 1.0 and hi_ratio.max() <= 1.15 + 1e-12 and hi_ratio[3] == pytest.approx(1.0) and hi_ratio[4] == pytest.approx(1.0)
    worst = max(0.0, float(np.max(ys[:-1] - ys[1:]) / ys[-1])) if (np.diff(ys) < 0).any() else 0.0
    assert worst < 0.02  # any non-monotonicity in yield is below 2 % of the baseline yield (observed: 0.66 %)


def test_scenario_deltas_are_plain_arithmetic(scn):
    d = deltas_vs_baseline(scn)
    assert d["normal"]["dry_yield_t_ha_delta"] == 0.0
    assert d["drought"]["dry_yield_t_ha_delta"] == pytest.approx(scn["drought"].summary.dry_yield_t_ha - scn["normal"].summary.dry_yield_t_ha)
    assert d["drought"]["dry_yield_t_ha_delta_pct"] == pytest.approx(100 * (scn["drought"].summary.dry_yield_t_ha / scn["normal"].summary.dry_yield_t_ha - 1))
    assert d["excess_water"]["rain_mm_delta"] == pytest.approx(scn["normal"].summary.rain_mm)


def test_scenarios_are_reproducible_and_distinct(scn, adapter, baseline):
    hashes = {k: v.result_sha256 for k, v in scn.items()}
    assert len(set(hashes.values())) == 3
    for k in ("drought", "excess_water"):
        again = adapter.run(*make_scenario(k, *baseline))
        assert again.result_sha256 == hashes[k]


# ===================================================================================================== reference cross-check
@pytest.fixture(scope="module")
def ref():
    return reference_check.compare()


def test_reference_cross_check_hydrology_matches_and_yield_is_reported_honestly(ref):
    assert ref["n_seasons"] == 11 and "AquaCrop 6.1" in ref["reference"]
    # season 1 is the configuration's origin (searched on season 1 only): reproduces the reference season
    s1 = ref["rows"][0]
    assert abs(s1["yield_diff_pct"]) < 1.0 and abs(s1["runoff_ospy"] - s1["runoff_windows"]) <= 2.0 and abs(s1["drain_ospy"] - s1["drain_windows"]) <= 5.0
    # all 11 seasons: runoff within a few mm wherever the reference has runoff (post-hoc regression guards, set from the Day 4 observation)
    assert ref["runoff_max_abs_diff_mm"] <= 5.0
    assert ref["yield_diff_pct_mean_abs"] <= 4.0 and ref["yield_diff_pct_max_abs"] <= 10.0
    # the criteria declared BEFORE looking at seasons 2-11 (mean |diff| <= 2 %, max <= 5 %) are NOT met - recorded, not hidden
    assert ref["predeclared_yield_criteria"] == {"mean_abs_pct_le": 2.0, "max_abs_pct_le": 5.0}
    assert ref["predeclared_yield_criteria_met"] is False


def test_reference_season_lengths_differ_because_the_reference_crop_is_not_a_built_in(ref):
    days_ref = [r["days_windows"] for r in ref["rows"]]
    days_ospy = [r["days_ospy"] for r in ref["rows"]]
    assert set(days_ospy) == {104} and len(set(days_ref)) > 3 and max(days_ref) < 104  # reference cycles 92-102 d: thermal-time behaviour
