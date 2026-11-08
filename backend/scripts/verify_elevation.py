"""Day 3 evidence script: terrain elevation at the study coordinate from Copernicus DEM GLO-30.

Needs rasterio (+ GDAL), which is deliberately NOT a project dependency. Run in an isolated env:
    python -m venv <scratch>\\venv_geo ; <scratch>\\venv_geo\\Scripts\\python.exe -m pip install rasterio==1.5.2 numpy
    <scratch>\\venv_geo\\Scripts\\python.exe backend\\scripts\\verify_elevation.py --lat 11.55 --lon 105.47 --out docs\\evidence\\day03\\site_candidate

Reads the public COG by HTTP range requests (GDAL /vsicurl); nothing is downloaded in full.
"""
from __future__ import annotations

import argparse
import json
import math
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

import numpy as np
import rasterio
from rasterio.windows import Window

BUCKET = "https://copernicus-dem-30m.s3.amazonaws.com"


def tile_name(lat: float, lon: float) -> str:
    la = math.floor(lat)
    lo = math.floor(lon)
    ns = "N" if la >= 0 else "S"
    ew = "E" if lo >= 0 else "W"
    return f"Copernicus_DSM_COG_10_{ns}{abs(la):02d}_00_{ew}{abs(lo):03d}_00_DEM"


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--lat", type=float, required=True)
    ap.add_argument("--lon", type=float, required=True)
    ap.add_argument("--out", type=Path, required=True)
    a = ap.parse_args()
    name = tile_name(a.lat, a.lon)
    url = f"{BUCKET}/{name}/{name}.tif"
    head = urllib.request.Request(url, method="HEAD")
    with urllib.request.urlopen(head, timeout=60) as r:  # noqa: S310 (fixed https URL)
        http = {"content_length": int(r.headers["Content-Length"]), "etag": r.headers["ETag"], "last_modified": r.headers["Last-Modified"]}

    env = {"GDAL_DISABLE_READDIR_ON_OPEN": "EMPTY_DIR", "CPL_VSIL_CURL_ALLOWED_EXTENSIONS": ".tif"}
    with rasterio.Env(**env), rasterio.open(f"/vsicurl/{url}") as src:
        row, col = src.index(a.lon, a.lat)  # pixel containing the point
        inside = 0 <= row < src.height and 0 <= col < src.width
        res_deg = src.res
        info = {
            "crs": src.crs.to_string() if src.crs else None,
            "crs_wkt": src.crs.to_wkt() if src.crs else None,
            "size_px": [src.width, src.height],
            "pixel_size_deg": list(res_deg),
            "nodata": src.nodata,
            "dtype": src.dtypes[0],
            "bounds": list(src.bounds),
            "tags": src.tags(),
        }

        def window_stats(half: int):
            w = Window(col - half, row - half, 2 * half + 1, 2 * half + 1)
            arr = src.read(1, window=w, masked=True).astype("float64")
            valid = arr.compressed()
            return {
                "half_width_px": half,
                "n_valid": int(valid.size),
                "n_total": int(arr.size),
                "min_m": float(valid.min()),
                "max_m": float(valid.max()),
                "mean_m": float(valid.mean()),
                "median_m": float(np.median(valid)),
                "std_m": float(valid.std()),
            }

        centre = float(src.read(1, window=Window(col, row, 1, 1))[0, 0])
        lat_m = res_deg[1] * 111_132.0
        lon_m = res_deg[0] * 111_320.0 * math.cos(math.radians(a.lat))
        stats = {k: window_stats(h) for k, h in {"3x3": 1, "11x11": 5, "33x33": 16}.items()}
    for k, s in stats.items():
        s["approx_extent_m"] = [round((2 * s["half_width_px"] + 1) * lon_m), round((2 * s["half_width_px"] + 1) * lat_m)]

    out = {
        "queried_coordinate": {"latitude": a.lat, "longitude": a.lon},
        "retrieved_utc": datetime.now(timezone.utc).isoformat(),
        "dataset": "Copernicus DEM GLO-30 (Public), COG tiles on AWS Open Data",
        "tile": name,
        "url": url,
        "http": http,
        "coverage_ok": inside and centre != src.nodata if src.nodata is not None else inside,
        "raster": info,
        "pixel_row_col": [int(row), int(col)],
        "pixel_size_m_approx": {"east_west": round(lon_m, 1), "north_south": round(lat_m, 1)},
        "point_value_m": centre,
        "point_value_method": "value of the single 1-arc-second pixel that contains the coordinate (no interpolation)",
        "window_statistics_m": stats,
        "surface_type_note": "GLO-30 is a Digital SURFACE Model (includes vegetation/buildings), not a bare-earth DTM",
        "not_used": "NASA POWER/MERRA-2 grid-cell elevation is NOT used as farm elevation",
    }
    a.out.mkdir(parents=True, exist_ok=True)
    (a.out / "elevation_verification.json").write_text(json.dumps(out, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({k: out[k] for k in ("tile", "coverage_ok", "pixel_row_col", "pixel_size_m_approx", "point_value_m")}, indent=2))
    print(json.dumps(stats, indent=1))
    print("crs:", info["crs"], "| nodata:", info["nodata"], "| tags:", info["tags"])
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
