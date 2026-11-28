"""Day 7 simulation API: contract, both data sources, provenance, determinism, error handling, safety.

The scientific tests run the REAL OspyAdapter on the frozen weather dataset (about 1.2 s per run; results are cached by the service and by session fixtures).
Stub engines are used ONLY to provoke failures and to count executions; no stub result is ever presented as engine output in an assertion about science.
"""
from __future__ import annotations

import json
import shutil
import threading
import time
import warnings

import pytest

warnings.filterwarnings("ignore", message=".*httpx.*")
from fastapi.testclient import TestClient  # noqa: E402

from ricetwin.api.access import AccessConfigError  # noqa: E402

from ricetwin.api.app import create_app  # noqa: E402
from ricetwin.api.simulation_models import (  # noqa: E402
    ErrorResponse, SimulationEnvelope, SimulationRunRequest, SourcesResponse,
)
from ricetwin.api.simulation_service import (  # noqa: E402
    ApiError, SimulationService, build_provenance, verify_provenance,
)
from ricetwin.crop_engine.adapter import OspyAdapter  # noqa: E402
from ricetwin.crop_engine.exceptions import (  # noqa: E402
    EngineExecutionError, FieldError, IncompleteOutputError, InvalidConfigurationError, UnsupportedEngineVersionError,
)
from ricetwin.crop_engine.models import SimulationResult  # noqa: E402
from ricetwin.synthetic import demo_season  # noqa: E402

LOCAL = ("127.0.0.1", 50000)
LOCAL_URL = "http://127.0.0.1:8000"  # Day 18: engine requests must name this computer in the Host header (ricetwin.api.access)
REMOTE = ("203.0.113.9", 50000)  # TEST-NET-3: not a loopback address
SYN = {"source": "synthetic_demonstration"}
SCI = {"source": "local_scientific"}


class StubEngine:
    """Delegates `run` to a function. Used to count calls, raise chosen errors and make runs slow."""

    def __init__(self, fn):
        self._fn = fn

    def metadata(self):
        return OspyAdapter().metadata()

    def validate(self, request, weather):  # pragma: no cover - not used by the service
        pass

    def run(self, request, weather):
        return self._fn(request, weather)


def stub_service(fn, **kw) -> SimulationService:
    return SimulationService(engine_factory=lambda: StubEngine(fn), **kw)


def client_for(service: SimulationService, host=LOCAL) -> TestClient:
    return TestClient(create_app(service), client=host, base_url=LOCAL_URL)


@pytest.fixture(scope="module")
def service() -> SimulationService:
    return SimulationService()


@pytest.fixture(scope="module")
def client(service) -> TestClient:
    return client_for(service)


@pytest.fixture(scope="module")
def normal(client) -> dict:
    r = client.post("/api/simulations", json=SCI)
    assert r.status_code == 200, r.text
    return r.json()


@pytest.fixture(scope="module")
def synthetic(client) -> dict:
    r = client.post("/api/simulations", json=SYN)
    assert r.status_code == 200, r.text
    return r.json()


# ------------------------------------------------------------------------------------------------------------ contract
def test_health_is_unchanged(client):
    # Day 19: the health contract was deliberately extended with the project version (compatible: the frontend accepts its absence);
    # still an exact comparison, so any other change fails here.
    from ricetwin import __version__

    assert client.get("/api/health").json() == {"status": "ok", "service": "mekong-rice-twin-api", "version": __version__}


def test_sources_lists_both_modes_with_honest_flags(client):
    body = SourcesResponse.model_validate(client.get("/api/simulations/sources").json())
    by = {s.id: s for s in body.sources}
    assert set(by) == {"synthetic_demonstration", "local_scientific"}
    assert by["synthetic_demonstration"].is_synthetic and not by["synthetic_demonstration"].runs_crop_model and by["synthetic_demonstration"].available
    assert by["local_scientific"].runs_crop_model and not by["local_scientific"].is_synthetic and by["local_scientific"].available
    assert by["local_scientific"].scenarios == ("normal", "drought", "excess_water")


def test_openapi_documents_the_routes(client):
    paths = client.get("/openapi.json").json()["paths"]
    assert "/api/simulations" in paths and "post" in paths["/api/simulations"]
    assert "/api/simulations/sources" in paths


@pytest.mark.parametrize("which", ["normal", "synthetic"])
def test_envelope_validates_against_the_models_and_wraps_the_existing_result_contract(which, normal, synthetic):
    body = normal if which == "normal" else synthetic
    env = SimulationEnvelope.model_validate(body)
    assert isinstance(env.result, SimulationResult)  # the SAME contract, not a second one
    assert env.simulation_id == f"sim_{env.result.result_sha256[:20]}"
    assert env.status == "completed" and env.api_version == "1"
    assert env.result.result_sha256 == env.result.compute_hash()
    assert env.provenance.result_sha256 == env.result.result_sha256


@pytest.mark.parametrize("which", ["normal", "synthetic"])
def test_response_contains_only_plain_json_no_third_party_objects(which, normal, synthetic):
    text = json.dumps(normal if which == "normal" else synthetic)
    for needle in ("array(", "<class", "<aquacrop", "numpy.", "pandas.", "Timestamp(", "DataFrame", "object at 0x"):
        assert needle not in text


@pytest.mark.parametrize("which", ["normal", "synthetic"])
def test_complete_daily_series_with_one_date_index(which, normal, synthetic):
    r = (normal if which == "normal" else synthetic)["result"]
    n = len(r["daily"]["dates"])
    assert n > 100
    for group in ("weather", "crop", "water"):
        for name, series in r["daily"][group].items():
            assert len(series) == n, f"{group}.{name}"
    assert r["summary"]["season_length_days"] == n
    assert r["request"]["simulation_start"] == r["daily"]["dates"][0]


def test_exported_api_schemas_match_the_models_so_the_frontend_cannot_drift():
    import importlib.util
    from pathlib import Path

    path = Path(__file__).resolve().parents[2] / "scripts" / "export_contract_schema.py"
    spec = importlib.util.spec_from_file_location("export_contract_schema", path)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    targets = mod.targets()
    assert len(targets) == 8  # Day 9 added the three decision-lab schemas
    assert {"decision_report.schema.json", "decision_evaluation.schema.json", "decision_capabilities.schema.json"} <= {p.name for p in targets}
    for p, text in targets.items():
        assert p.read_text(encoding="utf-8") == text, f"{p.name} is stale: run backend/scripts/export_contract_schema.py"


# ------------------------------------------------------------------------------------------------------------ synthetic mode
def test_synthetic_mode_is_the_deterministic_fixture_and_is_labelled_synthetic(synthetic):
    res = SimulationResult.model_validate(synthetic["result"])
    fixture = demo_season.build()
    assert res.result_sha256 == fixture.result_sha256
    p = synthetic["provenance"]
    assert p["is_synthetic"] is True and p["is_crop_model_output"] is False
    assert p["model_status"] == "NOT_APPLICABLE_SYNTHETIC"
    assert p["engine_name"] == "synthetic-demo-fixture-generator"
    assert "SYNTHETIC" in p["source_label"] and "SYNTHETIC" in res.label
    assert any("No crop model was executed" in t for t in p["limitations"])
    assert {w.code for w in res.warnings} >= {"SYNTHETIC_FIXTURE", "NOT_ENGINE_OUTPUT"}


def test_synthetic_mode_never_touches_the_crop_engine():
    def boom(*a, **k):
        raise AssertionError("the crop engine must not be used in synthetic mode")

    svc = SimulationService(engine_factory=lambda: boom())
    r = client_for(svc).post("/api/simulations", json=SYN)
    assert r.status_code == 200
    assert r.json()["provenance"]["is_crop_model_output"] is False


@pytest.mark.parametrize("extra", [{"scenario": "drought"}, {"engine_crop": "PaddyRiceGDD"}, {"planting_date": "2021-06-15"}])
def test_synthetic_mode_rejects_choices_it_cannot_honour(client, extra):
    r = client.post("/api/simulations", json={**SYN, **extra})
    assert r.status_code == 422 and r.json()["error"]["code"] == "INVALID_REQUEST"


# ------------------------------------------------------------------------------------------------------------ scientific mode
def test_scientific_mode_returns_actual_adapter_results(normal, baseline, adapter):
    req, w = baseline
    direct = adapter.run(req, w)  # independent run of the same documented NORMAL configuration
    res = SimulationResult.model_validate(normal["result"])
    assert res.result_sha256 == direct.result_sha256
    assert res.summary.dry_yield_t_ha == direct.summary.dry_yield_t_ha
    assert res.daily.water.ponded_water_mm == direct.daily.water.ponded_water_mm
    assert res.daily.crop.canopy_cover_fraction == direct.daily.crop.canopy_cover_fraction


def test_scientific_provenance_is_complete_and_honest(normal, baseline, weather_full):
    p, res = normal["provenance"], normal["result"]
    req, w = baseline
    assert p["source"] == "local_scientific" and p["is_synthetic"] is False and p["is_crop_model_output"] is True
    assert p["engine_name"] == "AquaCrop-OSPy" and p["engine_version"] == "3.1.0" and p["official_fao"] is False
    assert p["model_status"] == "PROVISIONAL" and p["calibration_status"] == "NOT_CALIBRATED_NOT_LOCALLY_VALIDATED"
    assert "LOCAL SCIENTIFIC SIMULATION" in p["source_label"] and "not calibrated" in p["source_label"]
    assert p["weather_dataset_id"] == req.weather.dataset_id
    assert p["weather_series_sha256"] == w.series_sha256 == res["weather_series_sha256"]
    assert p["weather_source_raw_sha256"] == weather_full.source_raw_sha256
    assert (p["simulation_start"], p["simulation_end"]) == ("2021-06-15", "2021-12-31")
    assert p["input_sha256"] == req.input_sha256 == res["input_sha256"]
    assert p["result_sha256"] == res["result_sha256"]
    joined = " ".join(p["limitations"])
    for fragment in ("BLOCKED BY PERMISSION", "Not calibrated", "not forecasts", "waterlogging", "licensing is unresolved"):
        assert fragment in joined, fragment
    assert {w_["code"] for w_ in res["warnings"]} >= {"NOT_CALIBRATED_NOT_LOCALLY_VALIDATED"}
    assert not ({w_["code"] for w_ in res["warnings"]} & {"SYNTHETIC_FIXTURE", "NOT_ENGINE_OUTPUT"})


def test_scientific_result_is_complete_before_it_is_returned(normal):
    s = normal["result"]["summary"]
    assert s["season_length_days"] == 104 and s["dry_yield_t_ha"] > 0
    assert normal["result"]["water_balance"]["closes_within_tolerance"] is True
    assert normal["result"]["calibration_status"] == "NOT_CALIBRATED_NOT_LOCALLY_VALIDATED"


def test_scenarios_come_from_the_engine_and_differ_from_normal(client, normal):
    d = client.post("/api/simulations", json={**SCI, "scenario": "drought"}).json()
    e = client.post("/api/simulations", json={**SCI, "scenario": "excess_water"}).json()
    assert d["result"]["scenario_id"] == "drought" and e["result"]["scenario_id"] == "excess_water"
    assert d["result"]["summary"]["dry_yield_t_ha"] < normal["result"]["summary"]["dry_yield_t_ha"]  # drought removes 46 days of rain
    assert e["result"]["summary"]["rain_mm"] == pytest.approx(2 * normal["result"]["summary"]["rain_mm"], rel=1e-9)
    assert any("multiplies the rainfall" in t for t in d["provenance"]["limitations"])
    assert "WEATHER_MODIFIED" in {w["code"] for w in d["result"]["warnings"]}
    assert len({normal["simulation_id"], d["simulation_id"], e["simulation_id"]}) == 3


def test_no_hardcoded_yield_the_api_reports_what_the_engine_computed(client, normal, adapter, weather_full):
    """A constant would be identical for every configuration. Here the yield tracks an independent engine run per configuration."""
    from ricetwin.crop_engine.scenarios import baseline_request, make_scenario

    seen = {}
    for scenario in ("normal", "drought", "excess_water"):
        body = {**SCI, "scenario": scenario}
        api_yield = client.post("/api/simulations", json=body).json()["result"]["summary"]["dry_yield_t_ha"]
        req, w = baseline_request(weather_full, "PaddyRice")
        direct = adapter.run(*make_scenario(scenario, req, w)).summary.dry_yield_t_ha
        assert api_yield == direct
        seen[scenario] = api_yield
    assert len(set(seen.values())) == 3
    res = normal["result"]["daily"]["crop"]
    assert normal["result"]["summary"]["dry_yield_t_ha"] == res["dry_yield_t_ha"][-1]  # the season value is the last daily value, not a number set elsewhere


def test_other_crop_variant_and_planting_date_are_executed_not_substituted(client, normal):
    gdd = client.post("/api/simulations", json={**SCI, "engine_crop": "PaddyRiceGDD"}).json()
    assert gdd["result"]["request"]["crop"]["engine_crop"] == "PaddyRiceGDD"
    assert gdd["result"]["summary"]["season_length_days"] != normal["result"]["summary"]["season_length_days"]
    later = client.post("/api/simulations", json={**SCI, "planting_date": "2020-07-10"}).json()
    assert later["result"]["summary"]["planting_date"] == "2020-07-10"
    assert later["result"]["daily"]["dates"][0] == "2020-07-10"


# ------------------------------------------------------------------------------------------------------------ determinism and repeat requests
def test_identical_requests_give_identical_hashes_and_the_repeat_is_cached(client, normal):
    again = client.post("/api/simulations", json=SCI).json()
    assert again["cached"] is True
    assert again["simulation_id"] == normal["simulation_id"]
    assert again["result"]["result_sha256"] == normal["result"]["result_sha256"]


def test_a_fresh_server_reproduces_the_same_hashes(normal):
    fresh = client_for(SimulationService()).post("/api/simulations", json=SCI).json()
    assert fresh["cached"] is False
    assert fresh["simulation_id"] == normal["simulation_id"]
    assert fresh["result"]["result_sha256"] == normal["result"]["result_sha256"]
    assert fresh["provenance"]["weather_series_sha256"] == normal["provenance"]["weather_series_sha256"]


@pytest.mark.parametrize("name, which", [("ospy_normal_2021_envelope", "normal"), ("synthetic_demo_envelope", "synthetic")])
def test_the_recorded_frontend_test_data_are_true_api_responses(name, which, normal, synthetic):
    from pathlib import Path

    live = normal if which == "normal" else synthetic
    p = Path(__file__).resolve().parents[3] / "frontend" / "src" / "test-data" / f"{name}.json"
    recorded = json.loads(p.read_text(encoding="ascii"))
    assert recorded["result"]["result_sha256"] == live["result"]["result_sha256"], "regenerate with backend/scripts/generate_recorded_result.py"
    assert recorded["simulation_id"] == live["simulation_id"]
    assert recorded["provenance"]["is_synthetic"] == (which == "synthetic")
    SimulationEnvelope.model_validate(recorded)


def test_simultaneous_identical_requests_share_one_engine_run(adapter, baseline):
    precomputed = adapter.run(*baseline)
    calls = []

    def slow(request, weather):
        calls.append(1)
        time.sleep(0.4)
        return precomputed

    svc = stub_service(slow)
    req = SimulationRunRequest(source="local_scientific")
    results = []
    threads = [threading.Thread(target=lambda: results.append(svc.run(req))) for _ in range(5)]
    [t.start() for t in threads]
    [t.join() for t in threads]
    assert len(calls) == 1 and len(results) == 5
    assert {r.result.result_sha256 for r in results} == {precomputed.result_sha256}
    assert svc.run(req).cached is True  # and the finished run is now cached


def test_different_configurations_are_not_confused(adapter, baseline, scenario_results):
    sr = scenario_results["PaddyRice"]
    svc = stub_service(lambda request, weather: sr[request.scenario_id])
    c = client_for(svc)
    a = c.post("/api/simulations", json={**SCI, "scenario": "drought"}).json()
    b = c.post("/api/simulations", json={**SCI, "scenario": "normal"}).json()
    assert a["result"]["scenario_id"] == "drought" and b["result"]["scenario_id"] == "normal"


# ------------------------------------------------------------------------------------------------------------ provenance checks
def test_verify_provenance_accepts_the_two_honest_combinations(normal, synthetic):
    verify_provenance(SimulationRunRequest(**SCI), SimulationResult.model_validate(normal["result"]))
    verify_provenance(SimulationRunRequest(**SYN), SimulationResult.model_validate(synthetic["result"]))


def test_synthetic_numbers_can_never_be_labelled_as_engine_output(synthetic):
    res = SimulationResult.model_validate(synthetic["result"])
    with pytest.raises(ApiError) as e:
        verify_provenance(SimulationRunRequest(**SCI), res)
    assert e.value.code == "PROVENANCE_MISMATCH" and any("scientific source but engine" in d["problem"] for d in e.value.details)


def test_engine_numbers_can_never_be_labelled_synthetic(normal):
    res = SimulationResult.model_validate(normal["result"])
    with pytest.raises(ApiError) as e:
        verify_provenance(SimulationRunRequest(**SYN), res)
    assert e.value.code == "PROVENANCE_MISMATCH"


def test_a_synthetic_result_must_carry_its_synthetic_warnings(synthetic):
    """The label is only honest if the result itself says it is synthetic: stripping the warnings must be refused, with that specific reason."""
    res = SimulationResult.model_validate(synthetic["result"])
    stripped = res.model_copy(update={"warnings": tuple(w for w in res.warnings if w.code not in {"SYNTHETIC_FIXTURE", "NOT_ENGINE_OUTPUT"})})
    with pytest.raises(ApiError) as e:
        verify_provenance(SimulationRunRequest(**SYN), stripped)
    assert any("SYNTHETIC_FIXTURE" in d["problem"] for d in e.value.details), e.value.details
    only_one = res.model_copy(update={"warnings": tuple(w for w in res.warnings if w.code != "NOT_ENGINE_OUTPUT")})
    with pytest.raises(ApiError) as e2:
        verify_provenance(SimulationRunRequest(**SYN), only_one)
    assert any("NOT_ENGINE_OUTPUT" in d["problem"] for d in e2.value.details)


def test_tampered_or_inconsistent_results_are_refused(normal):
    res = SimulationResult.model_validate(normal["result"])
    req = SimulationRunRequest(**SCI)
    tampered = res.model_copy(update={"summary": res.summary.model_copy(update={"dry_yield_t_ha": 99.0})})  # yield changed after hashing
    with pytest.raises(ApiError) as e:
        verify_provenance(req, tampered)
    assert any("result_sha256" in d["problem"] for d in e.value.details)
    claims_fao = res.model_copy(update={"engine": res.engine.model_copy(update={"official_fao": True})})
    with pytest.raises(ApiError):
        verify_provenance(req, claims_fao)
    with pytest.raises(ApiError) as e2:
        verify_provenance(SimulationRunRequest(source="local_scientific", scenario="drought"), res)
    assert any("scenario" in d["problem"] for d in e2.value.details)
    wrong_input = res.model_copy(update={"input_sha256": "0" * 64})
    with pytest.raises(ApiError):
        verify_provenance(req, wrong_input)


def test_service_refuses_to_return_a_mislabelled_result_and_does_not_cache_it(scenario_results):
    synthetic_result = demo_season.build()
    svc = stub_service(lambda request, weather: synthetic_result)  # "scientific" run that returns synthetic numbers
    c = client_for(svc)
    for _ in range(2):  # twice: a refused result must not have been cached
        r = c.post("/api/simulations", json=SCI)
        assert r.status_code == 500 and r.json()["error"]["code"] == "PROVENANCE_MISMATCH"
        assert "result" not in r.json()


def test_build_provenance_is_derived_from_the_result(normal):
    res = SimulationResult.model_validate(normal["result"])
    p = build_provenance(SimulationRunRequest(**SCI), res)
    assert p.input_sha256 == res.input_sha256 and p.weather_series_sha256 == res.weather_series_sha256 and p.executed_utc == res.execution.executed_utc


# ------------------------------------------------------------------------------------------------------------ errors
@pytest.mark.parametrize(
    "body",
    [
        {}, {"source": "nope"}, {"source": "local_scientific", "scenario": "flood"}, {"source": "local_scientific", "extra": 1},
        {"source": "local_scientific", "planting_date": "15/06/2021"}, {"source": "local_scientific", "planting_date": "2021-02-30"},
        {"source": "local_scientific", "planting_date": 20210615}, {"source": "local_scientific", "engine_crop": "Wheat"},
    ],
)
def test_invalid_request_bodies_give_422_with_field_details(client, body):
    r = client.post("/api/simulations", json=body)
    assert r.status_code == 422
    err = ErrorResponse.model_validate(r.json()).error
    assert err.code == "INVALID_REQUEST" and len(err.details) >= 1


def test_non_json_body_is_rejected_cleanly(client):
    r = client.post("/api/simulations", content=b"not json", headers={"content-type": "application/json"})
    assert r.status_code == 422 and r.json()["error"]["code"] == "INVALID_REQUEST"


@pytest.mark.parametrize("date_text, fragment", [("2018-06-15", "too little weather"), ("2023-06-16", "too little weather"), ("2023-12-31", "too little weather")])
def test_planting_dates_outside_what_the_dataset_can_support_are_rejected_before_any_run(client, date_text, fragment):
    r = client.post("/api/simulations", json={**SCI, "planting_date": date_text})
    assert r.status_code == 422
    err = r.json()["error"]
    assert err["code"] == "INVALID_CONFIGURATION" and fragment in err["message"]
    assert err["details"][0]["field"] == "planting_date" and "2023-06-15" in err["details"][0]["message"]


def test_last_accepted_planting_date_runs(client):
    r = client.post("/api/simulations", json={**SCI, "planting_date": "2023-06-15"})
    assert r.status_code == 200 and r.json()["result"]["daily"]["dates"][0] == "2023-06-15"


def test_missing_weather_dataset_is_a_503_and_never_synthetic(tmp_path):
    svc = SimulationService(data_dir=tmp_path / "does-not-exist")
    r = client_for(svc).post("/api/simulations", json=SCI)
    assert r.status_code == 503 and r.json()["error"]["code"] == "WEATHER_DATA_UNAVAILABLE"
    assert "result" not in r.json()
    src = {s["id"]: s for s in client_for(svc).get("/api/simulations/sources").json()["sources"]}
    assert src["local_scientific"]["available"] is False and "weather dataset" in src["local_scientific"]["unavailable_reason"]
    assert src["synthetic_demonstration"]["available"] is True


def test_tampered_weather_dataset_is_refused(tmp_path, frozen_dir):
    copy = tmp_path / "ds"
    shutil.copytree(frozen_dir, copy)
    f = copy / "weather_daily.csv"
    f.write_bytes(f.read_bytes() + b"\n")  # any change breaks the recorded SHA-256
    r = client_for(SimulationService(data_dir=copy)).post("/api/simulations", json=SCI)
    assert r.status_code == 503 and r.json()["error"]["code"] == "WEATHER_DATA_UNAVAILABLE"
    assert r.json()["error"]["details"], "the failed checks must be listed"


@pytest.mark.parametrize(
    "exc, status, code",
    [
        (EngineExecutionError("boom"), 500, "ENGINE_ERROR"),
        (RuntimeError("secret internal path C:/x/y.py line 3"), 500, "ENGINE_ERROR"),
        (UnsupportedEngineVersionError("installed aquacrop is 9.9"), 503, "ENGINE_UNAVAILABLE"),
        (InvalidConfigurationError([FieldError("crop.planting_date", "bad")]), 422, "INVALID_CONFIGURATION"),
        (IncompleteOutputError("model did not finish"), 422, "SIMULATION_INCOMPLETE"),
    ],
)
def test_engine_failures_map_to_stable_errors_without_leaking_internals_or_substituting_data(exc, status, code):
    def fail(request, weather):
        raise exc

    r = client_for(stub_service(fail)).post("/api/simulations", json=SCI)
    assert r.status_code == status
    body = r.json()
    assert body["error"]["code"] == code and "result" not in body
    assert "Traceback" not in json.dumps(body) and "secret internal path" not in json.dumps(body)


def test_empty_result_is_an_error(adapter, baseline):
    real = adapter.run(*baseline)
    empty = real.model_copy(update={"daily": real.daily.model_copy(update={"dates": ()})})  # model_copy does not validate: simulates a broken engine
    r = client_for(stub_service(lambda request, weather: empty)).post("/api/simulations", json=SCI)
    assert r.status_code == 500 and r.json()["error"]["code"] == "EMPTY_RESULT"


def test_timeout_is_a_504_and_the_run_is_not_lost(adapter, baseline):
    precomputed = adapter.run(*baseline)

    def slow(request, weather):
        time.sleep(0.5)
        return precomputed

    svc = stub_service(slow, timeout_s=0.05)
    c = client_for(svc)
    r = c.post("/api/simulations", json=SCI)
    assert r.status_code == 504 and r.json()["error"]["code"] == "SIMULATION_TIMEOUT"
    time.sleep(0.8)  # the run finished in the background
    r2 = c.post("/api/simulations", json=SCI)
    assert r2.status_code == 200 and r2.json()["cached"] is True


def test_a_failed_run_is_not_cached_so_a_retry_can_succeed(adapter, baseline):
    precomputed = adapter.run(*baseline)
    state = {"n": 0}

    def flaky(request, weather):
        state["n"] += 1
        if state["n"] == 1:
            raise EngineExecutionError("first attempt fails")
        return precomputed

    c = client_for(stub_service(flaky))
    assert c.post("/api/simulations", json=SCI).status_code == 500
    assert c.post("/api/simulations", json=SCI).status_code == 200


# ------------------------------------------------------------------------------------------------------------ licensing / local-only safety
def test_scientific_mode_refuses_non_local_clients_but_synthetic_is_open(service):
    remote = client_for(service, REMOTE)
    r = remote.post("/api/simulations", json=SCI)
    assert r.status_code == 403 and r.json()["error"]["code"] == "LOCAL_ONLY"
    assert remote.post("/api/simulations", json=SYN).status_code == 200


def test_remote_scientific_needs_an_explicit_opt_in_and_a_token(service, monkeypatch):
    # Day 18: the opt-in alone no longer opens the engine to the network (it used to); it fails closed until a token is configured,
    # and then only requests carrying the token are served.
    running = client_for(service, REMOTE)  # a server that is already running when the setting appears
    monkeypatch.setenv("RICETWIN_ALLOW_REMOTE_SCIENTIFIC", "1")
    r = running.post("/api/simulations", json=SCI)
    assert r.status_code == 503 and r.json()["error"]["code"] == "ACCESS_MISCONFIGURED"
    with pytest.raises(AccessConfigError):  # and a new server refuses to start with it
        create_app(service)
    token = "t" * 40
    monkeypatch.setenv("RICETWIN_ACCESS_TOKEN", token)
    remote = client_for(service, REMOTE)
    assert remote.post("/api/simulations", json=SCI).status_code == 403
    assert remote.post("/api/simulations", json=SCI, headers={"X-RiceTwin-Token": "x" * 40}).status_code == 403
    assert remote.post("/api/simulations", json=SCI, headers={"X-RiceTwin-Token": token}).status_code == 200


def test_scientific_mode_can_be_disabled_on_a_server(monkeypatch):
    monkeypatch.setenv("RICETWIN_DISABLE_LOCAL_SCIENTIFIC", "1")
    c = client_for(SimulationService())
    r = c.post("/api/simulations", json=SCI)
    assert r.status_code == 403 and r.json()["error"]["code"] == "LOCAL_SCIENTIFIC_DISABLED"
    src = {s["id"]: s for s in c.get("/api/simulations/sources").json()["sources"]}
    assert src["local_scientific"]["available"] is False and "disabled" in src["local_scientific"]["unavailable_reason"]
    assert c.post("/api/simulations", json=SYN).status_code == 200


def test_unavailable_engine_is_reported_in_sources():
    def no_engine():
        raise UnsupportedEngineVersionError("aquacrop could not be imported")

    src = {s["id"]: s for s in client_for(SimulationService(engine_factory=no_engine)).get("/api/simulations/sources").json()["sources"]}
    assert src["local_scientific"]["available"] is False and "not available" in src["local_scientific"]["unavailable_reason"]
