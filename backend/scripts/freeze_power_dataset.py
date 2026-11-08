"""Day 3: fetch (or reuse the verified cache of) a NASA POWER daily point dataset and freeze it as immutable evidence.

    backend\\.venv\\Scripts\\python.exe backend\\scripts\\freeze_power_dataset.py ^
        --lat 11.55 --lon 105.47 --start 2019-01-01 --end 2023-12-31 ^
        --evidence docs\\evidence\\day03\\site_candidate --out data\\weather\\prey_veng_angkor_tret_2019_2023

Refuses to run unless location_verification.json says OK and elevation_verification.json shows coverage.
Refuses to overwrite an existing frozen directory.
"""
from __future__ import annotations

import argparse
import json
import shutil
import sys
from datetime import date, datetime, timezone
from pathlib import Path

import httpx

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src"))
from ricetwin.weather.cache import RawCache, sha256_hex  # noqa: E402
from ricetwin.weather.dataset import build_daily_table, write_csv, write_manifest  # noqa: E402
from ricetwin.weather.power_client import PowerClient, PowerRequest, parse_power_json  # noqa: E402
from ricetwin.weather.power_params import ETO_PARAMETERS, PARAMETERS  # noqa: E402
from ricetwin.weather.qa import assess  # noqa: E402

DICT_URL = "https://power.larc.nasa.gov/api/system/manager/parameters?community=ag&temporal=daily"


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--lat", type=float, required=True)
    ap.add_argument("--lon", type=float, required=True)
    ap.add_argument("--start", type=date.fromisoformat, required=True)
    ap.add_argument("--end", type=date.fromisoformat, required=True)
    ap.add_argument("--evidence", type=Path, required=True)
    ap.add_argument("--out", type=Path, required=True)
    ap.add_argument("--cache", type=Path, default=Path("backend/.cache/power"))
    ap.add_argument("--site-id", default="prey_veng_angkor_tret_candidate")
    a = ap.parse_args()

    loc = json.loads((a.evidence / "location_verification.json").read_text(encoding="utf-8"))
    elev = json.loads((a.evidence / "elevation_verification.json").read_text(encoding="utf-8"))
    q = loc["queried_coordinate"]
    if not loc["verdict"].startswith("OK") or (q["latitude"], q["longitude"]) != (a.lat, a.lon):
        print("REFUSED: location not verified (or evidence is for a different coordinate)", file=sys.stderr)
        return 2
    if not elev.get("coverage_ok") or (elev["queried_coordinate"]["latitude"], elev["queried_coordinate"]["longitude"]) != (a.lat, a.lon):
        print("REFUSED: elevation evidence missing / not covering this coordinate", file=sys.stderr)
        return 2
    if a.out.exists():
        print(f"REFUSED: {a.out} already exists; frozen data are never overwritten", file=sys.stderr)
        return 2

    req = PowerRequest(a.lat, a.lon, a.start, a.end, ETO_PARAMETERS)
    client = PowerClient(RawCache(a.cache))
    res = client.fetch(req)
    ds = parse_power_json(res.raw, req)
    report = assess(ds, req)
    if report.has_errors:
        print("REFUSED: hard quality errors:", [(i.code, i.parameter, i.count) for i in report.errors], file=sys.stderr)
        return 3
    elevation_m = float(elev["point_value_m"])
    table = build_daily_table(ds, report, req, elevation_m)

    with httpx.Client(timeout=60, headers={"User-Agent": "ricetwin-power-client/1"}) as h:
        dict_resp = h.get(DICT_URL)
    dict_resp.raise_for_status()
    dictionary = dict_resp.json()

    a.out.mkdir(parents=True)
    (a.out / "power_raw_response.json").write_bytes(res.raw)  # byte-for-byte what the server sent
    (a.out / "request.json").write_text(json.dumps({"endpoint": res.meta["endpoint"], "query": res.meta["query"], "cache_key": res.key}, indent=2, sort_keys=True) + "\n", encoding="utf-8")
    meta = dict(res.meta)
    meta.update({"from_cache_when_frozen": res.from_cache, "api_name": ds.api_name, "api_version": ds.api_version, "data_sources_listed_in_header": ds.sources,
                 "time_standard": ds.time_standard, "fill_value": ds.fill_value,
                 "grid_cell_elevation_m_from_power": ds.grid_cell_elevation_m, "grid_cell_elevation_note": "MERRA-2 grid-cell mean elevation returned by POWER; NOT the farm elevation and NOT used in calculations",
                 "units": ds.units, "frozen_utc": datetime.now(timezone.utc).isoformat()})
    (a.out / "retrieval_metadata.json").write_text(json.dumps(meta, indent=2, sort_keys=True) + "\n", encoding="utf-8")
    (a.out / "quality_report.json").write_text(json.dumps(report.to_dict(), indent=2) + "\n", encoding="utf-8")
    write_csv(a.out / "weather_daily.csv", table)
    (a.out / "parameter_metadata.json").write_text(json.dumps({
        "source_url": DICT_URL, "retrieved_utc": datetime.now(timezone.utc).isoformat(),
        "full_dictionary_response_sha256": sha256_hex(dict_resp.content),
        "parameters": {p: dictionary[p] for p in PARAMETERS},
        "project_native_resolution_notes": {p: PARAMETERS[p].native_resolution for p in PARAMETERS},
        "project_source_notes": {p: PARAMETERS[p].source_note for p in PARAMETERS},
    }, indent=2) + "\n", encoding="utf-8")
    for name in ("location_verification.json", "location_matched_features.geojson", "elevation_verification.json"):
        shutil.copyfile(a.evidence / name, a.out / name)
    prov = loc["matches"]
    (a.out / "site.json").write_text(json.dumps({
        "site_id": a.site_id,
        "status": "CANDIDATE study site - selected by the assistant after the Day 1 sample point failed verification; awaiting user confirmation",
        "latitude": a.lat, "longitude": a.lon, "datum": "WGS84",
        "province": prov["province"][0]["properties"]["hrname"], "district": prov["district"][0]["properties"]["hrname"], "commune": prov["commune"][0]["properties"]["hrname"],
        "elevation_m_used_for_eto": elevation_m, "elevation_source": "Copernicus DEM GLO-30 (DSM), point pixel; vertical datum EGM2008 per Copernicus documentation",
        "day1_sample_coordinate": {"latitude": 11.48, "longitude": 105.99, "verification": "FAILED - lies outside every Cambodian province polygon (about 9.9 km from Svay Rieng); see docs/evidence/day03/location_verification_ORIGINAL_coordinate_FAILED.json"},
        "weather_is_station_measurement": False,
        "weather_note": "NASA POWER gridded reanalysis/satellite-derived estimate for the grid cell containing the point; not measured on any farm",
    }, indent=2) + "\n", encoding="utf-8")
    entries = write_manifest(a.out)
    print(json.dumps({"frozen_to": str(a.out), "files": entries, "n_days": len(table["date"]), "quality_verdict": report.to_dict()["verdict"], "from_cache": res.from_cache}, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
