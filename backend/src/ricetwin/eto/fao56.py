"""FAO-56 daily Penman-Monteith reference evapotranspiration (ETo), written from the published equations.

Reference: Allen, R.G., Pereira, L.S., Raes, D., Smith, M. (1998) Crop evapotranspiration - Guidelines for
computing crop water requirements. FAO Irrigation and Drainage Paper 56, chapters 2-4
(https://www.fao.org/4/x0490e/x0490e00.htm). Equation numbers below are FAO-56's.

Units (SI-based, as in FAO-56): temperature degC, pressure kPa, radiation MJ m-2 day-1, wind m s-1,
elevation m, latitude degrees (north positive), ETo mm day-1.  No intermediate rounding anywhere.

Every function validates its inputs and raises EToInputError with a descriptive message instead of
returning NaN or silently correcting data.  Functions accept Python scalars or NumPy arrays.
"""
from __future__ import annotations

from dataclasses import dataclass
from typing import Any

import numpy as np

# ---- constants (FAO-56) -------------------------------------------------------------------------
GSC = 0.0820  # solar constant, MJ m-2 min-1
SIGMA = 4.903e-9  # Stefan-Boltzmann constant, MJ K-4 m-2 day-1
ALBEDO_GRASS = 0.23  # reference grass albedo (Ch.2 / Eq. 38)
KELVIN = 273.16  # used in Eq. 39 (FAO-56 uses 273.16 there)
KELVIN_ETO = 273.0  # used in Eq. 6 air density term (T + 273)
U2_MIN = 0.5  # FAO-56 Ch.3: "u2 should be limited to about u2 >= 0.5 m/s when used in the ETo equation"
GAMMA_COEF = 0.665e-3  # Eq. 8: gamma = 0.665e-3 * P


class EToInputError(ValueError):
    """Invalid, missing, non-finite or physically impossible input to an ETo function."""


def _arr(name: str, value: Any, lo: float | None = None, hi: float | None = None, lo_open: bool = False) -> np.ndarray:
    if value is None:
        raise EToInputError(f"{name} is missing (None)")
    try:
        a = np.asarray(value, dtype=float)
    except (TypeError, ValueError) as exc:
        raise EToInputError(f"{name} is not numeric: {value!r}") from exc
    bad = ~np.isfinite(a)
    if bad.any():
        raise EToInputError(f"{name} contains {int(bad.sum())} non-finite value(s) (NaN/inf/missing); first at index {_first(bad)}")
    if lo is not None:
        viol = a <= lo if lo_open else a < lo
        if viol.any():
            raise EToInputError(f"{name} below valid range ({'>' if lo_open else '>='} {lo}); first offending value {_pick(a, viol)} at index {_first(viol)}")
    if hi is not None:
        viol = a > hi
        if viol.any():
            raise EToInputError(f"{name} above valid range (<= {hi}); first offending value {_pick(a, viol)} at index {_first(viol)}")
    return a


def _first(mask: np.ndarray) -> Any:
    idx = np.argwhere(mask)
    return tuple(int(i) for i in idx[0]) if mask.ndim else 0


def _pick(a: np.ndarray, mask: np.ndarray) -> float:
    return float(a[mask].flat[0]) if a.ndim else float(a)


def _out(x: np.ndarray | float) -> Any:
    x = np.asarray(x)
    return float(x) if x.ndim == 0 else x


# ---- temperature / vapour pressure --------------------------------------------------------------
T_MIN_C, T_MAX_C = -90.0, 60.0  # absolute physical air-temperature bounds (not agronomic limits)


def saturation_vapour_pressure(t_c: Any) -> Any:
    """Eq. 11: e0(T) = 0.6108 exp(17.27 T / (T + 237.3))   [kPa]."""
    t = _arr("temperature", t_c, T_MIN_C, T_MAX_C)
    return _out(0.6108 * np.exp(17.27 * t / (t + 237.3)))


def mean_saturation_vapour_pressure(tmax_c: Any, tmin_c: Any) -> Any:
    """Eq. 12: es = [e0(Tmax) + e0(Tmin)] / 2   [kPa]."""
    tmax = _arr("tmax", tmax_c, T_MIN_C, T_MAX_C)
    tmin = _arr("tmin", tmin_c, T_MIN_C, T_MAX_C)
    if (tmax < tmin).any():
        raise EToInputError("tmax is below tmin")
    return _out((saturation_vapour_pressure(tmax) + saturation_vapour_pressure(tmin)) / 2.0)


def slope_saturation_vapour_pressure(t_mean_c: Any) -> Any:
    """Eq. 13: Delta = 4098 e0(T) / (T + 237.3)^2   [kPa degC-1]; T is the mean air temperature."""
    t = _arr("t_mean", t_mean_c, T_MIN_C, T_MAX_C)
    return _out(4098.0 * saturation_vapour_pressure(t) / (t + 237.3) ** 2)


def actual_vapour_pressure_from_dewpoint(tdew_c: Any) -> Any:
    """Eq. 14: ea = e0(Tdew)   [kPa]."""
    return saturation_vapour_pressure(tdew_c)


def actual_vapour_pressure_from_rh_extremes(tmax_c: Any, tmin_c: Any, rh_max: Any, rh_min: Any) -> Any:
    """Eq. 17: ea = [e0(Tmin) RHmax/100 + e0(Tmax) RHmin/100] / 2   [kPa]."""
    tmax = _arr("tmax", tmax_c, T_MIN_C, T_MAX_C)
    tmin = _arr("tmin", tmin_c, T_MIN_C, T_MAX_C)
    rhx = _arr("rh_max", rh_max, 0.0, 100.0)
    rhn = _arr("rh_min", rh_min, 0.0, 100.0)
    if (rhn > rhx).any():
        raise EToInputError("rh_min exceeds rh_max")
    return _out((saturation_vapour_pressure(tmin) * rhx / 100.0 + saturation_vapour_pressure(tmax) * rhn / 100.0) / 2.0)


def actual_vapour_pressure_from_rh_mean(tmax_c: Any, tmin_c: Any, rh_mean: Any) -> Any:
    """Eq. 19: ea = es * RHmean / 100   [kPa]  (FAO-56: less desirable than Eq. 14/17)."""
    rh = _arr("rh_mean", rh_mean, 0.0, 100.0)
    return _out(np.asarray(mean_saturation_vapour_pressure(tmax_c, tmin_c)) * rh / 100.0)


def vapour_pressure_deficit(es: Any, ea: Any) -> Any:
    """es - ea [kPa]. Raises if ea exceeds es by more than numerical noise (never silently clamps)."""
    es_a = _arr("es", es, 0.0)
    ea_a = _arr("ea", ea, 0.0)
    vpd = es_a - ea_a
    if (vpd < -1e-9).any():
        raise EToInputError(
            f"actual vapour pressure exceeds saturation vapour pressure (ea > es) in {int((vpd < -1e-9).sum())} case(s); "
            f"first: es={_pick(es_a, vpd < -1e-9) if es_a.ndim else float(es_a)}, ea={_pick(ea_a, vpd < -1e-9)}"
        )
    return _out(np.maximum(vpd, 0.0))


# ---- pressure / psychrometric constant -----------------------------------------------------------
Z_MIN_M, Z_MAX_M = -430.0, 9000.0  # Dead Sea shore ... above Everest; beyond this the standard-atmosphere formula is meaningless


def atmospheric_pressure(z_m: Any) -> Any:
    """Eq. 7: P = 101.3 [(293 - 0.0065 z) / 293]^5.26   [kPa]."""
    z = _arr("elevation_m", z_m, Z_MIN_M, Z_MAX_M)
    return _out(101.3 * ((293.0 - 0.0065 * z) / 293.0) ** 5.26)


def psychrometric_constant(pressure_kpa: Any) -> Any:
    """Eq. 8: gamma = 0.665e-3 P   [kPa degC-1]."""
    p = _arr("pressure_kpa", pressure_kpa, 0.0, lo_open=True)
    return _out(GAMMA_COEF * p)


WIND_HEIGHT_MIN_M = 0.5  # sanity bound for Eq. 47 (not an FAO number): the log profile diverges near z = 0.0955 m


# ---- wind ------------------------------------------------------------------------------------------
def wind_speed_2m_from_height(uz: Any, z_m: Any) -> Any:
    """Eq. 47: u2 = uz 4.87 / ln(67.8 z - 5.42).  ONLY for wind measured at a height z != 2 m.

    NASA POWER WS2M is already a 2 m wind speed: do NOT pass it through this function (double conversion).
    """
    u = _arr("uz", uz, 0.0)
    z = _arr("z_m", z_m, 0.0, lo_open=True)
    if (z < WIND_HEIGHT_MIN_M).any():
        raise EToInputError(
            f"measurement height too small for the logarithmic wind profile (< {WIND_HEIGHT_MIN_M} m; project sanity bound, "
            "the profile diverges as 67.8 z - 5.42 -> 1)"
        )
    return _out(u * 4.87 / np.log(67.8 * z - 5.42))


# ---- astronomy / radiation ---------------------------------------------------------------------------
def _lat_doy(latitude_deg: Any, doy: Any) -> tuple[np.ndarray, np.ndarray]:
    lat = _arr("latitude_deg", latitude_deg, -90.0, 90.0)
    j = _arr("day_of_year", doy, 1.0, 366.0)
    if (j != np.floor(j)).any():
        raise EToInputError("day_of_year must be an integer 1..366")
    return lat, j


def inverse_relative_distance(doy: Any) -> Any:
    """Eq. 23: dr = 1 + 0.033 cos(2 pi J / 365)."""
    j = _arr("day_of_year", doy, 1.0, 366.0)
    return _out(1.0 + 0.033 * np.cos(2.0 * np.pi * j / 365.0))


def solar_declination(doy: Any) -> Any:
    """Eq. 24: delta = 0.409 sin(2 pi J / 365 - 1.39)   [rad]."""
    j = _arr("day_of_year", doy, 1.0, 366.0)
    return _out(0.409 * np.sin(2.0 * np.pi * j / 365.0 - 1.39))


def sunset_hour_angle(latitude_deg: Any, doy: Any) -> Any:
    """Eq. 25: ws = arccos(-tan(phi) tan(delta))  [rad].

    For polar day / polar night the argument leaves [-1, 1]; it is limited to that interval, giving
    ws = pi (24 h daylight) or ws = 0 (no sun), the physically correct limits.
    """
    lat, j = _lat_doy(latitude_deg, doy)
    phi = np.radians(lat)
    delta = np.asarray(solar_declination(j))
    arg = np.clip(-np.tan(phi) * np.tan(delta), -1.0, 1.0)
    return _out(np.arccos(arg))


def daylight_hours(latitude_deg: Any, doy: Any) -> Any:
    """Eq. 34: N = 24 ws / pi   [h]."""
    return _out(24.0 * np.asarray(sunset_hour_angle(latitude_deg, doy)) / np.pi)


def extraterrestrial_radiation(latitude_deg: Any, doy: Any) -> Any:
    """Eq. 21: Ra = (24*60/pi) Gsc dr [ws sin(phi) sin(delta) + cos(phi) cos(delta) sin(ws)]  [MJ m-2 day-1]."""
    lat, j = _lat_doy(latitude_deg, doy)
    phi = np.radians(lat)
    delta = np.asarray(solar_declination(j))
    ws = np.asarray(sunset_hour_angle(lat, j))
    dr = np.asarray(inverse_relative_distance(j))
    ra = (24.0 * 60.0 / np.pi) * GSC * dr * (ws * np.sin(phi) * np.sin(delta) + np.cos(phi) * np.cos(delta) * np.sin(ws))
    return _out(np.maximum(ra, 0.0))  # tiny negative round-off at the polar-night limit only


def solar_radiation_from_sunshine(n_hours: Any, daylight_h: Any, ra: Any, a_s: float = 0.25, b_s: float = 0.50) -> Any:
    """Eq. 35: Rs = (as + bs n/N) Ra. Provided for the FAO-56 worked examples; the pipeline uses POWER Rs instead."""
    n = _arr("n_hours", n_hours, 0.0)
    nn = _arr("daylight_h", daylight_h, 0.0, lo_open=True)
    if (n > nn * (1 + 1e-9)).any():
        raise EToInputError("sunshine duration n exceeds daylight duration N")
    return _out((a_s + b_s * n / nn) * np.asarray(_arr("ra", ra, 0.0)))


def clear_sky_radiation(ra: Any, z_m: Any) -> Any:
    """Eq. 37: Rso = (0.75 + 2e-5 z) Ra   [MJ m-2 day-1]  (used when as, bs are not calibrated)."""
    r = _arr("ra", ra, 0.0)
    z = _arr("elevation_m", z_m, Z_MIN_M, Z_MAX_M)
    return _out((0.75 + 2e-5 * z) * r)


def net_shortwave_radiation(rs: Any, albedo: float = ALBEDO_GRASS) -> Any:
    """Eq. 38: Rns = (1 - alpha) Rs  [MJ m-2 day-1]."""
    if not 0.0 <= albedo <= 1.0:
        raise EToInputError(f"albedo {albedo} outside [0, 1]")
    return _out((1.0 - albedo) * np.asarray(_arr("rs", rs, 0.0)))


def relative_shortwave_radiation(rs: Any, rso: Any) -> tuple[Any, Any]:
    """Rs/Rso limited to <= 1.0 (FAO-56 Ch.3: 'must be limited so that Rs/Rso <= 1.0'). No lower limit in FAO-56.

    Returns (ratio_used, was_limited). A radiation value above clear-sky is reported through `was_limited`.
    """
    r = _arr("rs", rs, 0.0)
    rs0 = _arr("rso", rso, 0.0, lo_open=True)  # Rso = 0 only in polar night, where Rs/Rso is undefined
    raw = r / rs0
    return _out(np.minimum(raw, 1.0)), _out(raw > 1.0)


def net_longwave_radiation(tmax_c: Any, tmin_c: Any, ea: Any, rs: Any, rso: Any) -> Any:
    """Eq. 39: Rnl = sigma [(Tmax,K^4 + Tmin,K^4)/2] (0.34 - 0.14 sqrt(ea)) (1.35 Rs/Rso - 0.35)  [MJ m-2 day-1]."""
    tmax = _arr("tmax", tmax_c, T_MIN_C, T_MAX_C)
    tmin = _arr("tmin", tmin_c, T_MIN_C, T_MAX_C)
    if (tmax < tmin).any():
        raise EToInputError("tmax is below tmin")
    ea_a = _arr("ea", ea, 0.0)
    ratio = np.asarray(relative_shortwave_radiation(rs, rso)[0])
    st = SIGMA * (((tmax + KELVIN) ** 4 + (tmin + KELVIN) ** 4) / 2.0)
    return _out(st * (0.34 - 0.14 * np.sqrt(ea_a)) * (1.35 * ratio - 0.35))


def net_radiation(rns: Any, rnl: Any) -> Any:
    """Eq. 40: Rn = Rns - Rnl  [MJ m-2 day-1]."""
    return _out(np.asarray(_arr("rns", rns)) - np.asarray(_arr("rnl", rnl)))


def penman_monteith_eto(t_mean_c: Any, rn: Any, g: Any, u2: Any, es: Any, ea: Any, delta: Any, gamma: Any) -> Any:
    """Eq. 6: ETo = [0.408 D (Rn-G) + gamma 900/(T+273) u2 (es-ea)] / [D + gamma (1 + 0.34 u2)]  [mm day-1].

    u2 is used exactly as given: apply the 0.5 m/s floor BEFORE calling (see daily_eto)."""
    t = _arr("t_mean", t_mean_c, T_MIN_C, T_MAX_C)
    u = _arr("u2", u2, 0.0)
    d = _arr("delta", delta, 0.0)
    gm = _arr("gamma", gamma, 0.0, lo_open=True)
    num = 0.408 * d * (np.asarray(_arr("rn", rn)) - np.asarray(_arr("g", g))) + gm * (900.0 / (t + KELVIN_ETO)) * u * (
        np.asarray(_arr("es", es)) - np.asarray(_arr("ea", ea))
    )
    den = d + gm * (1.0 + 0.34 * u)
    return _out(num / den)


# ---- high-level daily calculation -----------------------------------------------------------------------
@dataclass(frozen=True)
class EToResult:
    eto_mm_day: Any
    t_mean_c: Any
    es_kpa: Any
    ea_kpa: Any
    vpd_kpa: Any
    delta_kpa_per_c: Any
    pressure_kpa: Any
    gamma_kpa_per_c: Any
    ra_mj_m2_day: Any
    daylight_hours: Any
    rso_mj_m2_day: Any
    rs_mj_m2_day: Any
    rs_rso_raw: Any
    rs_rso_limited_to_1: Any  # bool(s): True where Rs/Rso exceeded 1.0 and FAO-56's limit was applied
    rns_mj_m2_day: Any
    rnl_mj_m2_day: Any
    rn_mj_m2_day: Any
    g_mj_m2_day: Any
    u2_used_m_s: Any
    u2_floor_applied: Any  # bool(s): True where u2 < 0.5 m/s and FAO-56's floor was applied
    ea_method: str


def daily_eto(
    *,
    tmax_c: Any,
    tmin_c: Any,
    rs_mj_m2_day: Any,
    u2_m_s: Any,
    doy: Any,
    latitude_deg: Any,
    elevation_m: Any,
    tdew_c: Any = None,
    rh_max_pct: Any = None,
    rh_min_pct: Any = None,
    rh_mean_pct: Any = None,
    ea_kpa: Any = None,
    g_mj_m2_day: Any = 0.0,
    u2_floor: float | None = U2_MIN,
) -> EToResult:
    """FAO-56 daily Penman-Monteith ETo with the actual-vapour-pressure method made explicit.

    Exactly ONE of these humidity inputs must be supplied (no RHmax/RHmin is ever invented):
      tdew_c                     -> Eq. 14
      rh_max_pct + rh_min_pct    -> Eq. 17
      rh_mean_pct                -> Eq. 19
      ea_kpa                     -> used as given
    Daily soil heat flux G = 0 (Eq. 42) unless a value is passed. Wind u2 must already be at 2 m height.
    """
    tmax = _arr("tmax_c", tmax_c, T_MIN_C, T_MAX_C)
    tmin = _arr("tmin_c", tmin_c, T_MIN_C, T_MAX_C)
    if (tmax < tmin).any():
        raise EToInputError("tmax_c is below tmin_c")
    rs = _arr("rs_mj_m2_day", rs_mj_m2_day, 0.0)
    u2 = _arr("u2_m_s", u2_m_s, 0.0)
    lat, j = _lat_doy(latitude_deg, doy)
    z = _arr("elevation_m", elevation_m, Z_MIN_M, Z_MAX_M)

    groups = {
        "tdew_c": tdew_c is not None,
        "rh_max_pct+rh_min_pct": rh_max_pct is not None or rh_min_pct is not None,
        "rh_mean_pct": rh_mean_pct is not None,
        "ea_kpa": ea_kpa is not None,
    }
    chosen = [k for k, v in groups.items() if v]
    if len(chosen) != 1:
        raise EToInputError(
            "provide exactly one humidity input among tdew_c | rh_max_pct+rh_min_pct | rh_mean_pct | ea_kpa; "
            f"got {chosen or 'none'}. RHmax/RHmin are never fabricated from a mean."
        )
    es = np.asarray(mean_saturation_vapour_pressure(tmax, tmin))
    if tdew_c is not None:
        ea = np.asarray(actual_vapour_pressure_from_dewpoint(tdew_c))
        method = "FAO-56 Eq.14: ea = e0(Tdew), Tdew supplied as a daily value"
    elif rh_max_pct is not None or rh_min_pct is not None:
        if rh_max_pct is None or rh_min_pct is None:
            raise EToInputError("rh_max_pct and rh_min_pct must be supplied together")
        ea = np.asarray(actual_vapour_pressure_from_rh_extremes(tmax, tmin, rh_max_pct, rh_min_pct))
        method = "FAO-56 Eq.17: ea from RHmax and RHmin"
    elif rh_mean_pct is not None:
        ea = np.asarray(actual_vapour_pressure_from_rh_mean(tmax, tmin, rh_mean_pct))
        method = "FAO-56 Eq.19: ea = es * RHmean / 100 (less desirable than Eq.14/17)"
    else:
        ea = np.asarray(_arr("ea_kpa", ea_kpa, 0.0))
        method = "ea supplied directly (e.g. measured)"
    vpd = np.asarray(vapour_pressure_deficit(es, ea))

    t_mean = (tmax + tmin) / 2.0  # FAO-56 Ch.3: Tmean for 24 h = mean of Tmax and Tmin
    p = np.asarray(atmospheric_pressure(z))
    gamma = np.asarray(psychrometric_constant(p))
    delta = np.asarray(slope_saturation_vapour_pressure(t_mean))
    ra = np.asarray(extraterrestrial_radiation(lat, j))
    n_h = np.asarray(daylight_hours(lat, j))
    rso = np.asarray(clear_sky_radiation(ra, z))
    if (rs > ra * (1 + 1e-9)).any():
        raise EToInputError(
            f"rs_mj_m2_day exceeds extraterrestrial radiation Ra in {int((rs > ra * (1 + 1e-9)).sum())} case(s): physically impossible"
        )
    ratio_used, limited = relative_shortwave_radiation(rs, rso)
    raw_ratio = rs / np.where(np.asarray(rso) > 0, rso, np.nan)
    rns = np.asarray(net_shortwave_radiation(rs))
    rnl = np.asarray(net_longwave_radiation(tmax, tmin, ea, rs, rso))
    rn = np.asarray(net_radiation(rns, rnl))
    g = np.asarray(_arr("g_mj_m2_day", g_mj_m2_day))

    if u2_floor is not None:
        u2_used = np.maximum(u2, u2_floor)
        floor_applied = u2 < u2_floor
    else:
        u2_used, floor_applied = u2, np.zeros_like(u2, dtype=bool)

    eto = np.asarray(penman_monteith_eto(t_mean, rn, g, u2_used, es, ea, delta, gamma))
    return EToResult(
        eto_mm_day=_out(eto), t_mean_c=_out(t_mean), es_kpa=_out(es), ea_kpa=_out(ea), vpd_kpa=_out(vpd),
        delta_kpa_per_c=_out(delta), pressure_kpa=_out(p), gamma_kpa_per_c=_out(gamma), ra_mj_m2_day=_out(ra),
        daylight_hours=_out(n_h), rso_mj_m2_day=_out(rso), rs_mj_m2_day=_out(rs), rs_rso_raw=_out(raw_ratio),
        rs_rso_limited_to_1=_out(np.asarray(limited)), rns_mj_m2_day=_out(rns), rnl_mj_m2_day=_out(rnl),
        rn_mj_m2_day=_out(rn), g_mj_m2_day=_out(g), u2_used_m_s=_out(u2_used), u2_floor_applied=_out(floor_applied),
        ea_method=method,
    )


def day_of_year(year: int, month: int, day: int) -> int:
    """Integer day of year 1..366 (leap years give 366)."""
    return int((np.datetime64(f"{year:04d}-{month:02d}-{day:02d}") - np.datetime64(f"{year:04d}-01-01")).astype(int)) + 1

