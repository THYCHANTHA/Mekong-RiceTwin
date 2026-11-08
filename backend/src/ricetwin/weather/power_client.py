"""NASA POWER Daily API (point) client: validation, retry/backoff, SHA-256 raw cache, strict parsing.

Endpoint verified from the official OpenAPI spec (https://power.larc.nasa.gov/api/temporal/daily/openapi.json,
API version 2.10.3): GET /api/temporal/daily/point with start,end (YYYYMMDD, >=19810101), latitude, longitude,
community (RE|AG|SB), parameters, format, time-standard (LST|UTC). Status codes documented: 200, 422, 429, 500, 503.
"""
from __future__ import annotations

import email.utils
import json
import math
import random
import time
from dataclasses import dataclass
from datetime import date, datetime, timezone
from typing import Any, Callable

import httpx
import numpy as np

from .cache import CacheEntry, RawCache, cache_key, sha256_hex
from .errors import (
    PowerPermanentError,
    PowerResponseError,
    PowerTransientError,
    RequestValidationError,
)
from .power_params import COMMUNITY, PARAMETERS, TIME_STANDARD

BASE_URL = "https://power.larc.nasa.gov/api/temporal/daily/point"
CLIENT_ID = "ricetwin-power-client/1"
MIN_DATE = date(1981, 1, 1)  # OpenAPI: "Must be >= 19810101"


def _fmt_coord(x: float) -> str:
    s = f"{x:.6f}".rstrip("0").rstrip(".")
    return "0" if s in ("-0", "") else s


@dataclass(frozen=True)
class PowerRequest:
    latitude: float
    longitude: float
    start: date
    end: date
    parameters: tuple[str, ...]
    community: str = COMMUNITY
    time_standard: str = TIME_STANDARD

    def validate(self) -> None:
        for name, v, lo, hi in (("latitude", self.latitude, -90.0, 90.0), ("longitude", self.longitude, -180.0, 180.0)):
            if not isinstance(v, (int, float)) or isinstance(v, bool) or not math.isfinite(v):
                raise RequestValidationError(f"{name} must be a finite number, got {v!r}")
            if not lo <= v <= hi:
                raise RequestValidationError(f"{name} {v} outside valid range [{lo}, {hi}]")
        if not (isinstance(self.start, date) and isinstance(self.end, date)):
            raise RequestValidationError("start and end must be datetime.date values")
        if self.start < MIN_DATE:
            raise RequestValidationError(f"start {self.start} is before POWER daily data start {MIN_DATE}")
        if self.end < self.start:
            raise RequestValidationError(f"end {self.end} is before start {self.start}")
        if not self.parameters:
            raise RequestValidationError("at least one parameter is required")
        if len(set(self.parameters)) != len(self.parameters):
            raise RequestValidationError(f"duplicate parameters in {self.parameters}")
        unknown = [p for p in self.parameters if p not in PARAMETERS]
        if unknown:
            raise RequestValidationError(
                f"unknown/unverified parameter(s) {unknown}; verified AG-daily parameters used by this project: {sorted(PARAMETERS)}"
            )
        if len(self.parameters) > 20:
            raise RequestValidationError("POWER allows at most 20 parameters per point request")
        if self.community != "AG":
            raise RequestValidationError("this project only supports the AG community")
        if self.time_standard not in ("LST", "UTC"):
            raise RequestValidationError(f"time_standard must be LST or UTC, got {self.time_standard!r}")

    def query(self) -> dict[str, str]:
        """The exact query string parameters sent to the server (also the canonical request)."""
        self.validate()
        return {
            "community": self.community,
            "end": self.end.strftime("%Y%m%d"),
            "format": "JSON",
            "latitude": _fmt_coord(self.latitude),
            "longitude": _fmt_coord(self.longitude),
            "parameters": ",".join(sorted(self.parameters)),  # sorted: order must not change the cache key
            "start": self.start.strftime("%Y%m%d"),
            "time-standard": self.time_standard,
        }

    @property
    def key(self) -> str:
        return cache_key({"endpoint": BASE_URL, "query": self.query()})

    @property
    def n_days(self) -> int:
        return (self.end - self.start).days + 1


@dataclass(frozen=True)
class FetchResult:
    raw: bytes
    meta: dict
    from_cache: bool
    key: str


def _parse_retry_after(value: str | None, now: Callable[[], float]) -> float | None:
    if value is None:
        return None
    value = value.strip()
    if value.isdigit():
        return float(value)
    try:
        when = email.utils.parsedate_to_datetime(value)
    except (TypeError, ValueError):
        return None
    if when.tzinfo is None:
        when = when.replace(tzinfo=timezone.utc)
    return max(0.0, when.timestamp() - now())


class PowerClient:
    def __init__(
        self,
        cache: RawCache,
        *,
        http: httpx.Client | None = None,
        max_retries: int = 4,
        backoff_base_s: float = 1.0,
        backoff_cap_s: float = 60.0,
        max_retry_after_s: float = 300.0,
        sleep: Callable[[float], None] = time.sleep,
        rng: random.Random | None = None,
        clock: Callable[[], float] = time.time,
    ):
        self.cache = cache
        self._own_http = http is None
        self.http = http or httpx.Client(
            timeout=httpx.Timeout(60.0, connect=10.0), headers={"User-Agent": CLIENT_ID}, follow_redirects=False
        )
        self.max_retries = max_retries
        self.backoff_base_s = backoff_base_s
        self.backoff_cap_s = backoff_cap_s
        self.max_retry_after_s = max_retry_after_s
        self._sleep = sleep
        self._rng = rng or random.Random()
        self._clock = clock
        self.attempt_log: list[dict[str, Any]] = []

    def close(self) -> None:
        if self._own_http:
            self.http.close()

    def _backoff(self, attempt: int, retry_after: float | None) -> float:
        exp = min(self.backoff_cap_s, self.backoff_base_s * (2**attempt))
        delay = exp * (0.5 + 0.5 * self._rng.random())  # equal jitter: [exp/2, exp]
        if retry_after is not None:
            if retry_after > self.max_retry_after_s:
                raise PowerTransientError(
                    f"server asked to wait {retry_after:.0f}s (Retry-After) which exceeds the configured maximum "
                    f"{self.max_retry_after_s:.0f}s; not retrying"
                )
            delay = max(delay, retry_after)  # always respect Retry-After
        return delay

    def fetch(self, request: PowerRequest) -> FetchResult:
        key = request.key  # validates
        cached = self.cache.get(key)  # verifies SHA-256
        if cached is not None:
            return FetchResult(cached.raw, cached.meta, True, key)

        query = request.query()
        last_problem = "no attempt made"
        for attempt in range(self.max_retries + 1):
            retry_after: float | None = None
            try:
                resp = self.http.get(BASE_URL, params=query)
            except httpx.TransportError as exc:  # timeouts, connect/read errors, protocol errors
                last_problem = f"{type(exc).__name__}: {exc}"
                self.attempt_log.append({"attempt": attempt, "error": last_problem})
            else:
                self.attempt_log.append({"attempt": attempt, "status": resp.status_code})
                if resp.status_code == 200:
                    return self._accept(request, key, resp)
                if resp.status_code == 429 or 500 <= resp.status_code <= 599:
                    retry_after = _parse_retry_after(resp.headers.get("Retry-After"), self._clock)
                    last_problem = f"HTTP {resp.status_code}"
                else:
                    raise PowerPermanentError(
                        f"HTTP {resp.status_code} from POWER (not retried): {resp.text[:500]!r}"
                    )
            if attempt == self.max_retries:
                break
            self._sleep(self._backoff(attempt, retry_after))
        raise PowerTransientError(f"giving up after {self.max_retries + 1} attempts; last problem: {last_problem}")

    def _accept(self, request: PowerRequest, key: str, resp: httpx.Response) -> FetchResult:
        raw = resp.content  # bytes exactly as received (httpx has already removed transfer/content encoding)
        parse_power_json(raw, request)  # structural validation BEFORE anything is stored; raises PowerResponseError
        meta = {
            "client": CLIENT_ID,
            "endpoint": BASE_URL,
            "query": request.query(),
            "request_url": str(resp.request.url),
            "http_status": resp.status_code,
            "content_type": resp.headers.get("content-type"),
            "retrieved_utc": datetime.now(timezone.utc).isoformat(),
            "attempts": len(self.attempt_log),
        }
        entry: CacheEntry = self.cache.put(key, raw, meta)
        return FetchResult(entry.raw, entry.meta, False, key)


# ----------------------------------------------------------------------------------------------
# Parsing
# ----------------------------------------------------------------------------------------------


@dataclass
class PowerDataset:
    """Parsed response. `values` keeps the numbers EXACTLY as delivered (fill values untouched, null -> NaN)."""

    parameters: list[str]
    date_keys: list[str]  # as delivered, in order
    dates: list[date | None]  # None where the key could not be parsed as a real YYYYMMDD date
    values: dict[str, np.ndarray]
    units: dict[str, str]
    longnames: dict[str, str]
    fill_value: float
    time_standard: str
    api_version: str
    api_name: str
    sources: list[str]
    grid_longitude: float
    grid_latitude: float
    grid_cell_elevation_m: float | None  # POWER/MERRA-2 grid-cell elevation: NOT the farm elevation
    start: str
    end: str
    parse_issues: list[dict]  # duplicates / misaligned keys / unparseable dates found while parsing
    messages: list


def _dup_detecting_pairs_hook(issues: list[dict]):
    def hook(pairs: list[tuple[str, Any]]) -> dict:
        seen: dict[str, Any] = {}
        for k, v in pairs:
            if k in seen:
                issues.append({"code": "DUPLICATE_KEY_IN_JSON", "key": k})
            seen[k] = v  # last one wins in the dict, but the duplicate is reported
        return seen

    return hook


def parse_power_json(raw: bytes, request: PowerRequest | None = None) -> PowerDataset:
    """Strictly parse a POWER daily point response. Structural problems raise PowerResponseError."""
    issues: list[dict] = []
    try:
        doc = json.loads(raw.decode("utf-8"), object_pairs_hook=_dup_detecting_pairs_hook(issues))
    except (UnicodeDecodeError, json.JSONDecodeError) as exc:
        raise PowerResponseError(f"response is not valid UTF-8 JSON: {exc}") from exc
    if not isinstance(doc, dict):
        raise PowerResponseError("top-level JSON value is not an object")

    def need(container: Any, key: str, where: str) -> Any:
        if not isinstance(container, dict) or key not in container:
            raise PowerResponseError(f"missing '{key}' in {where}")
        return container[key]

    header = need(doc, "header", "response")
    props = need(doc, "properties", "response")
    param_values = need(props, "parameter", "properties")
    meta_params = need(doc, "parameters", "response")
    geometry = need(doc, "geometry", "response")
    if not isinstance(param_values, dict) or not param_values:
        raise PowerResponseError("'properties.parameter' is empty or not an object")

    fill = need(header, "fill_value", "header")
    if isinstance(fill, bool) or not isinstance(fill, (int, float)):
        raise PowerResponseError(f"header.fill_value is not numeric: {fill!r}")
    time_std = need(header, "time_standard", "header")
    api = need(header, "api", "header")
    coords = need(geometry, "coordinates", "geometry")
    if not (isinstance(coords, list) and len(coords) >= 2 and all(isinstance(c, (int, float)) for c in coords)):
        raise PowerResponseError(f"geometry.coordinates malformed: {coords!r}")

    if request is not None:
        missing = [p for p in request.parameters if p not in param_values]
        if missing:
            raise PowerResponseError(f"requested parameter(s) absent from response: {missing}")
        extra = [p for p in param_values if p not in request.parameters]
        if extra:
            raise PowerResponseError(f"response contains unrequested parameter(s): {extra}")
        if time_std != request.time_standard:
            raise PowerResponseError(
                f"time standard mismatch: requested {request.time_standard!r} but response header says {time_std!r}. "
                "Refusing to continue (never silently switch between LST and UTC)."
            )
        if str(header.get("start")) != request.start.strftime("%Y%m%d") or str(header.get("end")) != request.end.strftime("%Y%m%d"):
            raise PowerResponseError(
                f"response period {header.get('start')}..{header.get('end')} differs from requested "
                f"{request.start:%Y%m%d}..{request.end:%Y%m%d}"
            )

    names = list(param_values)
    units: dict[str, str] = {}
    longnames: dict[str, str] = {}
    for p in names:
        m = meta_params.get(p) if isinstance(meta_params, dict) else None
        if not isinstance(m, dict) or "units" not in m:
            raise PowerResponseError(f"no units metadata for parameter {p!r} in response.parameters")
        units[p] = str(m["units"])
        longnames[p] = str(m.get("longname", ""))

    date_keys = list(param_values[names[0]].keys()) if isinstance(param_values[names[0]], dict) else None
    if date_keys is None:
        raise PowerResponseError(f"parameter {names[0]!r} is not an object of date -> value")
    dates: list[date | None] = []
    for k in date_keys:
        try:
            if len(k) != 8 or not k.isdigit():
                raise ValueError
            dates.append(datetime.strptime(k, "%Y%m%d").date())
        except ValueError:
            dates.append(None)
            issues.append({"code": "UNPARSEABLE_DATE", "key": k})

    values: dict[str, np.ndarray] = {}
    for p in names:
        series = param_values[p]
        if not isinstance(series, dict):
            raise PowerResponseError(f"parameter {p!r} is not an object of date -> value")
        if list(series.keys()) != date_keys:
            issues.append({"code": "DATE_KEYS_DIFFER_BETWEEN_PARAMETERS", "parameter": p})
            # align by the first parameter's keys; absent keys become NaN and are reported by QA, never invented
        arr = np.full(len(date_keys), np.nan, dtype=float)
        for i, k in enumerate(date_keys):
            v = series.get(k, None)
            if v is None:
                continue  # NaN == null/absent, reported by QA
            if isinstance(v, bool) or not isinstance(v, (int, float)):
                raise PowerResponseError(f"parameter {p!r} date {k}: non-numeric value {v!r}")
            arr[i] = float(v)
        values[p] = arr

    return PowerDataset(
        parameters=names,
        date_keys=date_keys,
        dates=dates,
        values=values,
        units=units,
        longnames=longnames,
        fill_value=float(fill),
        time_standard=str(time_std),
        api_version=str(need(api, "version", "header.api")),
        api_name=str(need(api, "name", "header.api")),
        sources=[str(s) for s in header.get("sources", [])],
        grid_longitude=float(coords[0]),
        grid_latitude=float(coords[1]),
        grid_cell_elevation_m=float(coords[2]) if len(coords) > 2 else None,
        start=str(header.get("start")),
        end=str(header.get("end")),
        parse_issues=issues,
        messages=list(doc.get("messages", [])),
    )


__all__ = ["PowerClient", "PowerRequest", "PowerDataset", "FetchResult", "parse_power_json", "sha256_hex", "BASE_URL"]
