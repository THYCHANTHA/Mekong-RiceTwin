"""OspyAdapter against the real AquaCrop-OSPy 3.1.0 and the frozen Prey Veng weather. Offline (network is blocked in conftest)."""
import ast
import json
import shutil
from datetime import date, timedelta
from pathlib import Path

import numpy as np
import pytest

from ricetwin.crop_engine import adapter as adapter_module
from ricetwin.crop_engine.adapter import WEATHER_COLUMN_ORDER, OspyAdapter
from ricetwin.crop_engine.exceptions import EngineExecutionError, IncompleteOutputError, WeatherDataError
from ricetwin.crop_engine.models import SimulationResult
from ricetwin.crop_engine.scenarios import baseline_request, make_scenario
from ricetwin.crop_engine.weather import load_weather_series, verify_site_correspondence
from ricetwin.geo.pip import distance_to_boundary_m, locate_in_geometry
from ricetwin.weather.dataset import load_frozen, write_manifest
from ricetwin.weather.errors import CacheIntegrityError

REPO = Path(__file__).resolve().parents[3]
PL = date(2021, 6, 15)


@pytest.fixture(scope="module")
def normal(scenario_results) -> SimulationResult:
    return scenario_results["PaddyRice"]["normal"]


# =============================================================================================== TASK 0: site / dataset correspondence
def test_frozen_dataset_corresponds_to_the_approved_point(frozen_dir):
    rep = verify_site_correspondence(frozen_dir)
    assert all(rep["checks"].values()) and len(rep["checks"]) == 15
    assert rep["site"]["province"] == "Prey Veng" and rep["elevation_m_used_for_eto"] == pytest.approx(9.926, abs=1e-3)


def test_approved_point_point_in_polygon_from_stored_features(frozen_dir):
    """Offline re-run of the WGS84 point-in-polygon on the stored matched polygons (province, district, commune)."""
    feats = json.loads((frozen_dir / "location_matched_features.geojson").read_text(encoding="utf-8"))["features"]
    by_level = {f["properties"]["level"]: f for f in feats}
    assert sorted(by_level) == [1, 2, 3]
    expect = {1: ("Prey Veng", "KH14"), 2: ("Svay Antor", "KH1413"), 3: ("Angkor Tret", "KH141301")}
    for lvl, (name, code) in expect.items():
        f = by_level[lvl]
        assert (f["properties"]["hrname"], f["properties"]["hrpcode"]) == (name, code)
        assert locate_in_geometry(105.47, 11.55, f["geometry"]) == "inside"
        # every deeper polygon is nested in the shallower one's code prefix
    assert distance_to_boundary_m(105.47, 11.55, by_level[1]["geometry"]) > 20_000
    assert 1_000 < distance_to_boundary_m(105.47, 11.55, by_level[3]["geometry"]) < 3_000
    # a point ~9.9 km outside Svay Rieng (the failed Day 1 sample) is NOT inside the Prey Veng polygon
    assert locate_in_geometry(105.99, 11.48, by_level[1]["geometry"]) == "outside"


def test_day4_reretrieval_confirms_day3_location_and_explains_hash_difference():
    d3 = json.loads((REPO / "docs/evidence/day03/site_candidate/location_verification.json").read_text(encoding="utf-8"))
    d4 = json.loads((REPO / "docs/evidence/day04/location/location_verification.json").read_text(encoding="utf-8"))
    for lvl in ("province", "district", "commune"):
        assert d4["matches"][lvl][0]["properties"] == d3["matches"][lvl][0]["properties"]
        assert d4["datasets"][lvl]["bytes"] == d3["datasets"][lvl]["bytes"] and d4["datasets"][lvl]["feature_count"] == d3["datasets"][lvl]["feature_count"]
    assert d4["verdict"].startswith("OK") and d4["inside_cambodia_province_union"] is True
    # the GeoServer response embeds a request timeStamp, so raw hashes differ although features are identical (see docs/evidence/day04)
    assert d4["datasets"]["province"]["sha256"] != d3["datasets"]["province"]["sha256"]
    village = json.loads((REPO / "docs/evidence/day04/location/mef_village_list_check.json").read_text(encoding="utf-8"))
    assert any(v["village_en"] == "Ta Ream Lech" and v["village_code"] == "14130105" and v["commune_code"] == "141301" for v in village["commune_141301_villages"])


def _tampered_copy(tmp_path, frozen_dir, mutate):
    d = tmp_path / "ds"
    shutil.copytree(frozen_dir, d)
    mutate(d)
    write_manifest(d)  # manifest regenerated, so the files are internally consistent: only the CONTENT disagrees with the approved point
    return d


def test_dataset_with_different_embedded_coordinates_is_refused(tmp_path, frozen_dir):
    def mutate(d):
        s = json.loads((d / "site.json").read_text())
        s["latitude"] = 11.56
        (d / "site.json").write_text(json.dumps(s))
    with pytest.raises(WeatherDataError, match="site_json_coordinates"):
        load_weather_series(_tampered_copy(tmp_path, frozen_dir, mutate))


def test_dataset_request_metadata_for_another_point_is_refused(tmp_path, frozen_dir):
    def mutate(d):
        r = json.loads((d / "request.json").read_text())
        r["query"]["longitude"] = "105.99"
        (d / "request.json").write_text(json.dumps(r))
    with pytest.raises(WeatherDataError, match="request_json_latitude_longitude"):
        load_weather_series(_tampered_copy(tmp_path, frozen_dir, mutate))


def test_dataset_with_failed_location_verdict_is_refused(tmp_path, frozen_dir):
    def mutate(d):
        v = json.loads((d / "location_verification.json").read_text())
        v["verdict"] = "BLOCKER: not located"
        (d / "location_verification.json").write_text(json.dumps(v))
    with pytest.raises(WeatherDataError, match="location_evidence_verdict_ok"):
        load_weather_series(_tampered_copy(tmp_path, frozen_dir, mutate))


def test_dataset_with_wrong_administrative_unit_is_refused(tmp_path, frozen_dir):
    def mutate(d):
        v = json.loads((d / "location_verification.json").read_text())
        v["matches"]["commune"][0]["properties"]["hrname"] = "Somewhere Else"
        (d / "location_verification.json").write_text(json.dumps(v))
    with pytest.raises(WeatherDataError, match="admin_commune"):
        load_weather_series(_tampered_copy(tmp_path, frozen_dir, mutate))


def test_modified_file_without_manifest_update_is_refused_before_anything_is_used(tmp_path, frozen_dir):
    d = tmp_path / "ds"
    shutil.copytree(frozen_dir, d)
    p = d / "weather_daily.csv"
    p.write_bytes(p.read_bytes().replace(b"2021-06-15", b"2021-06-16", 1))
    with pytest.raises(CacheIntegrityError, match="weather_daily.csv"):
        load_weather_series(d)


def test_asking_for_a_different_point_than_the_dataset_is_refused(frozen_dir):
    with pytest.raises(WeatherDataError, match="does not correspond to the approved point"):
        verify_site_correspondence(frozen_dir, latitude=11.48, longitude=105.99)


def test_weather_series_comes_from_the_frozen_files_exactly(weather_full, frozen_dir):
    fw = load_frozen(frozen_dir)
    assert len(weather_full.dates) == 1826 and weather_full.dates[0] == date(2019, 1, 1) and weather_full.dates[-1] == date(2023, 12, 31)
    assert weather_full.source_raw_sha256 == fw.manifest["power_raw_response.json"] == "71d9db898c8bc5a22bd0867395c4d41ae8d6b7eb9e284c5e103668b047ba7cc0"
    assert weather_full.source_table_sha256 == fw.manifest["weather_daily.csv"]
    assert weather_full.column_map == {"MinTemp": "T2M_MIN", "MaxTemp": "T2M_MAX", "Precipitation": "PRECTOTCORR", "ReferenceET": "eto_mm_day"}
    assert np.array_equal(weather_full.tmin_c, fw.table["T2M_MIN"]) and np.array_equal(weather_full.tmax_c, fw.table["T2M_MAX"])
    assert np.array_equal(weather_full.rain_mm, fw.table["PRECTOTCORR"]) and np.array_equal(weather_full.eto_mm, fw.table["eto_mm_day"])
    assert (weather_full.latitude, weather_full.longitude) == (11.55, 105.47)


# =============================================================================================== full season / output completeness / alignment
def test_full_season_output_is_complete_and_aligned(normal):
    r = normal
    n = r.summary.season_length_days
    assert n == 104 and r.summary.harvest_step == n - 1
    d = r.daily
    assert d.dates[0] == PL and d.dates[-1] == PL + timedelta(days=n - 1) and len(d.dates) == n
    assert all(b - a == timedelta(days=1) for a, b in zip(d.dates, d.dates[1:]))
    assert r.summary.last_simulated_date == d.dates[-1] and r.summary.harvest_date == d.dates[-1] + timedelta(days=1) == date(2021, 9, 27)
    assert d.crop.days_after_planting == tuple(range(1, n + 1)) and all(d.crop.growing_season)
    for group in (d.weather, d.crop, d.water):
        for name, series in group.model_dump().items():
            assert len(series) == n, f"{type(group).__name__}.{name} has {len(series)} values, expected {n}"
    assert all(len(row) == 12 for row in d.water.soil_water_content_m3_m3)
    # the engine allocates arrays for the whole 200-day simulation window; rows after harvest must be gone
    assert (date(2021, 12, 31) - PL).days + 1 == 200 and len(d.dates) < 200


def test_every_number_in_the_result_is_finite_and_physically_ordered(normal):
    def walk(x):
        if isinstance(x, (list, tuple)):
            for y in x:
                yield from walk(y)
        elif isinstance(x, float):
            yield x
    for x in walk(normal.model_dump(mode="python", exclude={"execution"})):
        assert np.isfinite(x)
    c, w = normal.daily.crop, normal.daily.water
    assert 0 <= min(c.canopy_cover_fraction) and max(c.canopy_cover_fraction) <= 1 and all(a <= b + 1e-12 for a, b in zip(c.biomass_g_m2, c.biomass_g_m2[1:]))
    assert 0.3 <= min(c.root_depth_m) and max(c.root_depth_m) <= 0.5 and all(a <= b + 1e-12 for a, b in zip(c.root_depth_m, c.root_depth_m[1:]))
    assert all(0 <= x <= 1 for x in c.harvest_index) and all(a <= b + 1e-12 for a, b in zip(c.dry_yield_t_ha, c.dry_yield_t_ha[1:]))
    assert all(es <= ep + 1e-9 for es, ep in zip(w.soil_evaporation_mm, w.soil_evaporation_potential_mm)) and all(t <= tp + 1e-9 for t, tp in zip(w.transpiration_mm, w.transpiration_potential_mm))
    theta = np.array(w.soil_water_content_m3_m3)
    lay = normal.resolved.soil.layers
    assert theta.min() >= 0 and (theta[:, :5] <= lay[0].theta_sat_m3_m3 + 1e-12).all() and (theta[:, 5:] <= lay[1].theta_sat_m3_m3 + 1e-12).all()
    assert min(w.ponded_water_mm) >= 0 and max(w.ponded_water_mm) <= 150.0 + 1e-9


def test_weather_used_is_exactly_the_supplied_weather_on_the_same_dates(normal, weather_full):
    i = (PL - weather_full.dates[0]).days
    n = len(normal.daily.dates)
    assert normal.daily.dates == weather_full.dates[i:i + n]
    assert normal.daily.weather.rain_mm == weather_full.rain_mm[i:i + n] and normal.daily.weather.eto_mm == weather_full.eto_mm[i:i + n]
    assert normal.daily.weather.tmin_c == weather_full.tmin_c[i:i + n] and normal.daily.weather.tmax_c == weather_full.tmax_c[i:i + n]


def test_result_records_every_selected_configuration_and_hash(normal, baseline):
    req, w = baseline
    r = normal
    assert r.input_sha256 == req.input_sha256 == r.request.input_sha256 and r.weather_series_sha256 == w.series_sha256
    assert r.weather_source_raw_sha256 == "71d9db898c8bc5a22bd0867395c4d41ae8d6b7eb9e284c5e103668b047ba7cc0"
    e = r.engine
    assert (e.name, e.version, e.official_fao, e.contract_version) == ("AquaCrop-OSPy", "3.1.0", False, "1.0.0") and e.python_version.startswith("3.12")
    rc = r.resolved
    assert rc.crop_name == "PaddyRice" and rc.planting_mm_dd == "06/15" and rc.weather_column_order == WEATHER_COLUMN_ORDER
    assert rc.bunds and rc.bund_height_mm == 150.0 and rc.initial_ponding_mm == 40.0 and rc.irrigation_method_code == 0
    assert rc.crop_parameters["CCx"] == 0.95 and rc.crop_parameters["WP"] == 19.0 and rc.crop_parameters["Aer"] == -1e10 and rc.crop_parameters["LagAer"] == 1e10
    assert rc.initial_theta_m3_m3 == (0.54,) * 5 + (0.55,) * 7 or rc.initial_theta_m3_m3 == (0.54,) * 5 + (0.55,) * 7
    assert rc.soil.modelled_depth_m == pytest.approx(1.2) and [l.ksat_mm_day for l in rc.soil.layers] == [15.0, 2.0] and rc.soil.curve_number == 77
    assert rc.co2_reference_ppm == 369.41 and rc.co2_ppm_for_simulation_year is not None and 400 < rc.co2_ppm_for_simulation_year < 430


def test_calibration_status_and_parameter_provenance_are_explicit(normal):
    assert normal.calibration_status == "NOT_CALIBRATED_NOT_LOCALLY_VALIDATED"
    prov = {p.name: p for p in normal.parameter_provenance}
    assert not any(p.calibrated for p in normal.parameter_provenance)
    assert prov["calibration"].value == "none" and prov["field_observations"].value == "none" and prov["field_observations"].category == "measured_observation"
    assert prov["crop.CCx"].category == "source_model_default" and "Los Banos" in prov["crop.CCx"].note or "LosBanos" in prov["crop.CCx"].note
    assert prov["weather"].category == "external_gridded_data" and prov["site.location"].category == "cambodia_specific"
    assert prov["field.bund_height_mm"].category == "synthetic_assumption" and prov["simulation.planting_date"].category == "synthetic_assumption"
    codes = {w.code for w in normal.warnings}
    assert {"AERATION_STRESS_DISABLED", "NOT_CALIBRATED_NOT_LOCALLY_VALIDATED", "SINGLE_FIELD_WATER_BALANCE"} <= codes


def test_no_third_party_objects_leak_into_the_result(normal):
    allowed = (str, int, float, bool, date, type(None), tuple, list, dict)

    def walk(x, path="result"):
        assert isinstance(x, allowed), f"{path} has type {type(x)}"
        if isinstance(x, dict):
            for k, v in x.items():
                walk(v, f"{path}.{k}")
        elif isinstance(x, (list, tuple)):
            for i, v in enumerate(x[:3]):
                walk(v, f"{path}[{i}]")
    walk(normal.model_dump(mode="python"))
    hints = OspyAdapter.run.__annotations__
    assert hints["return"] in ("SimulationResult", SimulationResult)


# =============================================================================================== determinism / immutability
def test_same_inputs_give_identical_results(adapter, baseline, normal):
    req, w = baseline
    again = adapter.run(*make_scenario("normal", req, w))
    assert again.result_sha256 == normal.result_sha256 and again.daily == normal.daily and again.summary == normal.summary
    assert again.execution.executed_utc != normal.execution.executed_utc  # run-specific facts are excluded from the hash


def test_result_hash_survives_json_roundtrip_and_detects_edits(normal):
    rt = SimulationResult.model_validate_json(normal.model_dump_json())
    assert rt.compute_hash() == normal.result_sha256 == rt.result_sha256
    edited = normal.model_copy(update={"summary": normal.summary.model_copy(update={"dry_yield_t_ha": normal.summary.dry_yield_t_ha + 0.001})})
    assert edited.compute_hash() != normal.result_sha256


def test_result_is_immutable(normal):
    from pydantic import ValidationError
    with pytest.raises(ValidationError):
        normal.label = "x"
    with pytest.raises(ValidationError):
        normal.summary.dry_yield_t_ha = 99.0
    with pytest.raises(TypeError):
        normal.daily.crop.dry_yield_t_ha[0] = 1.0  # tuples


# =============================================================================================== "no hardcoded yield"
def test_yield_is_computed_from_biomass_and_harvest_index_not_stored(normal):
    c = normal.daily.crop
    assert normal.summary.dry_yield_t_ha == pytest.approx(c.biomass_g_m2[-1] / 100.0 * c.harvest_index_adjusted[-1], rel=1e-9)
    assert normal.summary.fresh_yield_t_ha == pytest.approx(normal.summary.dry_yield_t_ha / (normal.resolved.crop_parameters["YldWC"] / 100.0), rel=1e-9)
    assert normal.summary.yield_potential_t_ha == pytest.approx(c.biomass_no_stress_g_m2[-1] / 100.0 * c.harvest_index[-1], rel=1e-9)
    assert normal.summary.dry_yield_t_ha == c.dry_yield_t_ha[-1]


def test_yield_responds_to_inputs(scenario_results, adapter, weather_full):
    ys = {k: v.summary.dry_yield_t_ha for k, v in scenario_results["PaddyRice"].items()}
    assert len({round(y, 6) for y in ys.values()}) == 3 and ys["drought"] < ys["normal"]
    other_years = {y: adapter.run(*baseline_request(weather_full, planting=date(y, 6, 15), end=date(y, 12, 31))).summary.dry_yield_t_ha for y in (2019, 2022, 2023)}
    assert len({round(v, 6) for v in other_years.values()} | {round(ys["normal"], 6)}) == 4


def test_no_numeric_constant_is_assigned_to_a_yield_in_the_engine_package():
    pkg = REPO / "backend/src/ricetwin/crop_engine"
    offenders = []
    for py in pkg.glob("*.py"):
        for node in ast.walk(ast.parse(py.read_text(encoding="utf-8"))):
            targets = []
            if isinstance(node, ast.Assign):
                targets = [(t, node.value) for t in node.targets]
            elif isinstance(node, ast.AnnAssign) and node.value is not None:
                targets = [(node.target, node.value)]
            elif isinstance(node, ast.keyword) and node.arg:
                targets = [(ast.Name(id=node.arg), node.value)]
            for t, v in targets:
                name = getattr(t, "id", None) or getattr(t, "attr", None) or ""
                if "yield" in name.lower() and isinstance(v, ast.Constant) and isinstance(v.value, (int, float)) and not isinstance(v.value, bool):
                    offenders.append(f"{py.name}:{getattr(node, 'lineno', '?')} {name}={v.value}")
    assert offenders == []


# =============================================================================================== engine traps, demonstrated
def _raw_run(columns, iwc_values=("SAT", "SAT"), start="2021/06/15", end="2021/07/15", plant="06/15", bund_water=40):
    import pandas as pd
    from aquacrop import AquaCropModel, Crop, FieldMngt, InitialWaterContent, IrrigationManagement, Soil

    w = pd.DataFrame({"MinTemp": weather_arrays["tmin"], "MaxTemp": weather_arrays["tmax"], "Precipitation": weather_arrays["rain"], "ReferenceET": weather_arrays["eto"],
                      "Date": weather_arrays["dates"]})[list(columns)]
    fm = FieldMngt(bunds=True, z_bund=0.15, bund_water=bund_water)
    m = AquaCropModel(start, end, w, Soil("Paddy"), Crop("PaddyRice", planting_date=plant),
                      InitialWaterContent(wc_type="Prop", method="Layer", depth_layer=list(range(1, len(iwc_values) + 1)), value=list(iwc_values)),
                      irrigation_management=IrrigationManagement(irrigation_method=0), field_management=fm, fallow_field_management=fm)
    m.run_model(till_termination=True)
    return m


weather_arrays: dict = {}


@pytest.fixture(autouse=True)
def _load_arrays(weather_full):
    import pandas as pd

    if not weather_arrays:
        weather_arrays.update(tmin=np.array(weather_full.tmin_c), tmax=np.array(weather_full.tmax_c), rain=np.array(weather_full.rain_mm),
                              eto=np.array(weather_full.eto_mm), dates=pd.to_datetime([d.isoformat() for d in weather_full.dates]))


@pytest.mark.filterwarnings("ignore:invalid value encountered in scalar divide:RuntimeWarning")  # the swapped rain/ET0 columns give ET0 = 0 days: the engine divides by zero (that is the point)
def test_trap_weather_is_read_by_column_position_not_by_name():
    right = _raw_run(("MinTemp", "MaxTemp", "Precipitation", "ReferenceET", "Date"), start="2021/06/15", end="2021/12/31")
    rain_eto_swapped = _raw_run(("MinTemp", "MaxTemp", "ReferenceET", "Precipitation", "Date"), start="2021/06/15", end="2021/12/31")
    y = lambda m: m.get_simulation_results()["Dry yield (tonne/ha)"].iloc[0]  # noqa: E731
    assert not y(rain_eto_swapped) == pytest.approx(y(right), abs=1e-6)  # rain and ET0 exchanged by position: silently (or NaN) different science
    # NOTE (documented, not asserted): swapping MinTemp/MaxTemp changed NOTHING in four tropical windows tested on Day 4 (GDD method 3 is
    # symmetric in the two temperatures and no heat-stress threshold was crossed), so that mistake would be invisible in yields.
    # The adapter therefore guards the order explicitly (see the next test), instead of relying on results to reveal an error.


def test_adapter_uses_the_correct_column_order_and_matches_the_raw_engine(normal):
    assert WEATHER_COLUMN_ORDER == ("MinTemp", "MaxTemp", "Precipitation", "ReferenceET", "Date")
    raw = _raw_run(WEATHER_COLUMN_ORDER, start="2021/06/15", end="2021/12/31")
    assert raw.get_simulation_results()["Dry yield (tonne/ha)"].iloc[0] == normal.summary.dry_yield_t_ha
    assert raw.get_water_flux()["surface_storage"].iloc[:104].tolist() == list(normal.daily.water.ponded_water_mm)


def test_trap_unspecified_soil_layer_starts_at_zero_water_content():
    one = _raw_run(("MinTemp", "MaxTemp", "Precipitation", "ReferenceET", "Date"), iwc_values=("SAT",), start="2021/06/15", end="2021/06/20")
    two = _raw_run(("MinTemp", "MaxTemp", "Precipitation", "ReferenceET", "Date"), iwc_values=("SAT", "SAT"), start="2021/06/15", end="2021/06/20")
    th1 = one.get_water_storage()[[f"th{i}" for i in range(1, 13)]].iloc[0].to_numpy()
    th2 = two.get_water_storage()[[f"th{i}" for i in range(1, 13)]].iloc[0].to_numpy()
    assert th1[7:].max() < 0.1 < th1[:5].min()  # layer-2 compartments are far below the wilting point (0.39) after day 1
    assert th2.min() > 0.5


def test_adapter_initial_state_is_saturated_in_every_layer(normal):
    assert min(normal.resolved.initial_theta_m3_m3) >= 0.54 and normal.summary.initial_storage_mm == pytest.approx(0.54 * 500 + 0.55 * 700 + 40.0)


def test_trap_engine_resets_soil_water_on_the_planting_day():
    """Starting 14 days before planting, soil water on the planting day jumps back to the initial state (a 'reset', not a physical flux)."""
    m = _raw_run(("MinTemp", "MaxTemp", "Precipitation", "ReferenceET", "Date"), iwc_values=("FC", "FC"), start="2021/06/01", end="2021/07/10", bund_water=0)
    st = m.get_water_storage()
    dz = m.soil.profile["dz"].to_numpy()
    soil = (st[[f"th{i}" for i in range(1, 13)]].to_numpy() * dz * 1000).sum(axis=1)
    jump = soil[14] - soil[13]
    # the fallow soil had re-saturated from rain (about 655 mm); on the planting day (index 14 = 2021-06-15) it is set back to the initial field-capacity state (about 628 mm)
    assert soil[13] > 650 and jump < -20.0


def test_adapter_refuses_to_start_before_planting(adapter, baseline):
    from ricetwin.crop_engine.exceptions import InvalidConfigurationError

    req, w = baseline
    with pytest.raises(InvalidConfigurationError, match="discarded"):
        adapter.validate(req.model_copy(update={"simulation_start": date(2021, 6, 1)}), w)


def test_model_is_fully_executed_before_any_getter_is_called(adapter, baseline, monkeypatch):
    import aquacrop

    order = []
    cls = aquacrop.AquaCropModel
    for name in ("run_model", "get_simulation_results", "get_water_flux", "get_water_storage", "get_crop_growth", "get_additional_information"):
        orig = getattr(cls, name)

        def make(name=name, orig=orig):
            def wrapper(self, *a, **k):
                order.append(name)
                return orig(self, *a, **k)
            return wrapper
        monkeypatch.setattr(cls, name, make())
    adapter.run(*make_scenario("normal", *baseline))
    assert order[0] == "run_model" and order.count("run_model") == 1
    assert set(order[1:]) <= {"get_simulation_results", "get_water_flux", "get_water_storage", "get_crop_growth", "get_additional_information"}


def test_raw_getters_refuse_to_run_before_execution_documenting_why_order_matters():
    import pandas as pd
    from aquacrop import AquaCropModel, Crop, InitialWaterContent, Soil

    m = AquaCropModel("2021/06/15", "2021/07/15", pd.DataFrame({"MinTemp": [20.0], "MaxTemp": [30.0], "Precipitation": [0.0], "ReferenceET": [4.0], "Date": pd.to_datetime(["2021-06-15"])}),
                      Soil("Paddy"), Crop("PaddyRice", planting_date="06/15"), InitialWaterContent(depth_layer=[1, 2], value=["SAT", "SAT"]))
    with pytest.raises(ValueError, match="cannot get results without running"):
        m.get_water_flux()


def test_trap_output_arrays_cover_the_whole_window_and_rows_after_harvest_are_zero():
    m = _raw_run(("MinTemp", "MaxTemp", "Precipitation", "ReferenceET", "Date"), start="2021/06/15", end="2021/12/31")
    fl = m.get_water_flux()
    assert len(fl) == 200 and (fl.iloc[104:].abs().sum().sum() == 0) and (fl.iloc[:104].abs().sum(axis=1) > 0).all()


# =============================================================================================== failures are loud
def test_crop_that_cannot_mature_before_the_end_raises_instead_of_inventing_a_yield(adapter, weather_full):
    req, w = baseline_request(weather_full, end=date(2021, 8, 1))
    with pytest.raises(IncompleteOutputError, match="did not reach harvest"):
        adapter.run(req, w)


def test_engine_exceptions_are_wrapped_not_leaked(adapter, baseline, monkeypatch):
    import aquacrop

    def boom(self, *a, **k):
        raise RuntimeError("engine blew up")
    monkeypatch.setattr(aquacrop.AquaCropModel, "run_model", boom)
    with pytest.raises(EngineExecutionError, match="RuntimeError: engine blew up"):
        adapter.run(*baseline)


def test_adapter_module_constants_document_the_verified_engine_contract():
    assert adapter_module.EXPECTED_VERSION == "3.1.0"
    assert adapter_module.IRRIGATION_CODES == {"none": 0, "soil_moisture_threshold": 1, "schedule": 3, "net": 4, "constant_depth": 5}
