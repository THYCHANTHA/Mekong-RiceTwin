"""Day 8 pure logic: economics, scenario definitions / weather transformation, metrics (independently recomputed from raw arrays), zero denominators, series alignment.
Real engine results come from the session fixtures (`scenario_results`); edge cases are built by editing copies of them."""
from __future__ import annotations

import math
from datetime import date, timedelta

import numpy as np
import pytest
from pydantic import ValidationError

from ricetwin.crop_engine.models import DailyCrop, DailySeries, DailyWater, DailyWeatherUsed, SimulationResult
from ricetwin.crop_engine.scenarios import make_scenario
from ricetwin.scenarios import economics as eco
from ricetwin.scenarios.definitions import definitions, resolve_dates, transformed_rain, transformed_weather
from ricetwin.scenarios.metrics import METRIC_IDS, active_rows, compute_deltas, compute_metrics
from ricetwin.scenarios.models import ComparisonRequest
from ricetwin.scenarios.series import align


def by_id(metrics):
    return {m.id: m for m in metrics}


@pytest.fixture(scope="module")
def results(scenario_results):
    return scenario_results["PaddyRice"]  # real engine results: normal / drought / excess_water


def edit_daily(r: SimulationResult, *, keep: int | None = None, extra_inactive: int = 0, shift_days: int = 0, **water_overrides) -> SimulationResult:
    """A copy of `r` with the daily arrays truncated to `keep` rows, padded with `extra_inactive` all-zero NOT-growing rows, dates shifted, or water fields replaced."""
    def rows(group, n_keep):
        d = group.model_dump()
        for k, v in d.items():
            d[k] = list(v)[:n_keep]
        return d

    n = len(r.daily.dates) if keep is None else keep
    wx, cr, wa = rows(r.daily.weather, n), rows(r.daily.crop, n), rows(r.daily.water, n)
    dates = list(r.daily.dates[:n])
    for _ in range(extra_inactive):
        dates.append(dates[-1] + timedelta(days=1))
        for k in wx:
            wx[k].append(0.0)
        for k in cr:
            cr[k].append(False if k == "growing_season" else (cr[k][-1] + 1 if k == "days_after_planting" else 0.0))
        for k in wa:
            wa[k].append(tuple([0.0] * len(wa[k][0])) if k == "soil_water_content_m3_m3" else 0.0)
    wa.update({k: list(v) for k, v in water_overrides.items()})
    dates = [d + timedelta(days=shift_days) for d in dates]
    daily = DailySeries(dates=tuple(dates), weather=DailyWeatherUsed(**{k: tuple(v) for k, v in wx.items()}), crop=DailyCrop(**{k: tuple(v) for k, v in cr.items()}),
                        water=DailyWater(**{k: tuple(v) for k, v in wa.items()}))
    return r.model_copy(update={"daily": daily})


# ---------------------------------------------------------------------------------------------------------------- economics
def test_economics_arithmetic_checked_by_hand():
    i = eco.EconomicsInputs(price_per_kg_usd=0.30, seed_cost_per_ha_usd=60, fertilizer_cost_per_ha_usd=150, labor_cost_per_ha_usd=300, irrigation_cost_per_ha_usd=0, other_cost_per_ha_usd=80, area_ha=1)
    r = eco.evaluate(i, 7.0, 8.0)
    assert r.harvest_quantity_kg == 7000.0
    assert r.gross_revenue_usd == pytest.approx(2100.0)  # 7000 kg x 0.30
    assert r.total_cost_usd == pytest.approx(590.0)  # 60 + 150 + 300 + 0 + 80
    assert r.profit_usd == pytest.approx(1510.0)  # 2100 - 590
    assert r.profit_per_ha_usd == pytest.approx(1510.0)
    assert r.break_even_price_per_kg_usd == pytest.approx(590.0 / 7000.0)
    assert [c.item for c in r.cost_lines] == ["Seed", "Fertilizer", "Labor", "Irrigation", "Other operating expenses"]


def test_economics_scales_with_area_and_reports_per_hectare():
    r = eco.evaluate(eco.EconomicsInputs(area_ha=2.5, price_per_kg_usd=0.4), 6.0, 7.0)
    assert r.harvest_quantity_kg == pytest.approx(6.0 * 1000 * 2.5)
    assert r.gross_revenue_usd == pytest.approx(6000 * 2.5 * 0.4)
    assert r.total_cost_usd == pytest.approx((60 + 150 + 300 + 0 + 80) * 2.5)
    assert r.profit_per_ha_usd == pytest.approx(r.profit_usd / 2.5)
    assert r.revenue_per_ha_usd == pytest.approx(r.gross_revenue_usd / 2.5)


def test_economics_follows_the_inputs_nothing_is_hardcoded():
    base = eco.evaluate(eco.EconomicsInputs(), 5.0, 6.0)
    assert eco.evaluate(eco.EconomicsInputs(price_per_kg_usd=0.60), 5.0, 6.0).gross_revenue_usd == pytest.approx(2 * base.gross_revenue_usd)
    assert eco.evaluate(eco.EconomicsInputs(labor_cost_per_ha_usd=0), 5.0, 6.0).total_cost_usd == pytest.approx(base.total_cost_usd - 300)
    assert eco.evaluate(eco.EconomicsInputs(), 6.0, 6.0).gross_revenue_usd > base.gross_revenue_usd
    assert eco.evaluate(eco.EconomicsInputs(yield_basis="fresh"), 5.0, 6.0).harvest_quantity_kg == 6000.0


def test_economics_zero_harvest_has_negative_profit_and_no_break_even():
    r = eco.evaluate(eco.EconomicsInputs(), 0.0, 0.0)
    assert r.gross_revenue_usd == 0.0 and r.profit_usd == -r.total_cost_usd
    assert r.break_even_price_per_kg_usd is None  # undefined, not infinite or zero


def test_economics_is_always_labelled_illustrative():
    r = eco.evaluate(eco.EconomicsInputs(), 5.0, 6.0)
    assert r.status == "ILLUSTRATIVE_ESTIMATE" and "Not real Cambodian farm profit" in r.statement and "not measured farmer income" in r.statement
    assert r.currency == "USD" and len(r.formulas) == 5
    assert eco.DEFAULTS_STATUS == "ILLUSTRATIVE_PLACEHOLDER_NOT_MARKET_DATA"


@pytest.mark.parametrize("bad", [{"price_per_kg_usd": -1}, {"seed_cost_per_ha_usd": -0.01}, {"area_ha": 0}, {"area_ha": -2}, {"price_per_kg_usd": float("nan")},
                                 {"labor_cost_per_ha_usd": float("inf")}, {"currency": "KHR"}, {"yield_basis": "wet"}, {"surprise": 1}, {"price_per_kg_usd": 1000}])
def test_economics_inputs_are_validated(bad):
    with pytest.raises(ValidationError):
        eco.EconomicsInputs(**bad)


@pytest.mark.parametrize("y", [-1.0, float("nan")])
def test_economics_refuses_unpriceable_yields(y):
    with pytest.raises(ValueError):
        eco.evaluate(eco.EconomicsInputs(), y, 1.0)


def test_economics_inputs_are_immutable():
    i = eco.EconomicsInputs()
    with pytest.raises(ValidationError):
        i.price_per_kg_usd = 5.0  # type: ignore[misc]


# ---------------------------------------------------------------------------------------------------------------- definitions and weather transformation
def test_three_definitions_with_the_documented_parameters():
    d = definitions()
    assert list(d) == ["normal", "drought", "excess_water"]
    assert d["normal"].rainfall.kind == "none" and d["normal"].kind == "BASELINE_REFERENCE"
    dr, ex = d["drought"].rainfall, d["excess_water"].rainfall
    assert (dr.kind, dr.factor, dr.first_day_after_planting, dr.last_day_after_planting) == ("multiplier", 0.0, 30, 75)
    assert (ex.kind, ex.factor, ex.first_day_after_planting, ex.last_day_after_planting) == ("multiplier", 2.0, 1, None)
    assert d["drought"].kind == d["excess_water"].kind == "CONTROLLED_STRESS_TEST"


def test_definitions_are_immutable():
    d = definitions()["drought"]
    with pytest.raises(ValidationError):
        d.name = "x"  # type: ignore[misc]
    with pytest.raises(ValidationError):
        d.rainfall.factor = 1.0  # type: ignore[misc]


def test_drought_window_is_days_30_to_75_inclusive(weather_full):
    planting = date(2021, 6, 15)
    first, last = resolve_dates(definitions()["drought"].rainfall, planting, date(2021, 12, 31))
    assert first == date(2021, 7, 14) and last == date(2021, 8, 28)  # day 1 = 15 Jun: day 30 = 14 Jul, day 75 = 28 Aug
    assert (first - planting).days + 1 == 30 and (last - planting).days + 1 == 75
    orig = weather_full.model_copy(update={k: getattr(weather_full, k)[(planting - weather_full.dates[0]).days:][:200] for k in ("dates", "tmin_c", "tmax_c", "rain_mm", "eto_mm")})
    out = transformed_rain(orig, definitions()["drought"].rainfall, planting)
    for d, before, after in zip(orig.dates, orig.rain_mm, out):
        dap = (d - planting).days + 1
        assert after == (0.0 if 30 <= dap <= 75 else before), f"day {dap}"
    assert any(orig.rain_mm[i] > 0 for i in range(29, 75)), "the window must contain rain, otherwise the test proves nothing"
    assert sum(1 for b, a in zip(orig.rain_mm, out) if b != a) == sum(1 for i in range(29, 75) if orig.rain_mm[i] > 0)  # only wet days inside the window changed


def test_excess_water_doubles_every_day_and_nothing_else_changes(weather_full):
    planting = date(2021, 6, 15)
    i0 = (planting - weather_full.dates[0]).days
    orig = weather_full.model_copy(update={k: getattr(weather_full, k)[i0:i0 + 200] for k in ("dates", "tmin_c", "tmax_c", "rain_mm", "eto_mm")})
    t = transformed_weather(orig, definitions()["excess_water"].rainfall, planting)
    assert t.rain_mm == tuple(2.0 * r for r in orig.rain_mm)
    assert (t.dates, t.tmin_c, t.tmax_c, t.eto_mm) == (orig.dates, orig.tmin_c, orig.tmax_c, orig.eto_mm)  # temperature, ET0 and dates untouched


def test_normal_transformation_is_the_identity(weather_full):
    t = transformed_weather(weather_full, definitions()["normal"].rainfall, date(2021, 6, 15))
    assert t.series_sha256 == weather_full.series_sha256


def test_transformation_is_deterministic_and_does_not_mutate_the_original(weather_full):
    before = weather_full.series_sha256
    a = transformed_weather(weather_full, definitions()["drought"].rainfall, date(2021, 6, 15))
    b = transformed_weather(weather_full, definitions()["drought"].rainfall, date(2021, 6, 15))
    assert a.series_sha256 == b.series_sha256 != before and weather_full.series_sha256 == before


@pytest.mark.parametrize("sid", ["drought", "excess_water"])
def test_independent_transformation_equals_the_engines_own(sid, baseline):
    req, w = baseline  # normal baseline request and its weather slice
    engine_req, engine_w = make_scenario(sid, req, w)
    mine = transformed_weather(w, definitions()[sid].rainfall, req.crop.planting_date)
    assert mine.series_sha256 == engine_w.series_sha256 == engine_req.weather.series_sha256


# ---------------------------------------------------------------------------------------------------------------- request validation
def test_comparison_request_defaults_and_normalisation():
    r = ComparisonRequest()
    assert r.scenarios == ("normal", "drought", "excess_water") and r.economics is None and r.engine_crop == "PaddyRice"
    assert ComparisonRequest(scenarios=("excess_water", "normal")).scenarios == ("normal", "excess_water")  # reordered, normal first


@pytest.mark.parametrize("bad", [{"scenarios": ("drought",)}, {"scenarios": ("normal", "normal")}, {"scenarios": ("normal", "flood")}, {"scenarios": ()},
                                 {"engine_crop": "Wheat"}, {"planting_date": "not-a-date"}, {"surprise": 1}])
def test_comparison_request_rejects_invalid_input(bad):
    with pytest.raises(ValidationError):
        ComparisonRequest(**bad)


# ---------------------------------------------------------------------------------------------------------------- metrics (independent recomputation)
def independent(r: SimulationResult) -> dict[str, float]:
    """A second implementation (numpy, direct array maths) of every metric, written separately from metrics.py."""
    c, w, wx = r.daily.crop, r.daily.water, r.daily.weather
    tr, es = np.array(w.transpiration_mm), np.array(w.soil_evaporation_mm)
    canopy = np.array(c.canopy_cover_fraction)
    ponded = np.array(w.ponded_water_mm)
    et = tr.sum() + es.sum()
    return {
        "dry_yield_t_ha": c.dry_yield_t_ha[-1], "biomass_at_harvest_g_m2": c.biomass_g_m2[-1], "crop_duration_days": float(len(c.days_after_planting)),
        "peak_canopy_cover_fraction": canopy.max(), "peak_canopy_day_after_planting": float(int(np.argmax(canopy)) + 1), "mean_canopy_cover_fraction": canopy.mean(),
        "total_rainfall_mm": np.sum(wx.rain_mm), "total_irrigation_mm": np.sum(w.irrigation_to_field_mm), "total_transpiration_mm": tr.sum(), "total_soil_evaporation_mm": es.sum(),
        "total_evapotranspiration_mm": et, "total_runoff_mm": np.sum(w.runoff_mm), "total_deep_percolation_mm": np.sum(w.deep_percolation_mm),
        "mean_ponded_depth_mm": ponded.mean(), "max_ponded_depth_mm": ponded.max(), "et_water_productivity_kg_m3": c.dry_yield_t_ha[-1] * 1000 / (et * 10),
    }


@pytest.mark.parametrize("sid", ["normal", "drought", "excess_water"])
def test_metrics_match_an_independent_calculation_from_the_raw_arrays(sid, results):
    r = results[sid]
    got = by_id(compute_metrics(r))
    assert list(got) == list(METRIC_IDS) and len(METRIC_IDS) >= 12
    for mid, expected in independent(r).items():
        assert got[mid].available and got[mid].value == pytest.approx(expected, rel=1e-12, abs=1e-12), mid


@pytest.mark.parametrize("sid", ["normal", "drought", "excess_water"])
def test_metrics_agree_with_the_engine_season_summary(sid, results):
    r, s = results[sid], results[sid].summary
    got = by_id(compute_metrics(r))
    for mid, expected in (("dry_yield_t_ha", s.dry_yield_t_ha), ("biomass_at_harvest_g_m2", s.peak_biomass_g_m2), ("crop_duration_days", s.season_length_days), ("total_rainfall_mm", s.rain_mm),
                          ("total_transpiration_mm", s.transpiration_mm), ("total_soil_evaporation_mm", s.soil_evaporation_mm), ("total_evapotranspiration_mm", s.evapotranspiration_mm),
                          ("total_runoff_mm", s.runoff_mm), ("total_deep_percolation_mm", s.deep_percolation_mm), ("total_irrigation_mm", s.irrigation_to_field_mm)):
        assert got[mid].value == pytest.approx(expected, rel=1e-9, abs=1e-9), mid


def test_et_is_transpiration_plus_soil_evaporation(results):
    for r in results.values():
        g = by_id(compute_metrics(r))
        assert g["total_evapotranspiration_mm"].value == pytest.approx(g["total_transpiration_mm"].value + g["total_soil_evaporation_mm"].value, rel=1e-12)


def test_et_water_productivity_formula_and_units(results):
    g = by_id(compute_metrics(results["normal"]))
    expected = g["dry_yield_t_ha"].value * 1000.0 / (g["total_evapotranspiration_mm"].value * 10.0)  # kg/ha divided by m3/ha
    assert g["et_water_productivity_kg_m3"].value == pytest.approx(expected) and g["et_water_productivity_kg_m3"].unit == "kg/m3"
    assert 0.3 < expected < 3.0, "a plausible order of magnitude for rice (kg of grain per m3 of ET)"


def test_irrigation_productivity_is_unavailable_when_rainfed_never_infinite(results):
    for r in results.values():
        m = by_id(compute_metrics(r))["irrigation_water_productivity_kg_m3"]
        assert m.value is None and not m.available and "no irrigation" in m.unavailable_reason
        assert by_id(compute_metrics(r))["total_irrigation_mm"].value == 0.0  # irrigation is genuinely zero, and that is a valid (available) value


def test_et_productivity_is_unavailable_when_et_is_zero(results):
    r = edit_daily(results["normal"], transpiration_mm=[0.0] * 104, soil_evaporation_mm=[0.0] * 104)
    m = by_id(compute_metrics(r))
    assert m["total_evapotranspiration_mm"].value == 0.0 and not m["et_water_productivity_kg_m3"].available
    assert "undefined" in m["et_water_productivity_kg_m3"].unavailable_reason


def test_irrigation_productivity_is_defined_when_irrigation_exists(results):
    r = edit_daily(results["normal"], irrigation_to_field_mm=[2.0] * 104)
    m = by_id(compute_metrics(r))
    assert m["total_irrigation_mm"].value == pytest.approx(208.0)
    assert m["irrigation_water_productivity_kg_m3"].value == pytest.approx(m["dry_yield_t_ha"].value * 1000 / (208.0 * 10))


def test_post_harvest_zero_rows_never_enter_growth_metrics(results):
    r = results["normal"]
    padded = edit_daily(r, extra_inactive=10)
    assert len(padded.daily.dates) == len(r.daily.dates) + 10
    assert len(active_rows(padded)) == len(r.daily.dates)
    a, b = by_id(compute_metrics(r)), by_id(compute_metrics(padded))
    for mid in METRIC_IDS:
        assert b[mid].value == a[mid].value, mid  # mean canopy, mean ponding and every total are unchanged by the zero rows


def test_non_contiguous_season_rows_are_refused(results):
    r = results["normal"]
    g = list(r.daily.crop.growing_season)
    g[40] = False
    broken = r.model_copy(update={"daily": r.daily.model_copy(update={"crop": r.daily.crop.model_copy(update={"growing_season": tuple(g)})})})
    with pytest.raises(ValueError, match="not contiguous"):
        compute_metrics(broken)


def test_a_result_without_active_rows_makes_every_metric_unavailable_with_a_reason(results):
    r = results["normal"]
    none_active = r.model_copy(update={"daily": r.daily.model_copy(update={"crop": r.daily.crop.model_copy(update={"growing_season": (False,) * 104})})})
    m = compute_metrics(none_active)
    assert all((not x.available) and x.value is None and "no active" in x.unavailable_reason for x in m)


# ---------------------------------------------------------------------------------------------------------------- deltas and zero denominators
def test_deltas_are_relative_to_normal_with_percent_only_for_valid_denominators(results):
    n = compute_metrics(results["normal"])
    d = by_id(compute_deltas(compute_metrics(results["drought"]), n))
    yn, yd = by_id(n)["dry_yield_t_ha"].value, by_id(compute_metrics(results["drought"]))["dry_yield_t_ha"].value
    assert d["dry_yield_t_ha"].absolute == pytest.approx(yd - yn) and d["dry_yield_t_ha"].percent == pytest.approx((yd - yn) / yn * 100)
    assert d["dry_yield_t_ha"].percent < -50
    assert d["total_runoff_mm"].percent == pytest.approx(-100.0)  # drought removes all runoff: a valid -100 %
    same = by_id(compute_deltas(n, n))
    assert all(x.absolute == 0.0 for x in same.values() if x.absolute is not None)


def test_zero_normal_value_gives_no_percentage_but_keeps_the_absolute_difference(results):
    n = edit_daily(results["normal"], runoff_mm=[0.0] * 104)  # NORMAL with zero runoff
    other = results["excess_water"]  # has runoff
    d = by_id(compute_deltas(compute_metrics(other), compute_metrics(n)))["total_runoff_mm"]
    assert d.absolute == pytest.approx(by_id(compute_metrics(other))["total_runoff_mm"].value) and d.percent is None
    assert "zero" in d.percent_unavailable_reason
    irr = by_id(compute_deltas(compute_metrics(other), compute_metrics(n)))["total_irrigation_mm"]
    assert irr.absolute == 0.0 and irr.percent is None  # 0 vs 0: nothing substituted


def test_unavailable_values_propagate_explicitly(results):
    n = compute_metrics(results["normal"])
    d = by_id(compute_deltas(n, n))["irrigation_water_productivity_kg_m3"]
    assert d.absolute is None and d.percent is None and "unavailable" in d.percent_unavailable_reason
    only_normal_missing = compute_metrics(edit_daily(results["normal"], irrigation_to_field_mm=[1.0] * 104))
    d2 = by_id(compute_deltas(only_normal_missing, n))["irrigation_water_productivity_kg_m3"]
    assert d2.absolute is None and "NORMAL value is unavailable" in d2.percent_unavailable_reason


def test_misaligned_metric_lists_are_refused(results):
    n = compute_metrics(results["normal"])
    with pytest.raises(ValueError):
        compute_deltas(n[:-1] + n[:1], n)


# ---------------------------------------------------------------------------------------------------------------- series alignment
def test_series_are_joined_on_dates_and_match_the_raw_arrays(results):
    s = align({k: results[k] for k in ("normal", "drought", "excess_water")})
    assert s.dates == results["normal"].daily.dates and list(s.day_after_planting) == list(range(1, 105))
    ch = {c.id: {v.scenario_id: v.values for v in c.by_scenario} for c in s.channels}
    assert ch["biomass_g_m2"]["drought"] == results["drought"].daily.crop.biomass_g_m2
    assert ch["ponded_water_mm"]["excess_water"] == results["excess_water"].daily.water.ponded_water_mm
    assert ch["canopy_cover_fraction"]["normal"] == results["normal"].daily.crop.canopy_cover_fraction


def test_cumulative_channels_are_running_sums_and_end_at_the_season_totals(results):
    s = align({k: results[k] for k in ("normal", "drought")})
    ch = {c.id: {v.scenario_id: v.values for v in c.by_scenario} for c in s.channels}
    for sid in ("normal", "drought"):
        r = results[sid]
        m = by_id(compute_metrics(r))
        assert ch["cumulative_rainfall_mm"][sid][-1] == pytest.approx(m["total_rainfall_mm"].value)
        assert ch["cumulative_evapotranspiration_mm"][sid][-1] == pytest.approx(m["total_evapotranspiration_mm"].value)
        assert ch["cumulative_runoff_mm"][sid][-1] == pytest.approx(m["total_runoff_mm"].value)
        assert ch["cumulative_deep_percolation_mm"][sid][-1] == pytest.approx(m["total_deep_percolation_mm"].value)
        assert np.allclose(ch["cumulative_evapotranspiration_mm"][sid], np.cumsum(np.array(r.daily.water.transpiration_mm) + np.array(r.daily.water.soil_evaporation_mm)))
        assert all(b >= a for a, b in zip(ch["cumulative_runoff_mm"][sid], ch["cumulative_runoff_mm"][sid][1:]))


def test_a_shorter_season_gets_nulls_after_its_end_never_zeros(results):
    short = edit_daily(results["drought"], keep=90)
    s = align({"normal": results["normal"], "drought": short})
    assert len(s.dates) == 104
    bio = {v.scenario_id: v.values for c in s.channels if c.id == "biomass_g_m2" for v in c.by_scenario}
    assert all(x is None for x in bio["drought"][90:]) and all(x is not None for x in bio["drought"][:90])
    assert all(x is not None for x in bio["normal"])
    cum = {v.scenario_id: v.values for c in s.channels if c.id == "cumulative_rainfall_mm" for v in c.by_scenario}
    assert cum["drought"][89] is not None and cum["drought"][90] is None  # no carry-forward of the last cumulative value


def test_alignment_uses_dates_not_array_positions(results):
    """Shifting one scenario's calendar by 5 days must NOT line up by index: the day numbers then disagree for shared dates and the series is refused."""
    shifted = edit_daily(results["drought"], shift_days=5)
    with pytest.raises(ValueError, match="do not share a season calendar"):
        align({"normal": results["normal"], "drought": shifted})


def test_the_alignment_note_documents_the_transformations(results):
    s = align({"normal": results["normal"]})
    assert "calendar date" in s.alignment_note and "never zero" in s.alignment_note and "No interpolation" in s.alignment_note
    assert math.isfinite(sum(v for c in s.channels for sv in c.by_scenario for v in sv.values if v is not None))
