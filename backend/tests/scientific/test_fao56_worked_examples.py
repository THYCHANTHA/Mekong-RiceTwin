"""Independent validation of ricetwin.eto.fao56 against FAO-56 published worked examples.

Inputs/outputs come from tests/fixtures/fao56_worked_examples.json (hand-transcribed, with source sections).
Final ETo tolerance: 0.05 mm/day (pre-registered Day 1, unchanged). Intermediate tolerance: 1.5 x last printed decimal.
No intermediate value is rounded before comparison.
"""
import json
from pathlib import Path

import pytest

from ricetwin.eto import fao56 as f

FIX = json.loads((Path(__file__).parents[1] / "fixtures" / "fao56_worked_examples.json").read_text(encoding="utf-8"))
ETO_TOL = FIX["tolerances"]["eto_mm_per_day"]
EX = FIX["examples"]


def check(name: str, actual: float, spec: dict, label: str) -> None:
    tol = ETO_TOL if name == "eto_mm_day" else 1.5 * 10 ** (-spec["decimals"])
    assert actual == pytest.approx(spec["value"], abs=tol), (
        f"{label}: {name} = {actual!r}, FAO-56 prints {spec['value']} (tolerance {tol})"
    )


def test_pre_registered_eto_tolerance_is_unchanged():
    assert ETO_TOL == 0.05  # MODEL_ASSUMPTIONS.md section 7 (Day 1)


# ---------------------------------------------------------------------------------------------
# Example 17 - Bangkok, monthly
# ---------------------------------------------------------------------------------------------
def _ex17():
    i = {k: v["value"] for k, v in EX["ex17_bangkok_monthly_april"]["inputs"].items()}
    lat, z, doy = i["latitude_deg"], i["elevation_m"], i["doy"]
    tmean = (i["tmax_c"] + i["tmin_c"]) / 2
    ra = f.extraterrestrial_radiation(lat, doy)
    n_day = f.daylight_hours(lat, doy)
    rs = f.solar_radiation_from_sunshine(i["sunshine_hours_n"], n_day, ra)
    g = 0.14 * (i["tmean_april_c"] - i["tmean_march_c"])  # FAO-56 Eq. 44 (month i, previous month i-1)
    res = f.daily_eto(
        tmax_c=i["tmax_c"], tmin_c=i["tmin_c"], rs_mj_m2_day=rs, u2_m_s=i["u2_m_s"], doy=doy,
        latitude_deg=lat, elevation_m=z, ea_kpa=i["ea_kpa"], g_mj_m2_day=g,
    )
    es = f.mean_saturation_vapour_pressure(i["tmax_c"], i["tmin_c"])
    got = {
        "pressure_kpa": f.atmospheric_pressure(z),
        "gamma_kpa_per_c": f.psychrometric_constant(f.atmospheric_pressure(z)),
        "delta_kpa_per_c": f.slope_saturation_vapour_pressure(tmean),
        "e0_tmax_kpa": f.saturation_vapour_pressure(i["tmax_c"]), "e0_tmin_kpa": f.saturation_vapour_pressure(i["tmin_c"]),
        "es_kpa": es, "vpd_kpa": f.vapour_pressure_deficit(es, i["ea_kpa"]),
        "ra_mj_m2_day": ra, "daylight_hours": n_day, "n_over_N": i["sunshine_hours_n"] / n_day,
        "rs_mj_m2_day": rs, "rso_mj_m2_day": f.clear_sky_radiation(ra, z),
        "rs_over_rso": f.relative_shortwave_radiation(rs, f.clear_sky_radiation(ra, z))[0],
        "rns_mj_m2_day": f.net_shortwave_radiation(rs), "rnl_mj_m2_day": res.rnl_mj_m2_day,
        "rn_mj_m2_day": res.rn_mj_m2_day, "g_mj_m2_day": g, "eto_mm_day": res.eto_mm_day,
    }
    return got, res


@pytest.mark.parametrize("name", list(EX["ex17_bangkok_monthly_april"]["expected"]))
def test_example_17_bangkok_each_quantity(name):
    got, _ = _ex17()
    check(name, got[name], EX["ex17_bangkok_monthly_april"]["expected"][name], "Example 17 Bangkok")


def test_example_17_headline_eto_5_72():
    _, res = _ex17()
    assert abs(res.eto_mm_day - 5.72) <= 0.05
    assert res.ea_method.startswith("ea supplied directly")


# ---------------------------------------------------------------------------------------------
# Example 18 - Uccle, daily
# ---------------------------------------------------------------------------------------------
def _ex18():
    i = {k: v["value"] for k, v in EX["ex18_uccle_daily_6_july"]["inputs"].items()}
    lat, z, doy = i["latitude_deg"], i["elevation_m"], i["doy"]
    tmean = (i["tmax_c"] + i["tmin_c"]) / 2
    u2 = f.wind_speed_2m_from_height(i["wind_km_per_h_at_10m"] / 3.6, i["wind_measurement_height_m"])
    ra = f.extraterrestrial_radiation(lat, doy)
    n_day = f.daylight_hours(lat, doy)
    rs = f.solar_radiation_from_sunshine(i["sunshine_hours_n"], n_day, ra)
    res = f.daily_eto(
        tmax_c=i["tmax_c"], tmin_c=i["tmin_c"], rs_mj_m2_day=rs, u2_m_s=u2, doy=doy, latitude_deg=lat, elevation_m=z,
        rh_max_pct=i["rh_max_pct"], rh_min_pct=i["rh_min_pct"],
    )
    got = {
        "u2_m_s": u2, "pressure_kpa": f.atmospheric_pressure(z),
        "gamma_kpa_per_c": f.psychrometric_constant(f.atmospheric_pressure(z)),
        "delta_kpa_per_c": f.slope_saturation_vapour_pressure(tmean),
        "e0_tmax_kpa": f.saturation_vapour_pressure(i["tmax_c"]), "e0_tmin_kpa": f.saturation_vapour_pressure(i["tmin_c"]),
        "es_kpa": res.es_kpa, "ea_kpa": res.ea_kpa, "vpd_kpa": res.vpd_kpa,
        "ra_mj_m2_day": ra, "daylight_hours": n_day, "n_over_N": i["sunshine_hours_n"] / n_day,
        "rs_mj_m2_day": rs, "rso_mj_m2_day": res.rso_mj_m2_day, "rs_over_rso": rs / res.rso_mj_m2_day,
        "rns_mj_m2_day": res.rns_mj_m2_day, "rnl_mj_m2_day": res.rnl_mj_m2_day, "rn_mj_m2_day": res.rn_mj_m2_day,
        "eto_mm_day": res.eto_mm_day,
    }
    return got, res


@pytest.mark.parametrize("name", list(EX["ex18_uccle_daily_6_july"]["expected"]))
def test_example_18_uccle_each_quantity(name):
    got, _ = _ex18()
    check(name, got[name], EX["ex18_uccle_daily_6_july"]["expected"][name], "Example 18 Uccle")


def test_example_18_headline_eto_3_88():
    _, res = _ex18()
    assert abs(res.eto_mm_day - 3.88) <= 0.05
    assert "Eq.17" in res.ea_method
    assert not res.u2_floor_applied and not res.rs_rso_limited_to_1


# ---------------------------------------------------------------------------------------------
# Chapter 3 intermediate examples (independent checks of single functions)
# ---------------------------------------------------------------------------------------------
def test_ch3_example_2_pressure_and_gamma():
    e = EX["ch3_ex2_pressure_gamma"]
    p = f.atmospheric_pressure(e["inputs"]["elevation_m"]["value"])
    check("pressure_kpa", p, e["expected"]["pressure_kpa"], "Ch3 Ex2")
    check("gamma_kpa_per_c", f.psychrometric_constant(p), e["expected"]["gamma_kpa_per_c"], "Ch3 Ex2")


def test_ch3_example_3_mean_saturation_vapour_pressure():
    e = EX["ch3_ex3_mean_saturation_vapour_pressure"]
    tx, tn = e["inputs"]["tmax_c"]["value"], e["inputs"]["tmin_c"]["value"]
    check("e0_tmax_kpa", f.saturation_vapour_pressure(tx), e["expected"]["e0_tmax_kpa"], "Ch3 Ex3")
    check("e0_tmin_kpa", f.saturation_vapour_pressure(tn), e["expected"]["e0_tmin_kpa"], "Ch3 Ex3")
    check("es_kpa", f.mean_saturation_vapour_pressure(tx, tn), e["expected"]["es_kpa"], "Ch3 Ex3")
    # FAO-56's own warning: e0 at the mean temperature is LOWER than the mean of the extremes
    check("e0_at_mean_temperature_19.75_kpa", f.saturation_vapour_pressure(19.75), e["expected"]["e0_at_mean_temperature_19.75_kpa"], "Ch3 Ex3")
    assert f.saturation_vapour_pressure(19.75) < f.mean_saturation_vapour_pressure(tx, tn)


def test_ch3_examples_5_6_actual_vapour_pressure_from_rh():
    e = EX["ch3_ex5_ea_from_rh"]
    i = {k: v["value"] for k, v in e["inputs"].items()}
    check("e0_tmin_kpa", f.saturation_vapour_pressure(i["tmin_c"]), e["expected"]["e0_tmin_kpa"], "Ch3 Ex5")
    check("e0_tmax_kpa", f.saturation_vapour_pressure(i["tmax_c"]), e["expected"]["e0_tmax_kpa"], "Ch3 Ex5")
    ea17 = f.actual_vapour_pressure_from_rh_extremes(i["tmax_c"], i["tmin_c"], i["rh_max_pct"], i["rh_min_pct"])
    ea19 = f.actual_vapour_pressure_from_rh_mean(i["tmax_c"], i["tmin_c"], (i["rh_max_pct"] + i["rh_min_pct"]) / 2)
    check("ea_eq17_kpa", ea17, e["expected"]["ea_eq17_kpa"], "Ch3 Ex5")
    check("ea_eq19_kpa", ea19, e["expected"]["ea_eq19_kpa"], "Ch3 Ex5")
    es = f.mean_saturation_vapour_pressure(i["tmax_c"], i["tmin_c"])
    check("vpd_eq17_kpa", f.vapour_pressure_deficit(es, ea17), e["expected"]["vpd_eq17_kpa"], "Ch3 Ex6")


def test_ch3_examples_8_9_extraterrestrial_radiation_and_daylight():
    e = EX["ch3_ex8_9_ra_and_daylight"]
    lat, doy = e["inputs"]["latitude_deg"]["value"], e["inputs"]["doy"]["value"]
    check("dr", f.inverse_relative_distance(doy), e["expected"]["dr"], "Ch3 Ex8")
    check("declination_rad", f.solar_declination(doy), e["expected"]["declination_rad"], "Ch3 Ex8")
    check("sunset_hour_angle_rad", f.sunset_hour_angle(lat, doy), e["expected"]["sunset_hour_angle_rad"], "Ch3 Ex8")
    check("ra_mj_m2_day", f.extraterrestrial_radiation(lat, doy), e["expected"]["ra_mj_m2_day"], "Ch3 Ex8")
    check("daylight_hours", f.daylight_hours(lat, doy), e["expected"]["daylight_hours"], "Ch3 Ex9")


def test_ch3_example_10_solar_radiation_from_sunshine():
    e = EX["ch3_ex10_rs_from_sunshine"]
    lat, doy, n = (e["inputs"][k]["value"] for k in ("latitude_deg", "doy", "sunshine_hours_n"))
    ra, big_n = f.extraterrestrial_radiation(lat, doy), f.daylight_hours(lat, doy)
    check("ra_mj_m2_day", ra, e["expected"]["ra_mj_m2_day"], "Ch3 Ex10")
    check("daylight_hours", big_n, e["expected"]["daylight_hours"], "Ch3 Ex10")
    check("rs_mj_m2_day", f.solar_radiation_from_sunshine(n, big_n, ra), e["expected"]["rs_mj_m2_day"], "Ch3 Ex10")


def test_ch3_examples_11_12_net_radiation():
    e = EX["ch3_ex11_12_net_radiation"]
    i = {k: v["value"] for k, v in e["inputs"].items()}
    ratio = f.relative_shortwave_radiation(i["rs_mj_m2_day"], i["rso_mj_m2_day"])[0]
    check("rs_over_rso", ratio, e["expected"]["rs_over_rso"], "Ch3 Ex11")
    rnl = f.net_longwave_radiation(i["tmax_c"], i["tmin_c"], i["ea_kpa"], i["rs_mj_m2_day"], i["rso_mj_m2_day"])
    rns = f.net_shortwave_radiation(i["rs_mj_m2_day"])
    check("rnl_mj_m2_day", rnl, e["expected"]["rnl_mj_m2_day"], "Ch3 Ex11")
    check("rns_mj_m2_day", rns, e["expected"]["rns_mj_m2_day"], "Ch3 Ex12")
    check("rn_mj_m2_day", f.net_radiation(rns, rnl), e["expected"]["rn_mj_m2_day"], "Ch3 Ex12")


def test_ch3_example_14_wind_height_conversion():
    e = EX["ch3_ex14_wind_height"]
    u2 = f.wind_speed_2m_from_height(e["inputs"]["uz_m_s"]["value"], e["inputs"]["z_m"]["value"])
    check("u2_m_s", u2, e["expected"]["u2_m_s"], "Ch3 Ex14")


def test_wind_conversion_is_identity_at_2m_height_only_approximately_and_is_not_applied_to_ws2m():
    """Eq.47 at z = 2 m gives 4.87/ln(130.18) ~ 1.0: a double conversion of WS2M would be (almost) invisible.
    That is exactly why the pipeline never calls wind_speed_2m_from_height on POWER WS2M (see test_frozen_dataset)."""
    assert f.wind_speed_2m_from_height(3.0, 2.0) == pytest.approx(3.0, rel=0.01)
