"""Processed daily weather table (+FAO-56 ETo) and the frozen-dataset reader/verifier."""
from __future__ import annotations

import csv
import hashlib
import json
from dataclasses import dataclass
from datetime import date
from pathlib import Path
from typing import Any

import numpy as np

from ..eto.fao56 import daily_eto
from .cache import sha256_hex
from .errors import CacheIntegrityError
from .power_client import PowerDataset, PowerRequest
from .qa import QualityReport

PRIMARY_EA_NOTE = "FAO-56 Eq.14 with POWER T2MDEW (daily-average dew point) - primary method"
RAW_COLUMNS = ["T2M_MAX", "T2M_MIN", "T2MDEW", "RH2M", "WS2M", "ALLSKY_SFC_SW_DWN", "PRECTOTCORR"]
DERIVED_COLUMNS = [
    "t_mean_c", "es_kpa", "ea_kpa", "vpd_kpa", "ra_mj_m2_day", "rso_mj_m2_day", "rs_rso_raw", "rn_mj_m2_day",
    "u2_used_m_s", "u2_floor_applied", "rs_rso_limited_to_1", "eto_mm_day",
    "eto_rhmean_eq19_mm_day", "eto_tdew_eq48_mm_day",
]
CSV_COLUMNS = ["date", "doy"] + RAW_COLUMNS + DERIVED_COLUMNS


def build_daily_table(ds: PowerDataset, report: QualityReport, request: PowerRequest, elevation_m: float) -> dict[str, Any]:
    """Validated daily table. Raises WeatherQualityError if the report has hard errors (nothing is filled)."""
    report.require_usable("compute ETo from this weather record")
    dates: list[date] = [d for d in ds.dates if d is not None]
    doy = np.array([d.timetuple().tm_yday for d in dates], dtype=float)
    v = ds.values
    common = dict(
        tmax_c=v["T2M_MAX"], tmin_c=v["T2M_MIN"], rs_mj_m2_day=v["ALLSKY_SFC_SW_DWN"], u2_m_s=v["WS2M"],
        doy=doy, latitude_deg=request.latitude, elevation_m=elevation_m,
    )
    primary = daily_eto(tdew_c=v["T2MDEW"], **common)
    sens_rh = daily_eto(rh_mean_pct=v["RH2M"], **common)
    sens_tmin = daily_eto(tdew_c=v["T2M_MIN"], **common)  # FAO-56 Eq.48: Tdew ~ Tmin (humid-climate approximation)
    table: dict[str, Any] = {"date": [d.isoformat() for d in dates], "doy": doy.astype(int)}
    for c in RAW_COLUMNS:
        table[c] = v[c].copy()
    table.update(
        t_mean_c=primary.t_mean_c, es_kpa=primary.es_kpa, ea_kpa=primary.ea_kpa, vpd_kpa=primary.vpd_kpa,
        ra_mj_m2_day=primary.ra_mj_m2_day, rso_mj_m2_day=primary.rso_mj_m2_day, rs_rso_raw=primary.rs_rso_raw,
        rn_mj_m2_day=primary.rn_mj_m2_day, u2_used_m_s=primary.u2_used_m_s,
        u2_floor_applied=np.asarray(primary.u2_floor_applied).astype(int),
        rs_rso_limited_to_1=np.asarray(primary.rs_rso_limited_to_1).astype(int),
        eto_mm_day=primary.eto_mm_day, eto_rhmean_eq19_mm_day=sens_rh.eto_mm_day, eto_tdew_eq48_mm_day=sens_tmin.eto_mm_day,
    )
    return table


def write_csv(path: Path, table: dict[str, Any]) -> None:
    n = len(table["date"])
    with path.open("w", newline="", encoding="utf-8") as fh:
        w = csv.writer(fh, lineterminator="\n")
        w.writerow(CSV_COLUMNS)
        for i in range(n):
            row = []
            for c in CSV_COLUMNS:
                x = table[c][i]
                row.append(x if c == "date" else (int(x) if c in ("doy", "u2_floor_applied", "rs_rso_limited_to_1") else repr(float(x))))
            w.writerow(row)


def read_csv(path: Path) -> dict[str, Any]:
    with path.open(newline="", encoding="utf-8") as fh:
        rows = list(csv.DictReader(fh))
    if not rows:
        raise ValueError(f"{path} is empty")
    out: dict[str, Any] = {"date": [r["date"] for r in rows]}
    for c in CSV_COLUMNS[1:]:
        out[c] = np.array([float(r[c]) for r in rows])
    return out


# ---------------------------------------------------------------------------------------------------
# Frozen datasets
# ---------------------------------------------------------------------------------------------------
MANIFEST_NAME = "MANIFEST.sha256"


def write_manifest(directory: Path, exclude: tuple[str, ...] = (MANIFEST_NAME,)) -> dict[str, str]:
    entries = {p.name: sha256_hex(p.read_bytes()) for p in sorted(directory.iterdir()) if p.is_file() and p.name not in exclude}
    (directory / MANIFEST_NAME).write_text("".join(f"{h} *{n}\n" for n, h in entries.items()), encoding="utf-8", newline="\n")
    return entries


def read_manifest(directory: Path) -> dict[str, str]:
    out: dict[str, str] = {}
    for line in (directory / MANIFEST_NAME).read_text(encoding="utf-8").splitlines():
        if not line.strip():
            continue
        h, _, name = line.partition(" *")
        out[name] = h
    return out


def verify_manifest(directory: Path) -> dict[str, str]:
    """Recompute every file hash; raise CacheIntegrityError on any mismatch / missing / unlisted file."""
    recorded = read_manifest(directory)
    actual_files = {p.name for p in directory.iterdir() if p.is_file() and p.name != MANIFEST_NAME}
    if set(recorded) != actual_files:
        raise CacheIntegrityError(f"manifest/file mismatch in {directory}: only-in-manifest={sorted(set(recorded) - actual_files)} unlisted={sorted(actual_files - set(recorded))}")
    for name, h in recorded.items():
        actual = hashlib.sha256((directory / name).read_bytes()).hexdigest()
        if actual != h:
            raise CacheIntegrityError(f"{name}: SHA-256 mismatch (recorded {h}, actual {actual})")
    return recorded


@dataclass
class FrozenWeather:
    directory: Path
    manifest: dict[str, str]
    raw: bytes
    request: dict
    site: dict
    quality: dict
    table: dict[str, Any]


def load_frozen(directory: str | Path) -> FrozenWeather:
    d = Path(directory)
    manifest = verify_manifest(d)
    return FrozenWeather(
        directory=d,
        manifest=manifest,
        raw=(d / "power_raw_response.json").read_bytes(),
        request=json.loads((d / "request.json").read_text(encoding="utf-8")),
        site=json.loads((d / "site.json").read_text(encoding="utf-8")),
        quality=json.loads((d / "quality_report.json").read_text(encoding="utf-8")),
        table=read_csv(d / "weather_daily.csv"),
    )
