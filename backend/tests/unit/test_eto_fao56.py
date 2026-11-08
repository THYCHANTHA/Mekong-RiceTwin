"""Unit tests of ricetwin.eto.fao56: independent mathematical checks and degenerate inputs."""
import math

import numpy as np
import pytest

from ricetwin.eto import fao56 as f
from ricetwin.eto.fao56 import EToInputError

GOOD = dict(tmax_c=33.0, tmin_c=24.0, rs_mj_m2_day=19.0, u2_m_s=2.0, doy=120, latitude_deg=11.55, elevation_m=10.0, tdew_c=22.0)


# ------------------------------------------------------------------ independent math checks
def test_saturation_vapour_pressure_reference_values():
    assert f.saturation_vapour_pressure(0.0) == pytest.approx(0.6108, abs=1e-12)
    # 20 degC -> 2.338 kPa (FAO-56 Annex 2 Table 2.3 prints 2.338)
    assert f.saturation_vapour_pressure(20.0) == pytest.approx(2.338, abs=5e-4)
    assert f.saturation_vapour_pressure(-10.0) < f.saturation_vapour_pressure(0.0) < f.saturation_vapour_pressure(10.0)


@pytest.mark.parametrize("t", [-20.0, 0.0, 15.0, 25.0, 38.0])
def test_slope_matches_numerical_derivative_of_e0(t):
    h = 1e-5
    numeric = (f.saturation_vapour_pressure(t + h) - f.saturation_vapour_pressure(t - h)) / (2 * h)
    # FAO-56 Eq.13 prints the constant 4098; the exact derivative of Eq.11 has 17.27 x 237.3 = 4098.171 (rel. diff 4.2e-5)
    assert f.slope_saturation_vapour_pressure(t) == pytest.approx(numeric, rel=1e-4)
    assert f.slope_saturation_vapour_pressure(t) / numeric == pytest.approx(4098.0 / (17.27 * 237.3), rel=1e-7)


@pytest.mark.parametrize("lat", [-60.0, -20.0, 0.0, 11.55, 50.8, 66.0])
@pytest.mark.parametrize("doy", [1, 80, 172, 246, 355])
def test_extraterrestrial_radiation_matches_numerical_integration_of_insolation(lat, doy):
    """Ra = (24*60/(2 pi)) Gsc dr INT[-ws,ws] (sin phi sin d + cos phi cos d cos w) dw  (trapezoid, 200k steps)."""
    phi = math.radians(lat)
    dr = 1 + 0.033 * math.cos(2 * math.pi * doy / 365)
    d = 0.409 * math.sin(2 * math.pi * doy / 365 - 1.39)
    x = -math.tan(phi) * math.tan(d)
    ws = math.acos(max(-1.0, min(1.0, x)))
    w = np.linspace(-ws, ws, 200_001)
    integrand = np.maximum(math.sin(phi) * math.sin(d) + math.cos(phi) * math.cos(d) * np.cos(w), 0.0)
    ra_num = (24 * 60 / (2 * math.pi)) * 0.0820 * dr * np.trapezoid(integrand, w)
    assert f.extraterrestrial_radiation(lat, doy) == pytest.approx(ra_num, rel=1e-6, abs=1e-6)


@pytest.mark.parametrize("lat", [-40.0, 0.0, 11.55, 45.0])
def test_daylight_hours_matches_sunrise_condition_by_bisection(lat):
    doy = 100
    phi = math.radians(lat)
    d = 0.409 * math.sin(2 * math.pi * doy / 365 - 1.39)
    g = lambda w: math.sin(phi) * math.sin(d) + math.cos(phi) * math.cos(d) * math.cos(w)  # cos(zenith) at hour angle w
    lo, hi = 0.0, math.pi
    for _ in range(80):
        mid = (lo + hi) / 2
        lo, hi = (mid, hi) if g(mid) > 0 else (lo, mid)
    assert f.daylight_hours(lat, doy) == pytest.approx(24 * lo / math.pi * 1.0, abs=1e-9)


def test_equator_equinox_daylight_is_about_12h():
    assert f.daylight_hours(0.0, 80) == pytest.approx(12.0, abs=0.15)


def test_polar_day_and_night_limits():
    assert f.daylight_hours(80.0, 172) == pytest.approx(24.0)  # midnight sun
    assert f.daylight_hours(80.0, 355) == pytest.approx(0.0)  # polar night
    assert f.extraterrestrial_radiation(80.0, 355) == pytest.approx(0.0, abs=1e-9)
    assert f.extraterrestrial_radiation(80.0, 172) > 0


def test_penman_monteith_equals_independent_two_term_form():
    """ETo = Delta/(Delta+g*) * 0.408 (Rn-G) + g/(Delta+g*) * 900/(T+273) u2 (es-ea),  g* = gamma (1 + 0.34 u2)."""
    r = f.daily_eto(**GOOD)
    g_star = r.gamma_kpa_per_c * (1 + 0.34 * r.u2_used_m_s)
    rad = r.delta_kpa_per_c / (r.delta_kpa_per_c + g_star) * 0.408 * (r.rn_mj_m2_day - r.g_mj_m2_day)
    aero = r.gamma_kpa_per_c / (r.delta_kpa_per_c + g_star) * 900 / (r.t_mean_c + 273) * r.u2_used_m_s * (r.es_kpa - r.ea_kpa)
    assert r.eto_mm_day == pytest.approx(rad + aero, rel=1e-12)


def test_eto_monotonic_responses():
    base = f.daily_eto(**GOOD).eto_mm_day
    assert f.daily_eto(**{**GOOD, "rs_mj_m2_day": 24.0}).eto_mm_day > base  # more sun
    assert f.daily_eto(**{**GOOD, "u2_m_s": 4.0}).eto_mm_day > base  # more wind (vpd > 0)
    assert f.daily_eto(**{**GOOD, "tdew_c": 18.0}).eto_mm_day > base  # drier air
    assert f.daily_eto(**{**GOOD, "tdew_c": 24.0}).eto_mm_day < base  # more humid air


def test_psychrometric_constant_and_pressure_sea_level():
    assert f.atmospheric_pressure(0.0) == pytest.approx(101.3, abs=1e-12)
    assert f.psychrometric_constant(101.3) == pytest.approx(0.0673645, abs=1e-9)


def test_array_and_scalar_inputs_agree():
    n = 50
    rng = np.random.default_rng(1)
    arr = dict(GOOD, tmax_c=33 + rng.normal(0, 1, n), tmin_c=24 + rng.normal(0, 0.5, n), rs_mj_m2_day=19 + rng.normal(0, 2, n),
               u2_m_s=2 + rng.random(n), doy=np.arange(1, n + 1), tdew_c=22 + rng.normal(0, 0.5, n))
    vec = f.daily_eto(**arr).eto_mm_day
    for k in (0, 7, 49):
        one = {key: (val[k] if isinstance(val, np.ndarray) else val) for key, val in arr.items()}
        assert f.daily_eto(**one).eto_mm_day == pytest.approx(vec[k], rel=1e-12)


# ------------------------------------------------------------------ degenerate inputs
def test_tmax_equals_tmin_is_allowed_and_finite():
    r = f.daily_eto(**{**GOOD, "tmax_c": 28.0, "tmin_c": 28.0})
    assert math.isfinite(r.eto_mm_day)
    assert r.es_kpa == pytest.approx(f.saturation_vapour_pressure(28.0))


def test_tmax_below_tmin_rejected():
    with pytest.raises(EToInputError, match="tmax_c is below tmin_c"):
        f.daily_eto(**{**GOOD, "tmax_c": 20.0, "tmin_c": 25.0})


def test_rh_zero_and_hundred():
    base = {k: v for k, v in GOOD.items() if k != "tdew_c"}
    dry = f.daily_eto(**base, rh_mean_pct=0.0)
    assert dry.ea_kpa == 0.0 and math.isfinite(dry.eto_mm_day)
    wet = f.daily_eto(**base, rh_mean_pct=100.0)
    assert wet.vpd_kpa == pytest.approx(0.0, abs=1e-12)
    assert wet.eto_mm_day < dry.eto_mm_day
    # Eq.17 with RHmax = RHmin = 100: ea equals es only if Tmax == Tmin (FAO uses e0(Tmin) and e0(Tmax) separately)
    r = f.daily_eto(**base, rh_max_pct=100.0, rh_min_pct=100.0)
    assert r.ea_kpa == pytest.approx(r.es_kpa)


@pytest.mark.parametrize("bad", [-0.1, 100.1, 1e3])
def test_rh_outside_bounds_rejected(bad):
    base = {k: v for k, v in GOOD.items() if k != "tdew_c"}
    with pytest.raises(EToInputError, match="rh_mean"):
        f.daily_eto(**base, rh_mean_pct=bad)
    with pytest.raises(EToInputError, match="rh_max|rh_min"):
        f.daily_eto(**base, rh_max_pct=bad, rh_min_pct=50.0)


def test_rh_min_above_rh_max_rejected():
    base = {k: v for k, v in GOOD.items() if k != "tdew_c"}
    with pytest.raises(EToInputError, match="rh_min exceeds rh_max"):
        f.daily_eto(**base, rh_max_pct=40.0, rh_min_pct=60.0)


def test_zero_wind_applies_documented_floor_and_flags_it():
    r = f.daily_eto(**{**GOOD, "u2_m_s": 0.0})
    assert r.u2_used_m_s == 0.5 and bool(r.u2_floor_applied) is True
    raw = f.daily_eto(**{**GOOD, "u2_m_s": 0.0}, u2_floor=None)
    assert raw.u2_used_m_s == 0.0 and bool(raw.u2_floor_applied) is False
    # with no wind and no floor, ETo is the pure radiation term
    expected = 0.408 * raw.delta_kpa_per_c * (raw.rn_mj_m2_day - raw.g_mj_m2_day) / (raw.delta_kpa_per_c + raw.gamma_kpa_per_c)
    assert raw.eto_mm_day == pytest.approx(expected, rel=1e-12)


def test_wind_at_or_above_floor_is_untouched():
    r = f.daily_eto(**{**GOOD, "u2_m_s": 0.5})
    assert r.u2_used_m_s == 0.5 and bool(r.u2_floor_applied) is False


def test_zero_solar_radiation_follows_formula_without_clamp_and_stays_finite():
    r = f.daily_eto(**{**GOOD, "rs_mj_m2_day": 0.0})
    assert r.rs_rso_raw == 0.0 and bool(r.rs_rso_limited_to_1) is False
    assert math.isfinite(r.eto_mm_day)
    assert r.rns_mj_m2_day == 0.0


def test_rs_over_rso_limit_at_exactly_one_and_above():
    ra = f.extraterrestrial_radiation(11.55, 120)
    rso = f.clear_sky_radiation(ra, 10.0)
    at = f.daily_eto(**{**GOOD, "rs_mj_m2_day": rso})
    assert at.rs_rso_raw == pytest.approx(1.0) and bool(at.rs_rso_limited_to_1) is False
    above = f.daily_eto(**{**GOOD, "rs_mj_m2_day": rso * 1.1})
    assert bool(above.rs_rso_limited_to_1) is True and above.rs_rso_raw == pytest.approx(1.1)
    # the longwave term must use the LIMITED ratio 1.0, so Rnl(1.1 Rso) == Rnl(Rso)
    assert above.rnl_mj_m2_day == pytest.approx(at.rnl_mj_m2_day, rel=1e-12)
    assert f.relative_shortwave_radiation(rso * 2, rso)[0] == 1.0


def test_no_lower_clamp_on_rs_over_rso():
    assert f.relative_shortwave_radiation(1.0, 20.0)[0] == pytest.approx(0.05)  # FAO-56 states an upper limit only


@pytest.mark.parametrize("lat", [-90.0001, 90.0001, 91, -180, 1e9])
def test_invalid_latitude_rejected(lat):
    with pytest.raises(EToInputError, match="latitude_deg"):
        f.daily_eto(**{**GOOD, "latitude_deg": lat})


@pytest.mark.parametrize("z", [-431.0, -1000.0, 9001.0, 50000.0])
def test_invalid_elevation_rejected(z):
    with pytest.raises(EToInputError, match="elevation_m"):
        f.daily_eto(**{**GOOD, "elevation_m": z})


def test_negative_solar_radiation_rejected():
    with pytest.raises(EToInputError, match="rs_mj_m2_day below valid range"):
        f.daily_eto(**{**GOOD, "rs_mj_m2_day": -0.5})


def test_solar_radiation_above_extraterrestrial_rejected():
    with pytest.raises(EToInputError, match="exceeds extraterrestrial"):
        f.daily_eto(**{**GOOD, "rs_mj_m2_day": 60.0})


def test_negative_wind_rejected():
    with pytest.raises(EToInputError, match="u2_m_s below valid range"):
        f.daily_eto(**{**GOOD, "u2_m_s": -1.0})


@pytest.mark.parametrize("key", ["tmax_c", "tmin_c", "rs_mj_m2_day", "u2_m_s", "tdew_c", "elevation_m", "latitude_deg"])
@pytest.mark.parametrize("bad", [float("nan"), float("inf"), -float("inf")])
def test_non_finite_inputs_rejected(key, bad):
    with pytest.raises(EToInputError, match="non-finite"):
        f.daily_eto(**{**GOOD, key: bad})


@pytest.mark.parametrize("key", ["tmax_c", "tmin_c", "rs_mj_m2_day", "u2_m_s", "elevation_m", "latitude_deg", "doy"])
def test_missing_value_rejected(key):
    with pytest.raises(EToInputError, match="missing"):
        f.daily_eto(**{**GOOD, key: None})


def test_array_with_one_nan_is_rejected_with_index():
    tmax = np.array([30.0, np.nan, 31.0])
    with pytest.raises(EToInputError, match="index"):
        f.daily_eto(**{**GOOD, "tmax_c": tmax, "tmin_c": np.full(3, 24.0), "rs_mj_m2_day": np.full(3, 19.0), "u2_m_s": np.full(3, 2.0), "doy": np.array([1, 2, 3]), "tdew_c": np.full(3, 22.0)})


def test_non_numeric_rejected():
    with pytest.raises(EToInputError, match="not numeric"):
        f.daily_eto(**{**GOOD, "tmax_c": "hot"})


def test_exactly_one_humidity_source_required():
    base = {k: v for k, v in GOOD.items() if k != "tdew_c"}
    with pytest.raises(EToInputError, match="exactly one humidity"):
        f.daily_eto(**base)
    with pytest.raises(EToInputError, match="exactly one humidity"):
        f.daily_eto(**base, tdew_c=20.0, rh_mean_pct=70.0)
    with pytest.raises(EToInputError, match="together"):
        f.daily_eto(**base, rh_max_pct=90.0)


def test_actual_vapour_pressure_above_saturation_is_an_error_not_silently_clamped():
    with pytest.raises(EToInputError, match="exceeds saturation"):
        f.daily_eto(**{**GOOD, "tdew_c": 35.0})


@pytest.mark.parametrize("doy", [0, 367, 1.5, -3])
def test_invalid_day_of_year(doy):
    with pytest.raises(EToInputError, match="day_of_year|integer"):
        f.daily_eto(**{**GOOD, "doy": doy})


def test_polar_night_zero_clear_sky_radiation_gives_descriptive_error():
    with pytest.raises(EToInputError, match="rso"):
        f.daily_eto(tmax_c=-10.0, tmin_c=-20.0, rs_mj_m2_day=0.0, u2_m_s=2.0, doy=355, latitude_deg=80.0, elevation_m=10.0, tdew_c=-22.0)


def test_numerical_stability_over_physical_grid_is_finite():
    rng = np.random.default_rng(42)
    n = 20_000
    tmin = rng.uniform(-40, 35, n)
    tmax = tmin + rng.uniform(0, 25, n)
    lat = rng.uniform(-66, 66, n)
    doy = rng.integers(1, 367, n)
    ra = np.asarray(f.extraterrestrial_radiation(lat, doy))
    rs = ra * rng.uniform(0.0, 1.0, n)
    tdew = tmin - rng.uniform(0, 15, n)
    r = f.daily_eto(tmax_c=tmax, tmin_c=tmin, rs_mj_m2_day=rs, u2_m_s=rng.uniform(0, 15, n), doy=doy, latitude_deg=lat,
                    elevation_m=rng.uniform(-400, 4000, n), tdew_c=tdew)
    assert np.isfinite(r.eto_mm_day).all()  # no NaN/inf/overflow anywhere on the physical grid (values may be large for hot, dry, windy extremes)
    assert np.isfinite(r.rn_mj_m2_day).all() and np.isfinite(r.vpd_kpa).all()


def test_extreme_temperature_bounds_stable_and_outside_rejected():
    assert math.isfinite(f.saturation_vapour_pressure(-90.0)) and math.isfinite(f.saturation_vapour_pressure(60.0))
    for t in (-90.1, 60.1, -237.3, -300.0):
        with pytest.raises(EToInputError, match="temperature"):
            f.saturation_vapour_pressure(t)


def test_wind_height_conversion_validation():
    with pytest.raises(EToInputError):
        f.wind_speed_2m_from_height(3.0, 0.0)
    with pytest.raises(EToInputError):
        f.wind_speed_2m_from_height(-1.0, 10.0)
    with pytest.raises(EToInputError, match="too small"):
        f.wind_speed_2m_from_height(3.0, 0.1)


def test_sunshine_cannot_exceed_daylight():
    with pytest.raises(EToInputError, match="exceeds daylight"):
        f.solar_radiation_from_sunshine(13.0, 12.0, 30.0)


def test_day_of_year_helper_includes_leap_day():
    assert f.day_of_year(2020, 2, 29) == 60 and f.day_of_year(2020, 12, 31) == 366 and f.day_of_year(2019, 12, 31) == 365

def test_soil_heat_flux_enters_as_Rn_minus_G_with_independent_expected_change():
    """G has a small effect in the FAO-56 Example 17 (0.14 MJ -> ~0.04 mm/day, inside the 0.05 tolerance), so it needs its own test.
    Expected change, derived independently: dETo = -0.408 * Delta / (Delta + gamma (1 + 0.34 u2)) * dG."""
    a = f.daily_eto(**GOOD, g_mj_m2_day=0.0)
    b = f.daily_eto(**GOOD, g_mj_m2_day=3.0)
    g_star = a.gamma_kpa_per_c * (1 + 0.34 * a.u2_used_m_s)
    expected_drop = 0.408 * a.delta_kpa_per_c / (a.delta_kpa_per_c + g_star) * 3.0
    assert a.eto_mm_day - b.eto_mm_day == pytest.approx(expected_drop, rel=1e-10)
    assert b.g_mj_m2_day == 3.0 and a.rn_mj_m2_day == b.rn_mj_m2_day  # G does not alter Rn itself
