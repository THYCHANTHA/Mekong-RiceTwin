"""Builds SYNTHETIC NASA-POWER-shaped JSON for exercising code paths. Not weather data."""
from __future__ import annotations

import json
import math
from datetime import date, timedelta

from ricetwin.weather.power_params import ETO_PARAMETERS, PARAMETERS


def daily_dates(start: date, end: date) -> list[date]:
    return [start + timedelta(days=i) for i in range((end - start).days + 1)]


def default_series(param: str, i: int) -> float:
    """Smooth, non-constant, physically valid synthetic values for a tropical-looking site (no stuck runs)."""
    w = 2 * math.pi * i / 365
    jitter = ((i * 37) % 11) / 100  # makes consecutive values differ
    return {
        "T2M_MAX": 32 + 2 * math.sin(w) + jitter,
        "T2M_MIN": 24 + 1.5 * math.sin(w) + jitter,
        "T2MDEW": 21 + 1.5 * math.sin(w) + jitter,
        "RH2M": 75 + 8 * math.sin(w) + jitter,
        "WS2M": 2.0 + 0.6 * math.sin(3 * w) + jitter,
        "ALLSKY_SFC_SW_DWN": 18 + 3 * math.sin(w) + jitter,
        "PRECTOTCORR": max(0.0, 6 * math.sin(w) + (i % 5)) + jitter,
    }[param]


def make_payload(start: date, end: date, params=ETO_PARAMETERS, *, lat=11.55, lon=105.47, time_standard="LST", overrides=None, units=None) -> dict:
    ds = daily_dates(start, end)
    keys = [d.strftime("%Y%m%d") for d in ds]
    param_values = {p: {k: round(default_series(p, i), 2) for i, k in enumerate(keys)} for p in params}
    for (p, k), v in (overrides or {}).items():
        param_values[p][k] = v
    meta = {p: {"units": (units or {}).get(p, PARAMETERS[p].units), "longname": PARAMETERS[p].name} for p in params}
    return {
        "type": "Feature",
        "geometry": {"type": "Point", "coordinates": [lon, lat, 15.06]},
        "properties": {"parameter": param_values},
        "header": {
            "title": "NASA/POWER Source Native Resolution Daily Data",
            "api": {"version": "v2.10.3", "name": "POWER Daily API"},
            "sources": ["MERRA2", "SYN1DEG", "POWER"],
            "fill_value": -999.0,
            "time_standard": time_standard,
            "start": start.strftime("%Y%m%d"),
            "end": end.strftime("%Y%m%d"),
        },
        "messages": [],
        "parameters": meta,
        "times": {"data": 0.1, "process": 0.1},
    }


def make_raw(start: date, end: date, **kw) -> bytes:
    return json.dumps(make_payload(start, end, **kw)).encode("utf-8")
