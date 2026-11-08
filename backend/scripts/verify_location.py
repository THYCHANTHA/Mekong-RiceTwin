"""Day 3 evidence script: administrative location of the study coordinate.

Downloads province / district / commune polygons (WGS84) from Open Development Cambodia's GeoServer,
runs the project's point-in-polygon on the ORIGINAL coordinate, and writes evidence JSON.
Standard library + ricetwin only.  Usage (from repo root):

    backend\\.venv\\Scripts\\python.exe backend\\scripts\\verify_location.py --lat 11.48 --lon 105.99 --out docs\\evidence\\day03
"""
from __future__ import annotations

import argparse
import hashlib
import json
import sys
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src"))
from ricetwin.geo.pip import distance_to_boundary_m, locate_in_geometry  # noqa: E402

BASE = (
    "https://data.opendevelopmentmekong.net/geoserver/ODCambodia/ows?service=WFS&version=1.0.0&request=GetFeature"
    "&typeName=ODCambodia%3Abasemap_{layer}&outputFormat=application%2Fjson&srsName=EPSG:4326"
)
LAYERS = ["province", "district", "commune"]


def fetch(layer: str, cache: Path) -> tuple[bytes, str, str]:
    url = BASE.format(layer=layer)
    path = cache / f"basemap_{layer}_wgs84.geojson"
    if path.exists():
        raw = path.read_bytes()
        retrieved = datetime.fromtimestamp(path.stat().st_mtime, timezone.utc).isoformat()
    else:
        with urllib.request.urlopen(url, timeout=180) as r:  # noqa: S310 (fixed https URL)
            raw = r.read()
        path.write_bytes(raw)
        retrieved = datetime.now(timezone.utc).isoformat()
    return raw, url, retrieved


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--lat", type=float, required=True)
    ap.add_argument("--lon", type=float, required=True)
    ap.add_argument("--out", type=Path, required=True)
    ap.add_argument("--cache", type=Path, default=Path("backend/.cache/admin"))
    a = ap.parse_args()
    a.cache.mkdir(parents=True, exist_ok=True)
    a.out.mkdir(parents=True, exist_ok=True)

    result: dict = {
        "queried_coordinate": {"latitude": a.lat, "longitude": a.lon, "datum": "WGS84 (EPSG:4326)"},
        "method": "planar even-odd ray casting in lon/lat (ricetwin.geo.pip), boundary-aware",
        "datasets": {},
        "matches": {},
    }
    matched_features = []
    for layer in LAYERS:
        raw, url, retrieved = fetch(layer, a.cache)
        fc = json.loads(raw)
        crs = (fc.get("crs") or {}).get("properties", {}).get("name")
        hits = []
        for f in fc["features"]:
            where = locate_in_geometry(a.lon, a.lat, f["geometry"])
            if where != "outside":
                hits.append((where, f))
        result["datasets"][layer] = {
            "url": url,
            "retrieved_utc": retrieved,
            "bytes": len(raw),
            "sha256": hashlib.sha256(raw).hexdigest(),
            "feature_count": len(fc["features"]),
            "crs": crs,
        }
        result["matches"][layer] = [
            {
                "where": w,
                "properties": f["properties"],
                "distance_to_polygon_boundary_m": round(distance_to_boundary_m(a.lon, a.lat, f["geometry"]), 1),
            }
            for w, f in hits
        ]
        matched_features += [f for _, f in hits]

    prov = result["matches"]["province"]
    result["inside_cambodia_province_union"] = len(prov) >= 1
    result["verdict"] = (
        "OK: exactly one province, one district and one commune contain the coordinate"
        if len(prov) == 1 and len(result["matches"]["district"]) == 1 and len(result["matches"]["commune"]) == 1
        else "BLOCKER: coordinate is not uniquely located; investigate before using it as the study site"
    )
    result["dataset_provenance"] = {
        "publisher": "Open Development Cambodia (OD Mekong Datahub), layer ODCambodia:basemap_{province,district,commune}",
        "origin": "OCHA via HDX; Department of Geography, Ministry of Land Management, Urban Planning and Construction (2008), unofficially updated 2014",
        "license": "Creative Commons Attribution (HDX CC BY 4.0 as stated on the dataset page)",
        "reference_date": "2014-10-14 (dataset page: uploaded 2016-09-21, last modified 2023-12-04)",
        "note": "This is NOT the MEF portal: data.mef.gov.kh publishes CSV name lists (2025) but no polygon layer was found.",
    }
    (a.out / "location_verification.json").write_text(json.dumps(result, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    (a.out / "location_matched_features.geojson").write_text(
        json.dumps({"type": "FeatureCollection", "features": matched_features}, ensure_ascii=False) + "\n", encoding="utf-8"
    )
    print(json.dumps({k: result[k] for k in ("queried_coordinate", "matches", "inside_cambodia_province_union", "verdict")}, indent=2, ensure_ascii=False))
    return 0 if result["verdict"].startswith("OK") else 2


if __name__ == "__main__":
    raise SystemExit(main())
