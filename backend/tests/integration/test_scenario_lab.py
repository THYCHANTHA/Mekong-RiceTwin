"""Day 8: the scenario comparison service and API. The three scenarios are executed by the REAL OspyAdapter on the frozen weather dataset; stubs are used only to count
executions or to provoke failures. Expected values come from independent engine runs (session fixtures) and independent calculations, never from constants typed here."""
from __future__ import annotations

import csv
import io
import json
import shutil
import warnings

import pytest
from pydantic import ValidationError

warnings.filterwarnings("ignore", message=".*httpx.*")
from fastapi.testclient import TestClient  # noqa: E402

import ricetwin.scenarios.service as service_module  # noqa: E402
from ricetwin.api.app import create_app  # noqa: E402
from ricetwin.api.simulation_service import ApiError, SimulationService  # noqa: E402
from ricetwin.crop_engine.exceptions import EngineExecutionError  # noqa: E402
from ricetwin.scenarios import economics as eco  # noqa: E402
from ricetwin.scenarios.definitions import definitions  # noqa: E402
from ricetwin.scenarios.exports import EXPORTS, daily_csv, export_header, manifest_json, report_json, summary_csv  # noqa: E402
from ricetwin.scenarios.metrics import METRIC_IDS, compute_metrics  # noqa: E402
from ricetwin.scenarios.models import ComparisonReport, ComparisonRequest  # noqa: E402
from ricetwin.scenarios.service import ComparisonService, scenario_cache_key  # noqa: E402

LOCAL = ("127.0.0.1", 50000)
LOCAL_URL = "http://127.0.0.1:8000"  # Day 18: engine requests must name this computer in the Host header (ricetwin.api.access)
REMOTE = ("203.0.113.9", 50000)
ORDER = ["normal", "drought", "excess_water"]


class CountingEngine:
    """The real adapter, with a call log."""

    def __init__(self, adapter, calls):
        self._a, self._calls = adapter, calls

    def metadata(self):
        return self._a.metadata()

    def validate(self, request, weather):  # pragma: no cover
        self._a.validate(request, weather)

    def run(self, request, weather):
        self._calls.append((request.scenario_id, request.crop.engine_crop, request.crop.planting_date))
        return self._a.run(request, weather)


def counting(adapter):
    calls: list = []
    sim = SimulationService(engine_factory=lambda: CountingEngine(adapter, calls))
    return sim, ComparisonService(sim), calls


@pytest.fixture(scope="module")
def sim():
    return SimulationService()


@pytest.fixture(scope="module")
def lab(sim):
    return ComparisonService(sim)


@pytest.fixture(scope="module")
def report(lab) -> ComparisonReport:
    return lab.compare(ComparisonRequest())


@pytest.fixture(scope="module")
def client(sim):
    return TestClient(create_app(sim), client=LOCAL, base_url=LOCAL_URL)


def out(report, sid):
    return next(o for o in report.outcomes if o.manifest.scenario_id == sid)


# ---------------------------------------------------------------------------------------------------------------- the three executions
def test_all_three_scenarios_are_executed_by_the_real_engine_and_equal_independent_runs(report, scenario_results):
    assert [o.manifest.scenario_id for o in report.outcomes] == ORDER
    for sid in ORDER:
        o, direct = out(report, sid), scenario_results["PaddyRice"][sid]
        assert o.result.result_sha256 == direct.result_sha256, sid  # identical to an independent adapter run
        assert o.result.summary.dry_yield_t_ha == direct.summary.dry_yield_t_ha
        assert o.provenance.engine_name == "AquaCrop-OSPy" and o.provenance.is_crop_model_output and not o.provenance.is_synthetic
        assert o.provenance.model_status == "PROVISIONAL"


def test_results_reproduce_the_day_4_evidence(report):
    """Not constants typed in a test: the committed Day 4 evidence file recorded these hashes and yields when the scenarios were first run."""
    from pathlib import Path

    ev = json.loads((Path(__file__).resolve().parents[3] / "docs" / "evidence" / "day04" / "engine_experiments.json").read_text(encoding="utf-8"))
    day4 = ev["scenarios"]["PaddyRice"]["results"]
    for sid in ORDER:
        assert out(report, sid).result.result_sha256 == day4[sid]["result_sha256"], sid
        assert out(report, sid).result.summary.dry_yield_t_ha == pytest.approx(day4[sid]["yield_dry_t_ha"], rel=1e-12)


def test_scenario_results_differ_in_the_documented_way(report):
    n, d, e = (out(report, s) for s in ORDER)
    m = {s: {x.id: x.value for x in out(report, s).metrics} for s in ORDER}
    assert m["drought"]["dry_yield_t_ha"] < 0.6 * m["normal"]["dry_yield_t_ha"] and m["drought"]["total_runoff_mm"] == 0.0
    assert m["excess_water"]["total_rainfall_mm"] == pytest.approx(2 * m["normal"]["total_rainfall_mm"], rel=1e-12)
    assert m["excess_water"]["total_runoff_mm"] > 3 * m["normal"]["total_runoff_mm"]
    assert len({n.simulation_id, d.simulation_id, e.simulation_id}) == 3


def test_no_flood_damage_is_claimed_and_excess_water_does_not_reduce_yield(report):
    y = {s: out(report, s).result.summary.dry_yield_t_ha for s in ORDER}
    assert y["excess_water"] >= 0.99 * y["normal"]  # the engine has no waterlogging response (documented): excess water must not manufacture a loss
    joined = " ".join(report.statements)
    assert "no validated paddy waterlogging yield response" in joined and "NOT simulated and NOT claimed" in joined
    assert "not weather forecasts" in joined and "ILLUSTRATIVE ESTIMATE" in joined


# ---------------------------------------------------------------------------------------------------------------- inputs, hashes, manifest
def test_normal_uses_the_unchanged_approved_baseline(report, baseline):
    req, w = baseline
    n = out(report, "normal")
    assert n.manifest.input_sha256 == req.input_sha256
    assert n.manifest.transformed_weather_sha256 == n.manifest.original_weather_sha256 == w.series_sha256
    assert n.manifest.rainfall_transformation.kind == "none" and n.manifest.transformation_first_date is None


def test_only_the_documented_weather_transformation_differs_between_scenarios(report):
    ref = out(report, "normal").result.request.model_dump(mode="json", exclude={"scenario_id", "label", "weather"})
    for sid in ("drought", "excess_water"):
        assert out(report, sid).result.request.model_dump(mode="json", exclude={"scenario_id", "label", "weather"}) == ref  # crop, soil, planting, ponding, bunds, irrigation, CO2, window
    n = out(report, "normal").manifest
    for sid in ("drought", "excess_water"):
        e = out(report, sid).manifest
        assert e.original_weather_sha256 == n.original_weather_sha256  # same original data
        assert e.transformed_weather_sha256 != n.transformed_weather_sha256  # different transformed weather
        assert (e.crop, e.soil, e.field, e.irrigation, e.initial_water, e.co2, e.planting_date, e.engine_version) == (n.crop, n.soil, n.field, n.irrigation, n.initial_water, n.co2, n.planting_date, n.engine_version)
        assert e.input_sha256 != n.input_sha256  # the input hash covers the weather binding


def test_manifest_hashes_equal_the_hashes_inside_the_results(report):
    for o in report.outcomes:
        m, r = o.manifest, o.result
        assert m.result_sha256 == r.result_sha256 == r.compute_hash() and m.input_sha256 == r.input_sha256 == r.request.input_sha256
        assert m.transformed_weather_sha256 == r.weather_series_sha256 and m.weather_source_raw_sha256 == r.weather_source_raw_sha256
        assert (m.simulation_start, m.simulation_end, m.planting_date) == (r.request.simulation_start, r.request.simulation_end, r.request.crop.planting_date)
        assert o.simulation_id == f"sim_{r.result_sha256[:20]}" and m.engine_version == "3.1.0" and m.engine_name == "AquaCrop-OSPy"
        assert m.model_status == "PROVISIONAL" and m.calibration_status == "NOT_CALIBRATED_NOT_LOCALLY_VALIDATED" and m.limitations


def test_resolved_transformation_dates_match_the_documented_windows(report):
    d = out(report, "drought").manifest
    assert (d.transformation_first_date.isoformat(), d.transformation_last_date.isoformat()) == ("2021-07-14", "2021-08-28")  # days 30 and 75 after 15 June planting
    e = out(report, "excess_water").manifest
    assert e.transformation_first_date.isoformat() == "2021-06-15" and e.transformation_last_date == e.simulation_end


def test_manifest_hash_covers_its_content(report):
    from ricetwin.scenarios.models import content_hash

    assert report.manifest.manifest_sha256 == content_hash(report.manifest, {"manifest_sha256"})
    tampered = report.manifest.model_copy(update={"engine_version": "9.9.9"})
    assert content_hash(tampered, {"manifest_sha256"}) != report.manifest.manifest_sha256
    assert report.manifest.dataset_id == report.manifest.entries[0].weather_dataset_id and len(report.manifest.entries) == 3


def test_models_are_immutable_after_execution(report):
    before = definitions()
    with pytest.raises(ValidationError):
        report.outcomes[0].manifest.result_sha256 = "x"  # type: ignore[misc]
    with pytest.raises(ValidationError):
        report.manifest.entries[1].rainfall_transformation.factor = 5.0  # type: ignore[misc]
    with pytest.raises(ValidationError):
        report.outcomes[1].definition.name = "x"  # type: ignore[misc]
    assert definitions() == before  # running scenarios never alters the definitions


# ---------------------------------------------------------------------------------------------------------------- metrics, economics, series in the report
def test_report_metrics_equal_a_fresh_calculation_from_the_returned_results(report):
    for o in report.outcomes:
        assert o.metrics == compute_metrics(o.result) and [m.id for m in o.metrics] == list(METRIC_IDS)
    assert all(d.absolute == 0.0 for d in out(report, "normal").deltas_vs_normal if d.absolute is not None)


def test_economics_in_the_report_follow_the_yields_and_are_labelled(report):
    for o in report.outcomes:
        ec = o.economics
        assert ec.yield_t_ha == o.result.summary.dry_yield_t_ha and ec.status == "ILLUSTRATIVE_ESTIMATE"
        assert ec.profit_usd == pytest.approx(ec.gross_revenue_usd - ec.total_cost_usd)
    assert report.economics_inputs_are_defaults is True and report.economics_inputs == eco.EconomicsInputs()
    assert out(report, "drought").economics.profit_usd < out(report, "normal").economics.profit_usd


def test_changing_economics_changes_economics_only_and_runs_no_engine(adapter):
    sim, lab, calls = counting(adapter)
    a = lab.compare(ComparisonRequest())
    assert len(calls) == 3
    b = lab.compare(ComparisonRequest(economics=eco.EconomicsInputs(price_per_kg_usd=0.60, labor_cost_per_ha_usd=100)))
    assert len(calls) == 3, "an economics-only change must not re-execute the engine"
    assert b.economics_inputs_are_defaults is False
    for sid in ORDER:
        assert out(b, sid).result.result_sha256 == out(a, sid).result.result_sha256 and out(b, sid).metrics == out(a, sid).metrics
        assert out(b, sid).economics.gross_revenue_usd == pytest.approx(2 * out(a, sid).economics.gross_revenue_usd)
    assert b.report_sha256 != a.report_sha256


def test_series_are_date_aligned_and_in_the_report(report):
    s = report.series
    assert s.dates == out(report, "normal").result.daily.dates and "calendar date" in s.alignment_note
    ids = [c.id for c in s.channels]
    for needed in ("biomass_g_m2", "canopy_cover_fraction", "ponded_water_mm", "cumulative_evapotranspiration_mm", "cumulative_rainfall_mm"):
        assert needed in ids
    pond = {v.scenario_id: v.values for c in s.channels if c.id == "ponded_water_mm" for v in c.by_scenario}
    for sid in ORDER:
        assert pond[sid] == out(report, sid).result.daily.water.ponded_water_mm


# ---------------------------------------------------------------------------------------------------------------- determinism and cache
def test_a_fresh_service_reproduces_every_hash(report):
    again = ComparisonService(SimulationService()).compare(ComparisonRequest())
    assert (again.comparison_id, again.report_sha256, again.manifest.manifest_sha256) == (report.comparison_id, report.report_sha256, report.manifest.manifest_sha256)
    assert [o.result.result_sha256 for o in again.outcomes] == [o.result.result_sha256 for o in report.outcomes]
    assert report.comparison_id == f"cmp_{report.report_sha256[:20]}"


def test_repeated_requests_execute_each_scenario_once(adapter):
    sim, lab, calls = counting(adapter)
    a, b = lab.compare(ComparisonRequest()), lab.compare(ComparisonRequest())
    assert sorted(c[0] for c in calls) == sorted(ORDER) and len(calls) == 3
    assert a.report_sha256 == b.report_sha256 and lab.executions == 3


def test_scenarios_run_sequentially_in_canonical_order(adapter):
    _, lab, calls = counting(adapter)
    lab.compare(ComparisonRequest(scenarios=("excess_water", "drought", "normal")))
    assert [c[0] for c in calls] == ORDER


def test_cache_is_isolated_by_crop_and_planting_date(adapter):
    sim, lab, calls = counting(adapter)
    a = lab.compare(ComparisonRequest())
    gdd = lab.compare(ComparisonRequest(engine_crop="PaddyRiceGDD"))
    later = lab.compare(ComparisonRequest(planting_date="2020-07-10"))
    assert len(calls) == 9, "three different configurations must trigger nine executions, no result reused across them"
    assert {o.manifest.crop.engine_crop for o in gdd.outcomes} == {"PaddyRiceGDD"} and {o.manifest.crop.engine_crop for o in a.outcomes} == {"PaddyRice"}
    assert later.outcomes[0].manifest.planting_date.isoformat() == "2020-07-10" and later.outcomes[0].result.daily.dates[0].isoformat() == "2020-07-10"
    keys = {o.manifest.cache_key for r in (a, gdd, later) for o in r.outcomes}
    assert len(keys) == 9
    assert out(gdd, "normal").result.result_sha256 != out(a, "normal").result.result_sha256


def test_the_cache_key_changes_with_every_component(adapter, sim):
    from ricetwin.api.simulation_models import SimulationRunRequest

    engine = adapter.metadata()
    d = definitions()["drought"]
    sreq, sw, orig = sim.scenario_inputs(SimulationRunRequest(source="local_scientific", scenario="drought"))
    base = scenario_cache_key(engine, orig.series_sha256, sw.series_sha256, sreq.input_sha256, d)
    assert base == scenario_cache_key(engine, orig.series_sha256, sw.series_sha256, sreq.input_sha256, d)  # stable
    variants = {
        "engine version": scenario_cache_key(engine.model_copy(update={"version": "9.9.9"}), orig.series_sha256, sw.series_sha256, sreq.input_sha256, d),
        "engine name": scenario_cache_key(engine.model_copy(update={"name": "Other"}), orig.series_sha256, sw.series_sha256, sreq.input_sha256, d),
        "original weather": scenario_cache_key(engine, "0" * 64, sw.series_sha256, sreq.input_sha256, d),
        "transformed weather": scenario_cache_key(engine, orig.series_sha256, "1" * 64, sreq.input_sha256, d),
        "input (crop/soil/management/planting)": scenario_cache_key(engine, orig.series_sha256, sw.series_sha256, "2" * 64, d),
        "scenario definition": scenario_cache_key(engine, orig.series_sha256, sw.series_sha256, sreq.input_sha256, d.model_copy(update={"rainfall": d.rainfall.model_copy(update={"factor": 0.5})})),
    }
    assert len({base, *variants.values()}) == 7, {k: v == base for k, v in variants.items()}


# ---------------------------------------------------------------------------------------------------------------- errors and safety
def test_a_subset_with_normal_is_allowed(lab):
    r = lab.compare(ComparisonRequest(scenarios=("normal", "drought")))
    assert [o.manifest.scenario_id for o in r.outcomes] == ["normal", "drought"] and len(r.manifest.entries) == 2


def test_a_failing_scenario_fails_the_whole_comparison_without_partial_results(adapter):
    def run(request, weather):
        if request.scenario_id == "drought":
            raise EngineExecutionError("boom")
        return adapter.run(request, weather)

    class Eng(CountingEngine):
        def run(self, request, weather):
            return run(request, weather)

    sim = SimulationService(engine_factory=lambda: Eng(adapter, []))
    r = TestClient(create_app(sim), client=LOCAL, base_url=LOCAL_URL).post("/api/comparisons", json={})
    assert r.status_code == 500 and r.json()["error"]["code"] == "ENGINE_ERROR"
    assert "outcomes" not in r.json() and "result" not in r.json()


def test_a_result_that_does_not_belong_to_its_scenario_is_refused(adapter, scenario_results):
    class Wrong(CountingEngine):
        def run(self, request, weather):
            return scenario_results["PaddyRice"]["normal"]  # the NORMAL result returned for every scenario

    sim = SimulationService(engine_factory=lambda: Wrong(adapter, []))
    with pytest.raises(ApiError) as e:
        ComparisonService(sim).compare(ComparisonRequest())
    assert e.value.code == "PROVENANCE_MISMATCH"


def test_a_self_consistent_result_for_other_inputs_is_refused_by_the_comparison(adapter, weather_full):
    """A result that is internally consistent (so the simulation service accepts it) but was computed for a DIFFERENT planting date than the one prepared for this
    scenario must be refused by the comparison itself, not reported as if it belonged to the request."""
    from datetime import date

    from ricetwin.crop_engine.scenarios import baseline_request, make_scenario

    req, w = baseline_request(weather_full, "PaddyRice", planting=date(2020, 7, 10), end=date(2020, 12, 31))
    other = {sid: adapter.run(*make_scenario(sid, req, w)) for sid in ORDER}  # real results, but for a 2020 season

    class Wrong(CountingEngine):
        def run(self, request, weather):
            return other[request.scenario_id]

    with pytest.raises(ApiError) as e:
        ComparisonService(SimulationService(engine_factory=lambda: Wrong(adapter, []))).compare(ComparisonRequest())  # asks for the 2021 baseline
    assert e.value.code == "PROVENANCE_MISMATCH"
    details = " ".join(d["problem"] for d in e.value.details)
    assert "different input" in details and "weather hash" in details


def test_scenarios_whose_inputs_differ_beyond_the_weather_are_refused(adapter):
    """If anything other than the documented rainfall transformation differs from NORMAL (here: the initial ponding of DROUGHT), the comparison must refuse it."""
    sim = SimulationService()
    original = sim.scenario_inputs

    def sneaky(request):
        sreq, sw, orig = original(request)
        if request.scenario == "drought":
            sreq = sreq.model_copy(update={"field": sreq.field.model_copy(update={"initial_ponding_mm": 20.0})})
        return sreq, sw, orig

    sim.scenario_inputs = sneaky  # type: ignore[method-assign]
    with pytest.raises(ApiError) as e:
        ComparisonService(sim).compare(ComparisonRequest())
    assert e.value.code == "SCENARIO_INPUT_MISMATCH" and "DROUGHT" in e.value.message


def test_a_wrong_weather_transformation_is_detected(monkeypatch, adapter):
    original = service_module.transformed_weather
    monkeypatch.setattr(service_module, "transformed_weather", lambda orig, t, planting: orig if t.kind == "multiplier" else original(orig, t, planting))
    with pytest.raises(ApiError) as e:
        ComparisonService(SimulationService()).compare(ComparisonRequest())
    assert e.value.code == "WEATHER_TRANSFORMATION_MISMATCH"


@pytest.mark.parametrize("body", [{"scenarios": ["drought"]}, {"scenarios": ["normal", "normal"]}, {"scenarios": ["normal", "flood"]}, {"economics": {"price_per_kg_usd": -1}},
                                  {"economics": {"area_ha": 0}}, {"planting_date": "31-12-2021"}, {"engine_crop": "Wheat"}, {"extra": 1}, []])
def test_invalid_comparison_requests_are_rejected_with_field_details(client, body):
    r = client.post("/api/comparisons", json=body)
    assert r.status_code == 422 and r.json()["error"]["code"] == "INVALID_REQUEST" and r.json()["error"]["details"]


@pytest.mark.parametrize("date_text", ["2018-06-15", "2023-06-16"])
def test_invalid_planting_dates_are_rejected_before_any_run(adapter, date_text):
    sim, lab, calls = counting(adapter)
    r = TestClient(create_app(sim), client=LOCAL, base_url=LOCAL_URL).post("/api/comparisons", json={"planting_date": date_text})
    assert r.status_code == 422 and r.json()["error"]["code"] == "INVALID_CONFIGURATION" and calls == []


def test_missing_and_tampered_weather_data_are_503_and_never_synthetic(tmp_path, frozen_dir):
    r = TestClient(create_app(SimulationService(data_dir=tmp_path / "nope")), client=LOCAL, base_url=LOCAL_URL).post("/api/comparisons", json={})
    assert r.status_code == 503 and r.json()["error"]["code"] == "WEATHER_DATA_UNAVAILABLE" and "outcomes" not in r.json()
    copy = tmp_path / "ds"
    shutil.copytree(frozen_dir, copy)
    f = copy / "weather_daily.csv"
    f.write_bytes(f.read_bytes() + b"\n")
    r2 = TestClient(create_app(SimulationService(data_dir=copy)), client=LOCAL, base_url=LOCAL_URL).post("/api/comparisons", json={})
    assert r2.status_code == 503 and r2.json()["error"]["code"] == "WEATHER_DATA_UNAVAILABLE"


def test_comparison_is_local_only(sim):
    remote = TestClient(create_app(sim), client=REMOTE)
    for path in ("/api/comparisons", "/api/comparisons/export/summary_csv"):
        r = remote.post(path, json={})
        assert r.status_code == 403 and r.json()["error"]["code"] == "LOCAL_ONLY", path


def test_comparison_can_be_disabled_on_a_server(monkeypatch):
    monkeypatch.setenv("RICETWIN_DISABLE_LOCAL_SCIENTIFIC", "1")
    r = TestClient(create_app(SimulationService()), client=LOCAL, base_url=LOCAL_URL).post("/api/comparisons", json={})
    assert r.status_code == 403 and r.json()["error"]["code"] == "LOCAL_SCIENTIFIC_DISABLED"


def test_engine_unavailable_is_reported(adapter):
    from ricetwin.crop_engine.exceptions import UnsupportedEngineVersionError

    def no_engine():
        raise UnsupportedEngineVersionError("aquacrop could not be imported")

    r = TestClient(create_app(SimulationService(engine_factory=no_engine)), client=LOCAL, base_url=LOCAL_URL).post("/api/comparisons", json={})
    assert r.status_code == 503 and r.json()["error"]["code"] == "ENGINE_UNAVAILABLE"


# ---------------------------------------------------------------------------------------------------------------- the HTTP API and exports
def test_api_returns_the_same_report_as_the_service(client, report):
    r = client.post("/api/comparisons", json={})
    assert r.status_code == 200
    body = ComparisonReport.model_validate(r.json())
    assert body.comparison_id == report.comparison_id and body.report_sha256 == report.report_sha256
    assert "/api/comparisons" in client.get("/openapi.json").json()["paths"]


def parse_csv(text: str) -> tuple[list[str], list[dict]]:
    comments = [ln for ln in text.splitlines() if ln.startswith("#")]
    body = "\n".join(ln for ln in text.splitlines() if not ln.startswith("#"))
    return comments, list(csv.DictReader(io.StringIO(body)))


def test_summary_csv_has_provenance_units_and_the_report_values(report):
    comments, rows = parse_csv(summary_csv(report))
    head = "\n".join(comments)
    for needle in ("AquaCrop-OSPy 3.1.0", report.comparison_id, report.report_sha256, "PROVISIONAL", "NOT_CALIBRATED_NOT_LOCALLY_VALIDATED", "STATEMENT: DROUGHT and EXCESS WATER are controlled synthetic",
                   "no validated paddy waterlogging yield response", "ILLUSTRATIVE ESTIMATE", "LIMITATION:", "BLOCKED BY PERMISSION", "price 0.3/kg"):
        assert needle in head, needle
    for e in report.manifest.entries:
        for h in (e.original_weather_sha256, e.transformed_weather_sha256, e.input_sha256, e.result_sha256):
            assert h in head
        assert e.simulation_start.isoformat() in head and str(e.planting_date) in head
    assert head.count("# scenario ") == 3 and "last simulated day per scenario" in head
    assert rows and all(r["unit"] != "" for r in rows)
    y = next(r for r in rows if r["scenario_id"] == "drought" and r["metric_id"] == "dry_yield_t_ha")
    assert float(y["value"]) == out(report, "drought").result.summary.dry_yield_t_ha and y["unit"] == "t/ha" and float(y["delta_percent_vs_normal"]) < -50
    irr = next(r for r in rows if r["scenario_id"] == "normal" and r["metric_id"] == "irrigation_water_productivity_kg_m3")
    assert irr["available"] == "false" and irr["value"] == "" and "no irrigation" in irr["unavailable_reason"]
    assert {r["scenario_id"] for r in rows} == set(ORDER) and any(r["group"].startswith("economics") for r in rows)
    assert len([r for r in rows if r["metric_id"] in METRIC_IDS]) == 3 * len(METRIC_IDS)


def test_daily_csv_is_date_aligned_with_units_and_blank_cells_for_missing_records(report):
    comments, rows = parse_csv(daily_csv(report))
    assert any("units:" in c and "g/m2" in c and "mm/day" in c and "cumulative" in c for c in comments)
    assert any("alignment:" in c for c in comments) and any("AquaCrop-OSPy 3.1.0" in c for c in comments)
    assert len(rows) == 104 and rows[0]["date"] == "2021-06-15" and rows[0]["day_after_planting"] == "1" and rows[-1]["day_after_planting"] == "104"
    for sid in ORDER:
        assert float(rows[60][f"ponded_water_mm__{sid}"]) == out(report, sid).result.daily.water.ponded_water_mm[60]
        assert float(rows[-1][f"cumulative_rainfall_mm__{sid}"]) == pytest.approx(out(report, sid).metrics[METRIC_IDS.index("total_rainfall_mm")].value)
    assert float(rows[10]["biomass_g_m2__drought"]) == out(report, "drought").result.daily.crop.biomass_g_m2[10]


def test_json_exports_carry_the_full_provenance_header(report):
    m = json.loads(manifest_json(report))
    assert set(m) == {"export_header", "request", "manifest"} and m["manifest"]["manifest_sha256"] == report.manifest.manifest_sha256
    h = m["export_header"]
    assert h["engine"] == {"name": "AquaCrop-OSPy", "version": "3.1.0"} and h["model_status"] == "PROVISIONAL" and h["limitations"] and h["statements"]
    assert [s["scenario_id"] for s in h["scenarios"]] == ORDER and h["scenarios"][1]["transformation_first_date"] == "2021-07-14"
    full = json.loads(report_json(report))
    assert full["export_header"] == h
    again = ComparisonReport.model_validate(full["report"])
    assert again.report_sha256 == report.report_sha256 and len(again.outcomes) == 3  # complete daily outputs round-trip
    assert len(full["report"]["outcomes"][0]["result"]["daily"]["dates"]) == 104


def test_exports_contain_no_source_code_or_local_paths(report):
    for build, _, _ in EXPORTS.values():
        text = build(report)
        for needle in ("site-packages", "import numpy", "def ", "C:\\\\Users", "C:/Users", ".venv"):
            assert needle not in text, needle


@pytest.mark.parametrize("kind, media, ext", [("summary_csv", "text/csv", "csv"), ("daily_csv", "text/csv", "csv"), ("manifest_json", "application/json", "json"), ("report_json", "application/json", "json")])
def test_export_endpoints(client, report, kind, media, ext):
    r = client.post(f"/api/comparisons/export/{kind}", json={})
    assert r.status_code == 200 and r.headers["content-type"].startswith(media)
    assert r.headers["content-disposition"] == f'attachment; filename="mekong_ricetwin_{kind}_{report.comparison_id}.{ext}"'
    assert r.text == EXPORTS[kind][0](report)
    assert export_header(report)["comparison_id"] in r.text


def test_export_reuses_cached_results_and_reflects_economics_inputs(adapter):
    sim, lab, calls = counting(adapter)
    c = TestClient(create_app(sim), client=LOCAL, base_url=LOCAL_URL)
    c.post("/api/comparisons", json={})
    n = len(calls)
    r = c.post("/api/comparisons/export/summary_csv", json={"economics": {"price_per_kg_usd": 0.55}})
    assert r.status_code == 200 and len(calls) == n == 3 and "price 0.55/kg" in r.text and "user-configured" in r.text


def test_unknown_export_kind_is_rejected(client):
    r = client.post("/api/comparisons/export/pdf", json={})
    assert r.status_code == 422 and r.json()["error"]["code"] == "INVALID_REQUEST"
