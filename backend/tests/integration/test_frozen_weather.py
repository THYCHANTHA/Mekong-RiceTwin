"""Validation of the frozen NASA POWER study dataset (data/weather/prey_veng_angkor_tret_2019_2023).

100 % offline (network is blocked by conftest). Everything is recomputed from the immutable raw response."""
import hashlib
import json
import shutil
from datetime import date, timedelta
from pathlib import Path

import numpy as np
import pytest

from ricetwin.eto.fao56 import daily_eto
from ricetwin.weather.dataset import build_daily_table, load_frozen, read_csv, read_manifest, verify_manifest
from ricetwin.weather.errors import CacheIntegrityError
from ricetwin.weather.power_client import PowerRequest, parse_power_json
from ricetwin.weather.power_params import ETO_PARAMETERS, PARAMETERS
from ricetwin.weather.qa import assess

FROZEN = Path(__file__).resolve().parents[3] / "data" / "weather" / "prey_veng_angkor_tret_2019_2023"
LAT, LON = 11.55, 105.47


@pytest.fixture(scope="module")
def fw():
    return load_frozen(FROZEN)


@pytest.fixture(scope="module")
def parsed(fw):
    req = PowerRequest(LAT, LON, date(2019, 1, 1), date(2023, 12, 31), ETO_PARAMETERS)
    return req, parse_power_json(fw.raw, req)


# --------------------------------------------------------------------------------- integrity / provenance
def test_manifest_covers_every_file_and_all_hashes_verify(fw):
    names = {p.name for p in FROZEN.iterdir() if p.is_file()} - {"MANIFEST.sha256"}
    assert set(fw.manifest) == names
    expected = {"power_raw_response.json", "request.json", "retrieval_metadata.json", "weather_daily.csv", "quality_report.json",
                "parameter_metadata.json", "location_verification.json", "location_matched_features.geojson",
                "elevation_verification.json", "site.json"}
    assert expected <= names


def test_raw_response_hash_matches_retrieval_metadata_and_cache_key(fw):
    meta = json.loads((FROZEN / "retrieval_metadata.json").read_text())
    h = hashlib.sha256((FROZEN / "power_raw_response.json").read_bytes()).hexdigest()
    assert h == meta["response_sha256"] == fw.manifest["power_raw_response.json"]
    assert meta["response_bytes"] == len(fw.raw) == 213253
    req = PowerRequest(LAT, LON, date(2019, 1, 1), date(2023, 12, 31), ETO_PARAMETERS)
    assert meta["cache_key"] == req.key == fw.request["cache_key"]
    assert fw.request["query"] == req.query() == meta["query"]
    assert meta["retrieved_utc"].startswith("2026-11-08") and meta["api_version"] == "v2.10.3" and meta["http_status"] == 200


def test_request_metadata_records_ag_and_explicit_lst(fw):
    q = fw.request["query"]
    assert q["community"] == "AG" and q["time-standard"] == "LST" and q["format"] == "JSON"
    assert (q["latitude"], q["longitude"], q["start"], q["end"]) == ("11.55", "105.47", "20190101", "20231231")
    meta = json.loads((FROZEN / "retrieval_metadata.json").read_text())
    assert meta["time_standard"] == "LST" and meta["fill_value"] == -999.0


@pytest.mark.parametrize("victim", ["weather_daily.csv", "power_raw_response.json", "site.json"])
def test_any_modified_file_is_detected(tmp_path, victim):
    d = tmp_path / "copy"
    shutil.copytree(FROZEN, d)
    p = d / victim
    p.write_bytes(p.read_bytes() + b" ")
    with pytest.raises(CacheIntegrityError, match=f"{victim}.*mismatch"):
        verify_manifest(d)


def test_missing_and_unlisted_files_are_detected(tmp_path):
    d = tmp_path / "copy"
    shutil.copytree(FROZEN, d)
    (d / "quality_report.json").unlink()
    with pytest.raises(CacheIntegrityError, match="manifest/file mismatch"):
        verify_manifest(d)
    shutil.copyfile(FROZEN / "quality_report.json", d / "quality_report.json")
    (d / "extra.txt").write_text("x")
    with pytest.raises(CacheIntegrityError, match="unlisted"):
        verify_manifest(d)


# --------------------------------------------------------------------------------- calendar and completeness
def test_calendar_is_complete_unique_and_includes_the_leap_day(parsed, fw):
    req, ds = parsed
    dates = ds.dates
    assert None not in dates and len(dates) == 1826 == req.n_days
    assert dates[0] == date(2019, 1, 1) and dates[-1] == date(2023, 12, 31)
    assert len(set(dates)) == 1826
    assert all(b - a == timedelta(days=1) for a, b in zip(dates, dates[1:])), "gap or duplicate in the daily series"
    assert date(2020, 2, 29) in dates and sum(1 for d in dates if d.month == 2 and d.day == 29) == 1
    per_year = {y: sum(1 for d in dates if d.year == y) for y in range(2019, 2024)}
    assert per_year == {2019: 365, 2020: 366, 2021: 365, 2022: 365, 2023: 365}
    assert fw.table["date"][0] == "2019-01-01" and fw.table["date"][-1] == "2023-12-31" and len(fw.table["date"]) == 1826
    assert "2020-02-29" in fw.table["date"]


def test_no_fill_values_nulls_or_nonfinite_anywhere(parsed):
    _, ds = parsed
    for p in ETO_PARAMETERS:
        v = ds.values[p]
        assert np.isfinite(v).all(), p
        assert not np.isin(v, [-999.0, ds.fill_value]).any(), p


def test_units_time_standard_and_provenance_in_response(parsed):
    _, ds = parsed
    assert ds.units == {p: PARAMETERS[p].units for p in ETO_PARAMETERS}
    assert ds.units["ALLSKY_SFC_SW_DWN"] == "MJ/m^2/day" and ds.units["PRECTOTCORR"] == "mm/day" and ds.units["WS2M"] == "m/s"
    assert ds.time_standard == "LST" and (ds.api_name, ds.api_version) == ("POWER Daily API", "v2.10.3")
    assert ds.sources == ["MERRA2", "SYN1DEG", "POWER"] and ds.messages == []
    assert ds.grid_cell_elevation_m == 15.06  # POWER grid-cell elevation, recorded but NOT used for ETo


def test_quality_report_stored_matches_a_fresh_assessment_and_has_no_hard_errors(fw, parsed):
    req, ds = parsed
    fresh = assess(ds, req).to_dict()
    assert fw.quality["verdict"] == fresh["verdict"] == "PASS with warnings"
    assert fresh["hard_error_issue_count"] == 0 and fw.quality["hard_error_issue_count"] == 0
    warn = [(i["code"], i["parameter"], i["count"], i["dates_listed"]) for i in fresh["issues"]]
    assert warn == [("PRECIPITATION_VERY_HIGH", "PRECTOTCORR", 2, ["2020-06-14", "2020-06-15"])]
    assert fw.quality["issues"] == fresh["issues"] and fresh["leap_days_present"] == ["2020-02-29"]


def test_raw_values_in_csv_are_exactly_the_raw_response_values(fw, parsed):
    _, ds = parsed
    for p in ETO_PARAMETERS:
        assert np.array_equal(fw.table[p], ds.values[p]), p


# --------------------------------------------------------------------------------- reproducibility
def test_offline_recomputation_from_raw_reproduces_the_stored_table(fw, parsed):
    req, ds = parsed
    elev = json.loads((FROZEN / "elevation_verification.json").read_text())["point_value_m"]
    report = assess(ds, req)
    table = build_daily_table(ds, report, req, elev)
    stored = read_csv(FROZEN / "weather_daily.csv")
    assert table["date"] == stored["date"]
    for col in [c for c in stored if c != "date"]:
        assert np.allclose(np.asarray(table[col], float), stored[col], rtol=1e-9, atol=1e-12), col


def test_eto_column_is_the_documented_dewpoint_method_and_reproducible_independently(fw):
    t = fw.table
    doy = np.array([date.fromisoformat(d).timetuple().tm_yday for d in t["date"]], float)
    elev = json.loads((FROZEN / "elevation_verification.json").read_text())["point_value_m"]
    r = daily_eto(tmax_c=t["T2M_MAX"], tmin_c=t["T2M_MIN"], rs_mj_m2_day=t["ALLSKY_SFC_SW_DWN"], u2_m_s=t["WS2M"], doy=doy,
                  latitude_deg=LAT, elevation_m=elev, tdew_c=t["T2MDEW"])
    assert "Eq.14" in r.ea_method
    assert np.allclose(r.eto_mm_day, t["eto_mm_day"], rtol=1e-9)


def test_wind_is_used_as_delivered_at_2m_with_no_height_conversion(fw):
    assert np.array_equal(fw.table["u2_used_m_s"], fw.table["WS2M"])  # WS2M is already a 2 m value
    assert int(fw.table["u2_floor_applied"].sum()) == 0 and fw.table["WS2M"].min() >= 0.5


def test_eto_values_are_physically_sensible(fw):
    eto = fw.table["eto_mm_day"]
    assert np.isfinite(eto).all() and (eto > 0).all() and eto.max() < 15
    assert 3.5 < eto.mean() < 6.0  # tropical lowland; the exact mean is reported in docs/VALIDATION_REPORT.md
    # energy-balance bound: ETo cannot exceed the energy-limited equivalent of Rn plus a bounded advection term
    assert (eto < 0.408 * np.maximum(fw.table["rn_mj_m2_day"], 0) + 6.0).all()
    # dry-season vs wet-season seasonality exists (March-April hot, Rs high) - monthly means differ
    months = np.array([int(d[5:7]) for d in fw.table["date"]])
    assert eto[months == 4].mean() > eto[months == 9].mean()
    assert (fw.table["vpd_kpa"] >= 0).all() and (fw.table["ea_kpa"] <= fw.table["es_kpa"] + 1e-12).all()
    assert (fw.table["rs_rso_raw"] > 0).all() and int(fw.table["rs_rso_limited_to_1"].sum()) == int((fw.table["rs_rso_raw"] > 1).sum())


def test_sensitivity_columns_exist_and_differ_documented_amounts(fw):
    d19 = fw.table["eto_mm_day"] - fw.table["eto_rhmean_eq19_mm_day"]
    d48 = fw.table["eto_mm_day"] - fw.table["eto_tdew_eq48_mm_day"]
    assert np.isfinite(d19).all() and np.isfinite(d48).all()
    assert abs(d19.mean()) < 0.5 and abs(d48.mean()) < 0.5  # same order of magnitude (reported in VALIDATION_REPORT)


# --------------------------------------------------------------------------------- site
def test_site_and_location_evidence_are_consistent(fw):
    site = fw.site
    assert (site["latitude"], site["longitude"]) == (LAT, LON)
    assert (site["province"], site["district"], site["commune"]) == ("Prey Veng", "Svay Antor", "Angkor Tret")
    assert "CANDIDATE" in site["status"] and site["weather_is_station_measurement"] is False
    assert site["day1_sample_coordinate"]["verification"].startswith("FAILED")
    loc = json.loads((FROZEN / "location_verification.json").read_text())
    assert loc["verdict"].startswith("OK") and loc["inside_cambodia_province_union"] is True
    assert (loc["queried_coordinate"]["latitude"], loc["queried_coordinate"]["longitude"]) == (LAT, LON)
    assert loc["matches"]["province"][0]["distance_to_polygon_boundary_m"] > 10_000
    elev = json.loads((FROZEN / "elevation_verification.json").read_text())
    assert elev["coverage_ok"] is True and 5 < elev["point_value_m"] < 20 and site["elevation_m_used_for_eto"] == elev["point_value_m"]
    assert elev["not_used"].startswith("NASA POWER/MERRA-2 grid-cell elevation is NOT used")


def test_original_day1_coordinate_failure_evidence_is_preserved():
    p = Path(__file__).resolve().parents[3] / "docs" / "evidence" / "day03" / "location_verification_ORIGINAL_coordinate_FAILED.json"
    d = json.loads(p.read_text())
    assert (d["queried_coordinate"]["latitude"], d["queried_coordinate"]["longitude"]) == (11.48, 105.99)
    assert d["verdict"].startswith("BLOCKER") and d["inside_cambodia_province_union"] is False and d["matches"]["province"] == []


def test_manifest_file_format_is_sha256sum_compatible():
    for line in (FROZEN / "MANIFEST.sha256").read_text().splitlines():
        h, name = line.split(" *")
        assert len(h) == 64 and (FROZEN / name).exists()
    assert read_manifest(FROZEN)
