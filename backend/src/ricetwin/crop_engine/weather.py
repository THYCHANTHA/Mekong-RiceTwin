"""Bridge between the frozen weather dataset (Day 3) and the engine contract.

* `verify_site_correspondence` proves that the dataset's embedded request, coordinates, hashes and location evidence belong to
  the approved study point BEFORE any of its numbers are used.
* `load_weather_series` returns a `WeatherSeries` built only from verified, frozen files.
* `apply_modifications` is the ONLY way scenarios change weather; every change is recorded in the series and in the request.
"""
from __future__ import annotations

import json
import math
from datetime import date, timedelta
from pathlib import Path
from typing import Any

from ..weather.dataset import load_frozen
from .exceptions import FieldError, WeatherDataError
from .models import WeatherBinding, WeatherModification, WeatherSeries

APPROVED_LATITUDE = 11.55
APPROVED_LONGITUDE = 105.47
APPROVED_ADMIN = {"province": ("Prey Veng", "KH14"), "district": ("Svay Antor", "KH1413"), "commune": ("Angkor Tret", "KH141301")}
COLUMN_MAP = {"MinTemp": "T2M_MIN", "MaxTemp": "T2M_MAX", "Precipitation": "PRECTOTCORR", "ReferenceET": "eto_mm_day"}
ENGINE_ETO_MIN = 0.1  # AquaCrop-OSPy's prepare_weather clips ET0 at 0.1 mm/day (divide-by-zero guard); we refuse instead of clipping


def verify_site_correspondence(directory: str | Path, latitude: float = APPROVED_LATITUDE, longitude: float = APPROVED_LONGITUDE) -> dict[str, Any]:
    """Return a dict of named checks; raise WeatherDataError if ANY check fails (the dataset is then not used)."""
    d = Path(directory)
    fw = load_frozen(d)  # verifies every SHA-256 in MANIFEST.sha256 first (CacheIntegrityError on mismatch)
    raw = json.loads(fw.raw)
    meta = json.loads((d / "retrieval_metadata.json").read_text(encoding="utf-8"))
    loc = json.loads((d / "location_verification.json").read_text(encoding="utf-8"))
    elev = json.loads((d / "elevation_verification.json").read_text(encoding="utf-8"))
    lat_s, lon_s = f"{latitude:g}", f"{longitude:g}"
    checks: dict[str, bool] = {
        "manifest_sha256_all_files_verified": True,
        "request_json_latitude_longitude": (fw.request["query"]["latitude"], fw.request["query"]["longitude"]) == (lat_s, lon_s),
        "retrieval_metadata_query_latitude_longitude": (meta["query"]["latitude"], meta["query"]["longitude"]) == (lat_s, lon_s),
        "retrieval_url_contains_coordinates": f"latitude={lat_s}" in meta["request_url"] and f"longitude={lon_s}" in meta["request_url"],
        "raw_response_geometry_coordinates": [round(raw["geometry"]["coordinates"][0], 6), round(raw["geometry"]["coordinates"][1], 6)] == [longitude, latitude],
        "site_json_coordinates": (fw.site["latitude"], fw.site["longitude"]) == (latitude, longitude),
        "location_evidence_coordinates": (loc["queried_coordinate"]["latitude"], loc["queried_coordinate"]["longitude"]) == (latitude, longitude),
        "location_evidence_verdict_ok": str(loc["verdict"]).startswith("OK"),
        "elevation_evidence_coordinates": (elev["queried_coordinate"]["latitude"], elev["queried_coordinate"]["longitude"]) == (latitude, longitude),
        "time_standard_lst": meta["time_standard"] == "LST" and fw.request["query"]["time-standard"] == "LST" and raw["header"]["time_standard"] == "LST",
        "community_ag": fw.request["query"]["community"] == "AG",
        "period_2019_2023": (fw.request["query"]["start"], fw.request["query"]["end"]) == ("20190101", "20231231"),
    }
    for level, (name, code) in APPROVED_ADMIN.items():
        hit = loc["matches"][level]
        checks[f"admin_{level}_{name.replace(' ', '_')}_{code}"] = len(hit) == 1 and hit[0]["properties"]["hrname"] == name and hit[0]["properties"]["hrpcode"] == code and hit[0]["where"] == "inside"
    failed = [k for k, ok in checks.items() if not ok]
    if failed:
        raise WeatherDataError([FieldError("weather_dataset", f"dataset {d.name} does not correspond to the approved point ({latitude}, {longitude}); failed checks: {failed}")])
    return {"dataset_dir": d.name, "checks": checks, "manifest": fw.manifest, "site": fw.site, "elevation_m_used_for_eto": elev["point_value_m"]}


def load_weather_series(directory: str | Path, latitude: float = APPROVED_LATITUDE, longitude: float = APPROVED_LONGITUDE) -> WeatherSeries:
    report = verify_site_correspondence(directory, latitude, longitude)
    fw = load_frozen(directory)
    t = fw.table
    from datetime import date as _d

    dates = tuple(_d.fromisoformat(s) for s in t["date"])
    return WeatherSeries(
        dataset_id=Path(directory).name,
        latitude=latitude,
        longitude=longitude,
        source_raw_sha256=report["manifest"]["power_raw_response.json"],
        source_table_sha256=report["manifest"]["weather_daily.csv"],
        column_map=dict(COLUMN_MAP),
        dates=dates,
        tmin_c=tuple(float(x) for x in t["T2M_MIN"]),
        tmax_c=tuple(float(x) for x in t["T2M_MAX"]),
        rain_mm=tuple(float(x) for x in t["PRECTOTCORR"]),
        eto_mm=tuple(float(x) for x in t["eto_mm_day"]),
    )


def slice_weather(w: WeatherSeries, start: date, end: date) -> WeatherSeries:
    """Contiguous sub-period (inclusive). Raises if the period is not inside the series."""
    if start < w.dates[0] or end > w.dates[-1] or end < start:
        raise WeatherDataError([FieldError("period", f"{start}..{end} is not inside the weather series {w.dates[0]}..{w.dates[-1]}")])
    i = (start - w.dates[0]).days
    j = (end - w.dates[0]).days + 1
    return w.model_copy(update={
        "dates": w.dates[i:j], "tmin_c": w.tmin_c[i:j], "tmax_c": w.tmax_c[i:j], "rain_mm": w.rain_mm[i:j], "eto_mm": w.eto_mm[i:j],
    })


def apply_modifications(w: WeatherSeries, mods: tuple[WeatherModification, ...]) -> WeatherSeries:
    """Apply documented rain multipliers; the result records the modifications (appended to any existing ones)."""
    rain = list(w.rain_mm)
    for m in mods:
        if m.start < w.dates[0] or m.end > w.dates[-1]:
            raise WeatherDataError([FieldError("modification", f"{m.kind} window {m.start}..{m.end} outside the series {w.dates[0]}..{w.dates[-1]}")])
        for i, d in enumerate(w.dates):
            if m.start <= d <= m.end:
                rain[i] = rain[i] * m.factor
    return w.model_copy(update={"rain_mm": tuple(rain), "modifications": tuple(w.modifications) + tuple(mods)})


def binding_of(w: WeatherSeries) -> WeatherBinding:
    return w.binding()


def validate_weather(w: WeatherSeries, start: date, end: date) -> list[FieldError]:
    """Everything the engine needs from the weather. Nothing is repaired, clipped or dropped."""
    errs: list[FieldError] = []
    if not w.dates:
        return [FieldError("weather.dates", "empty weather series")]
    gaps = [i for i in range(1, len(w.dates)) if w.dates[i] - w.dates[i - 1] != timedelta(days=1)]
    if gaps:
        errs.append(FieldError("weather.dates", f"dates are not consecutive days at {len(gaps)} position(s); first gap before {w.dates[gaps[0]]}"))
    if w.dates[0] > start:
        errs.append(FieldError("weather.dates", f"first weather date {w.dates[0]} is after the simulation start {start}"))
    if w.dates[-1] < end:
        errs.append(FieldError("weather.dates", f"last weather date {w.dates[-1]} is before the simulation end {end}"))
    for name in ("tmin_c", "tmax_c", "rain_mm", "eto_mm"):
        bad = [i for i, x in enumerate(getattr(w, name)) if not math.isfinite(x)]
        if bad:
            errs.append(FieldError(f"weather.{name}", f"{len(bad)} non-finite value(s); first on {w.dates[bad[0]]}"))
    finite = lambda x: math.isfinite(x)  # noqa: E731
    neg = [i for i, x in enumerate(w.rain_mm) if finite(x) and x < 0]
    if neg:
        errs.append(FieldError("weather.rain_mm", f"{len(neg)} negative value(s); first on {w.dates[neg[0]]}"))
    low = [i for i, x in enumerate(w.eto_mm) if finite(x) and x < ENGINE_ETO_MIN]
    if low:
        errs.append(FieldError("weather.eto_mm", f"{len(low)} value(s) below {ENGINE_ETO_MIN} mm/day (the engine's own clipping floor; not clipped silently); first on {w.dates[low[0]]}"))
    inv = [i for i in range(len(w.dates)) if finite(w.tmax_c[i]) and finite(w.tmin_c[i]) and w.tmax_c[i] < w.tmin_c[i]]
    if inv:
        errs.append(FieldError("weather.tmax_c", f"tmax < tmin on {len(inv)} day(s); first on {w.dates[inv[0]]}"))
    return errs
