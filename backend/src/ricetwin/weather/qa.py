"""Weather quality assurance for NASA POWER daily data.

HARD ERRORS  = values/structure that are invalid or physically impossible; processing that needs the data MUST stop.
WARNINGS     = unusual values that need a human look; processing may continue, the report records them.

No value is ever replaced, interpolated or dropped here. Thresholds are absolute physical bounds or explicit
review triggers (documented in docs/SCIENTIFIC_METHOD.md) - they are not agronomic limits.
"""
from __future__ import annotations

from collections import Counter
from dataclasses import dataclass, field
from datetime import date, timedelta
from typing import Any

import numpy as np

from ..eto.fao56 import clear_sky_radiation, extraterrestrial_radiation
from .errors import WeatherQualityError
from .power_client import PowerDataset, PowerRequest
from .power_params import PARAMETERS

ERROR, WARNING = "error", "warning"
MAX_DATES_LISTED = 25

# --- absolute physical bounds (hard errors) --------------------------------------------------------------
T_ABS_MIN, T_ABS_MAX = -90.0, 60.0  # recorded air-temperature extremes are -89.2 and 56.7 degC
RAIN_ABS_MAX = 2000.0  # mm/day; the world-record 24 h rainfall is 1825 mm
WIND_ABS_MAX = 100.0  # m/s daily mean
# --- review triggers (warnings) ---------------------------------------------------------------------------
RAIN_REVIEW = 200.0  # mm/day (was 300 before the first real-data look; lowered so BOTH 2020-06-14 and 2020-06-15 are flagged - review trigger only, data untouched)
WIND_REVIEW = 25.0  # m/s daily mean
TEMP_JUMP_REVIEW = 8.0  # degC day-to-day change of Tmax / Tmin / Tdew
STUCK_RUN_DAYS = 5  # identical consecutive values (not applied to precipitation, where zeros are normal)
DEW_ABOVE_MEAN_REVIEW = 1.0  # degC


@dataclass
class Issue:
    severity: str
    code: str
    message: str
    parameter: str | None = None
    dates: list[str] = field(default_factory=list)
    count: int = 0

    def to_dict(self) -> dict:
        return {
            "severity": self.severity, "code": self.code, "parameter": self.parameter,
            "count": self.count, "dates_listed": self.dates, "dates_truncated": self.count > len(self.dates),
            "message": self.message,
        }


@dataclass
class QualityReport:
    expected_start: str
    expected_end: str
    expected_records: int
    n_records: int
    issues: list[Issue]
    parameter_stats: dict[str, dict[str, Any]]
    leap_days_present: list[str]
    thresholds: dict[str, float]

    @property
    def errors(self) -> list[Issue]:
        return [i for i in self.issues if i.severity == ERROR]

    @property
    def warnings(self) -> list[Issue]:
        return [i for i in self.issues if i.severity == WARNING]

    @property
    def has_errors(self) -> bool:
        return bool(self.errors)

    def to_dict(self) -> dict:
        counts = Counter(f"{i.severity}:{i.code}" for i in self.issues)
        return {
            "expected_period": [self.expected_start, self.expected_end],
            "expected_records": self.expected_records,
            "n_records": self.n_records,
            "hard_error_issue_count": len(self.errors),
            "warning_issue_count": len(self.warnings),
            "flagged_record_counts_by_code": {
                f"{i.severity}:{i.code}" + (f":{i.parameter}" if i.parameter else ""): i.count for i in self.issues
            },
            "issue_type_counts": dict(counts),
            "leap_days_present": self.leap_days_present,
            "thresholds": self.thresholds,
            "parameter_stats": self.parameter_stats,
            "issues": [i.to_dict() for i in self.issues],
            "verdict": "FAIL: hard errors present" if self.has_errors else ("PASS with warnings" if self.warnings else "PASS"),
        }

    def require_usable(self, operation: str) -> None:
        if self.has_errors:
            codes = sorted({i.code for i in self.errors})
            raise WeatherQualityError(
                f"cannot {operation}: {len(self.errors)} hard weather-quality error type(s): {', '.join(codes)}. "
                "No values were filled, interpolated or dropped.",
                report=self,
            )


def _add(issues: list[Issue], severity: str, code: str, message: str, parameter: str | None, idx: np.ndarray | list[int], dates: list[date | None], keys: list[str]) -> None:
    idx = list(np.flatnonzero(idx)) if isinstance(idx, np.ndarray) and idx.dtype == bool else list(idx)
    if not idx:
        return
    listed = [(dates[i].isoformat() if dates[i] else f"key:{keys[i]}") for i in idx[:MAX_DATES_LISTED]]
    issues.append(Issue(severity, code, message, parameter, listed, len(idx)))


def assess(ds: PowerDataset, request: PowerRequest) -> QualityReport:
    issues: list[Issue] = []
    n = len(ds.date_keys)
    exp_days = [request.start + timedelta(days=i) for i in range(request.n_days)]
    keys = ds.date_keys

    # 1. structural issues found while parsing
    for pi in ds.parse_issues:
        code = pi["code"]
        issues.append(Issue(ERROR, code, f"{code}: {pi.get('key') or pi.get('parameter')}", pi.get("parameter"), [str(pi.get("key", ""))], 1))

    # 2. time standard and units
    if ds.time_standard != request.time_standard:
        issues.append(Issue(ERROR, "TIME_STANDARD_MISMATCH", f"response says {ds.time_standard}, requested {request.time_standard}", None, [], 1))
    for p in ds.parameters:
        want = PARAMETERS[p].units if p in PARAMETERS else None
        if want is not None and ds.units.get(p) != want:
            issues.append(Issue(ERROR, "UNIT_MISMATCH", f"{p}: units are {ds.units.get(p)!r}, expected {want!r}", p, [], 1))

    # 3. date completeness
    parsed = [d for d in ds.dates if d is not None]
    cnt = Counter(parsed)
    dup = [d for d, c in cnt.items() if c > 1]
    if dup:
        issues.append(Issue(ERROR, "DUPLICATE_DATE", f"{len(dup)} date(s) occur more than once", None, [d.isoformat() for d in sorted(dup)[:MAX_DATES_LISTED]], len(dup)))
    if parsed != sorted(parsed):
        issues.append(Issue(ERROR, "DATES_NOT_ASCENDING", "dates are not in ascending order", None, [], 1))
    missing = sorted(set(exp_days) - set(parsed))
    extra = sorted(set(parsed) - set(exp_days))
    if missing:
        issues.append(Issue(ERROR, "MISSING_DATE", f"{len(missing)} expected date(s) absent from the response (not interpolated)", None, [d.isoformat() for d in missing[:MAX_DATES_LISTED]], len(missing)))
    if extra:
        issues.append(Issue(ERROR, "UNEXPECTED_DATE", f"{len(extra)} date(s) outside the requested period", None, [d.isoformat() for d in extra[:MAX_DATES_LISTED]], len(extra)))
    leap_days = [d.isoformat() for d in parsed if d.month == 2 and d.day == 29]

    # 4. per-parameter value checks (finite, non-fill values only for physical rules)
    fill_values = {ds.fill_value, -999.0}
    stats: dict[str, dict[str, Any]] = {}
    valid: dict[str, np.ndarray] = {}
    for p in ds.parameters:
        v = ds.values[p]
        is_fill = np.isin(v, list(fill_values))
        is_null = ~np.isfinite(v)
        _add(issues, ERROR, "FILL_VALUE", f"{p}: documented POWER fill value (-999) present - data missing, NOT replaced", p, is_fill & ~is_null, ds.dates, keys)
        _add(issues, ERROR, "NULL_OR_NONFINITE", f"{p}: null / NaN / infinite value", p, is_null, ds.dates, keys)
        ok = ~is_fill & ~is_null
        valid[p] = np.where(ok, v, np.nan)
        stats[p] = {
            "units": ds.units.get(p), "n_total": int(v.size), "n_valid": int(ok.sum()), "n_fill": int((is_fill & ~is_null).sum()),
            "n_null_or_nonfinite": int(is_null.sum()),
            "min": float(np.nanmin(valid[p])) if ok.any() else None, "max": float(np.nanmax(valid[p])) if ok.any() else None,
            "mean": float(np.nanmean(valid[p])) if ok.any() else None,
        }

    def get(p: str) -> np.ndarray | None:
        return valid.get(p)

    with np.errstate(invalid="ignore"):
        for p in ("T2M_MAX", "T2M_MIN", "T2MDEW"):
            a = get(p)
            if a is not None:
                _add(issues, ERROR, "TEMPERATURE_OUT_OF_PHYSICAL_RANGE", f"{p} outside [{T_ABS_MIN}, {T_ABS_MAX}] degC", p, (a < T_ABS_MIN) | (a > T_ABS_MAX), ds.dates, keys)
                d = np.abs(np.diff(a))
                jump = np.concatenate([[False], d > TEMP_JUMP_REVIEW])
                _add(issues, WARNING, "TEMPERATURE_DAY_TO_DAY_JUMP", f"{p} changes by more than {TEMP_JUMP_REVIEW} degC from the previous day (review)", p, jump, ds.dates, keys)
        tx, tn, td = get("T2M_MAX"), get("T2M_MIN"), get("T2MDEW")
        if tx is not None and tn is not None:
            _add(issues, ERROR, "TMAX_BELOW_TMIN", "T2M_MAX < T2M_MIN", "T2M_MAX", tx < tn, ds.dates, keys)
            _add(issues, WARNING, "TMAX_EQUALS_TMIN", "zero diurnal range (T2M_MAX == T2M_MIN)", "T2M_MAX", tx == tn, ds.dates, keys)
        if td is not None and tx is not None:
            _add(issues, ERROR, "DEWPOINT_ABOVE_TMAX", "dew point exceeds the daily maximum temperature (super-saturation)", "T2MDEW", td > tx, ds.dates, keys)
            if tn is not None:
                _add(issues, WARNING, "DEWPOINT_ABOVE_TMEAN", f"dew point exceeds (Tmax+Tmin)/2 by more than {DEW_ABOVE_MEAN_REVIEW} degC (review)", "T2MDEW", td > (tx + tn) / 2 + DEW_ABOVE_MEAN_REVIEW, ds.dates, keys)
        a = get("RH2M")
        if a is not None:
            _add(issues, ERROR, "RH_OUT_OF_RANGE", "RH2M outside 0-100 %", "RH2M", (a < 0) | (a > 100), ds.dates, keys)
        a = get("WS2M")
        if a is not None:
            _add(issues, ERROR, "NEGATIVE_WIND", "WS2M < 0", "WS2M", a < 0, ds.dates, keys)
            _add(issues, ERROR, "WIND_ABOVE_PHYSICAL_MAX", f"WS2M > {WIND_ABS_MAX} m/s", "WS2M", a > WIND_ABS_MAX, ds.dates, keys)
            _add(issues, WARNING, "WIND_VERY_HIGH", f"WS2M > {WIND_REVIEW} m/s daily mean (review)", "WS2M", a > WIND_REVIEW, ds.dates, keys)
        a = get("PRECTOTCORR")
        if a is not None:
            _add(issues, ERROR, "NEGATIVE_PRECIPITATION", "PRECTOTCORR < 0", "PRECTOTCORR", a < 0, ds.dates, keys)
            _add(issues, ERROR, "PRECIPITATION_ABOVE_PHYSICAL_MAX", f"PRECTOTCORR > {RAIN_ABS_MAX} mm/day", "PRECTOTCORR", a > RAIN_ABS_MAX, ds.dates, keys)
            _add(issues, WARNING, "PRECIPITATION_VERY_HIGH", f"PRECTOTCORR > {RAIN_REVIEW} mm/day (review)", "PRECTOTCORR", a > RAIN_REVIEW, ds.dates, keys)
        a = get("ALLSKY_SFC_SW_DWN")
        if a is not None:
            _add(issues, ERROR, "NEGATIVE_SOLAR_RADIATION", "ALLSKY_SFC_SW_DWN < 0", "ALLSKY_SFC_SW_DWN", a < 0, ds.dates, keys)
            if all(d is not None for d in ds.dates):
                doy = np.array([d.timetuple().tm_yday for d in ds.dates], dtype=float)
                lat = request.latitude
                ra = np.asarray(extraterrestrial_radiation(lat, doy))
                _add(issues, ERROR, "SOLAR_EXCEEDS_EXTRATERRESTRIAL", "daily surface shortwave exceeds extraterrestrial radiation Ra (impossible)", "ALLSKY_SFC_SW_DWN", a > ra * (1 + 1e-9), ds.dates, keys)
                rso = np.asarray(clear_sky_radiation(ra, 0.0))
                _add(issues, WARNING, "SOLAR_ABOVE_CLEAR_SKY_ESTIMATE", "Rs > Rso(z=0) = 0.75 Ra; FAO-56 limits Rs/Rso to 1.0 in the longwave term (review)", "ALLSKY_SFC_SW_DWN", a > rso, ds.dates, keys)
        for p in ("T2M_MAX", "T2M_MIN", "T2MDEW", "RH2M", "WS2M", "ALLSKY_SFC_SW_DWN"):
            a = get(p)
            if a is not None and a.size >= STUCK_RUN_DAYS:
                same = np.concatenate([[False], (a[1:] == a[:-1]) & np.isfinite(a[1:])])
                run = np.zeros(a.size, dtype=bool)
                streak = 0
                for i, s in enumerate(same):
                    streak = streak + 1 if s else 0
                    if streak >= STUCK_RUN_DAYS - 1:
                        run[i - streak: i + 1] = True
                _add(issues, WARNING, "STUCK_VALUE_RUN", f"{p}: {STUCK_RUN_DAYS}+ identical consecutive values (review)", p, run, ds.dates, keys)

    return QualityReport(
        expected_start=request.start.isoformat(), expected_end=request.end.isoformat(), expected_records=request.n_days,
        n_records=n, issues=issues, parameter_stats=stats, leap_days_present=leap_days,
        thresholds={
            "T_ABS_MIN_C": T_ABS_MIN, "T_ABS_MAX_C": T_ABS_MAX, "RAIN_ABS_MAX_MM": RAIN_ABS_MAX, "WIND_ABS_MAX_MS": WIND_ABS_MAX,
            "RAIN_REVIEW_MM": RAIN_REVIEW, "WIND_REVIEW_MS": WIND_REVIEW, "TEMP_JUMP_REVIEW_C": TEMP_JUMP_REVIEW,
            "STUCK_RUN_DAYS": STUCK_RUN_DAYS, "DEW_ABOVE_MEAN_REVIEW_C": DEW_ABOVE_MEAN_REVIEW,
        },
    )
