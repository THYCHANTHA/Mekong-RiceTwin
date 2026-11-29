"""Day 18: the engine access policy (ricetwin.api.access) through the real HTTP stack.

The Day 17 review found that a reverse proxy on the same machine connects from 127.0.0.1 for every visitor, so "peer is loopback" let everyone start engine
runs. These tests send exactly such proxied requests and require them to be refused, and check every other rule of the policy. Engine runs are replaced by
a stub so the tests are fast; whether the engine itself works is tested elsewhere.
"""
import pytest
from fastapi.testclient import TestClient

from ricetwin.api.access import AccessConfigError, AccessPolicy, Decision, decide, is_loopback_host
from ricetwin.api.app import SECURITY_HEADERS, create_app
from ricetwin.api.simulation_service import SimulationService
from ricetwin.crop_engine.adapter import OspyAdapter

LOCAL = ("127.0.0.1", 50000)
LOCAL_URL = "http://127.0.0.1:8000"
SCI = {"source": "local_scientific", "scenario": "normal"}
SYN = {"source": "synthetic_demonstration"}
TOKEN = "k" * 48


class _CannedEngine:
    """Returns one precomputed engine result for every run (the policy, not the engine, is under test)."""

    def __init__(self, result):
        self._result = result

    def metadata(self):
        return OspyAdapter().metadata()

    def validate(self, request, weather):  # pragma: no cover
        pass

    def run(self, request, weather):
        return self._result


@pytest.fixture(scope="module")
def service(adapter, baseline):
    result = adapter.run(*baseline)
    return SimulationService(engine_factory=lambda: _CannedEngine(result))


def client(service, peer=LOCAL, base_url=LOCAL_URL):
    return TestClient(create_app(service), client=peer, base_url=base_url)


def code(r):
    return r.json()["error"]["code"], (r.json()["error"]["details"] or [{}])[0].get("reason")


# ----------------------------------------------------------------------------------------------------------- the Day 17 weakness
@pytest.mark.parametrize("header", [
    {"X-Forwarded-For": "198.51.100.7"}, {"X-Real-IP": "198.51.100.7"}, {"Forwarded": "for=198.51.100.7;proto=https"}, {"Via": "1.1 nginx"},
    {"X-Forwarded-Host": "ricetwin.example.org"}, {"X-Forwarded-Proto": "https"}, {"CF-Connecting-IP": "198.51.100.7"},
])
def test_a_request_forwarded_by_a_proxy_on_this_machine_is_not_local(service, header):
    r = client(service).post("/api/simulations", json=SCI, headers=header)
    assert r.status_code == 403 and code(r) == ("LOCAL_ONLY", "PROXIED_REQUEST")


def test_a_proxy_that_passes_the_public_host_name_is_refused(service):
    r = client(service, base_url="http://ricetwin.example.org").post("/api/simulations", json=SCI)
    assert r.status_code == 403 and code(r) == ("LOCAL_ONLY", "NON_LOCAL_HOST")


def test_dns_rebinding_host_is_refused(service):
    r = client(service, base_url="http://attacker.example:8000").post("/api/simulations", json=SCI)
    assert code(r) == ("LOCAL_ONLY", "NON_LOCAL_HOST")


@pytest.mark.parametrize("headers", [
    {"Origin": "https://evil.example"}, {"Referer": "https://evil.example/page"}, {"Origin": "null"}, {"Sec-Fetch-Site": "cross-site"},
])
def test_another_website_cannot_make_the_browser_start_engine_runs(service, headers):
    r = client(service).post("/api/simulations", json=SCI, headers=headers)
    assert r.status_code == 403 and code(r) == ("LOCAL_ONLY", "CROSS_ORIGIN")


def test_the_web_app_on_this_computer_is_served(service):
    # what the browser sends through the Vite proxy: Host 127.0.0.1:5173, Origin and Referer of the app, same-origin fetch metadata
    h = {"Origin": "http://127.0.0.1:5173", "Referer": "http://127.0.0.1:5173/?view=lab", "Sec-Fetch-Site": "same-origin"}
    assert client(service, base_url="http://127.0.0.1:5173").post("/api/simulations", json=SCI, headers=h).status_code == 200
    assert client(service, base_url="http://localhost:5173").post("/api/simulations", json=SCI, headers={"Origin": "http://localhost:5173"}).status_code == 200
    assert client(service, peer=("::1", 5), base_url="http://[::1]:8000").post("/api/simulations", json=SCI).status_code == 200


def test_synthetic_demonstration_and_reading_endpoints_stay_open(service):
    c = client(service, peer=("203.0.113.9", 1), base_url="http://ricetwin.example.org")
    assert c.post("/api/simulations", json=SYN).status_code == 200
    assert c.get("/api/simulations/sources").status_code == 200 and c.get("/api/health").status_code == 200


# ----------------------------------------------------------------------------------------------------------- token
def test_with_a_token_configured_even_local_requests_need_it(service, monkeypatch):
    monkeypatch.setenv("RICETWIN_ACCESS_TOKEN", TOKEN)
    c = client(service)
    assert code(c.post("/api/simulations", json=SCI)) == ("LOCAL_ONLY", "TOKEN_REQUIRED")
    assert code(c.post("/api/simulations", json=SCI, headers={"X-RiceTwin-Token": TOKEN[:-1] + "x"})) == ("LOCAL_ONLY", "TOKEN_REQUIRED")
    assert c.post("/api/simulations", json=SCI, headers={"X-RiceTwin-Token": TOKEN}).status_code == 200
    # a token does not let a proxied request through in local mode
    r = c.post("/api/simulations", json=SCI, headers={"X-RiceTwin-Token": TOKEN, "X-Forwarded-For": "198.51.100.7"})
    assert code(r) == ("LOCAL_ONLY", "PROXIED_REQUEST")


def test_comparisons_and_decisions_use_the_same_policy(service):
    c = client(service)
    for path in ("/api/comparisons", "/api/decisions/optimize"):
        r = c.post(path, json={}, headers={"X-Forwarded-For": "198.51.100.7"})
        assert r.status_code == 403 and code(r) == ("LOCAL_ONLY", "PROXIED_REQUEST"), path


# ----------------------------------------------------------------------------------------------------------- server mode and configuration
def test_server_mode_switches_engine_runs_off_and_hides_the_docs(service, monkeypatch):
    monkeypatch.setenv("RICETWIN_DEPLOYMENT_MODE", "server")
    monkeypatch.setenv("RICETWIN_ACCESS_TOKEN", TOKEN)
    c = client(service)
    r = c.post("/api/simulations", json=SCI, headers={"X-RiceTwin-Token": TOKEN})
    assert r.status_code == 403 and code(r) == ("LOCAL_ONLY", "ENGINE_DISABLED_IN_SERVER_MODE")
    src = {s["id"]: s for s in c.get("/api/simulations/sources").json()["sources"]}
    assert src["local_scientific"]["available"] is False and "server" in src["local_scientific"]["unavailable_reason"]
    assert c.post("/api/simulations", json=SYN).status_code == 200
    assert c.get("/docs").status_code == 404 and c.get("/openapi.json").status_code == 404


@pytest.mark.parametrize("env, message", [
    # Day 21: "public" became a real mode (owner's decision); an unknown mode is still refused
    ({"RICETWIN_DEPLOYMENT_MODE": "production"}, "must be one of"),
    ({"RICETWIN_ACCESS_TOKEN": "short"}, "at least 32"),
    ({"RICETWIN_ALLOW_REMOTE_SCIENTIFIC": "1"}, "requires RICETWIN_ACCESS_TOKEN"),
    # Day 21: public mode never starts without an explicit host list, and never with a token (a token cannot stay secret in a public page)
    ({"RICETWIN_DEPLOYMENT_MODE": "public"}, "requires RICETWIN_ALLOWED_HOSTS"),
    ({"RICETWIN_DEPLOYMENT_MODE": "public", "RICETWIN_ALLOWED_HOSTS": "demo.example.org", "RICETWIN_ACCESS_TOKEN": "x" * 40}, "does not use"),
    ({"RICETWIN_DEPLOYMENT_MODE": "public", "RICETWIN_ALLOWED_HOSTS": "https://demo.example.org"}, "plain host names"),
])
def test_unsafe_configuration_stops_the_server_from_starting(monkeypatch, env, message):
    for k, v in env.items():
        monkeypatch.setenv(k, v)
    with pytest.raises(AccessConfigError, match=message):
        create_app(SimulationService())


def test_policy_unit_rules():
    p = AccessPolicy.from_env({})
    assert p.mode == "local" and p.token is None and not p.allow_remote
    ok = {"host": "127.0.0.1:8000"}
    assert decide(p, "127.0.0.1", ok) == Decision(True)
    assert decide(p, "10.0.0.5", ok).code == "NOT_LOOPBACK"
    assert decide(p, None, ok).code == "NOT_LOOPBACK"
    assert decide(p, "127.0.0.1", {}).code == "NON_LOCAL_HOST"
    assert decide(p, "127.0.0.1", {"host": "127.0.0.1:8000", "origin": "file://x"}).code == "CROSS_ORIGIN"
    assert all(is_loopback_host(h) for h in ("127.0.0.1", "127.8.9.1", "::1", "localhost", "LOCALHOST"))
    assert not any(is_loopback_host(h) for h in ("", None, "0.0.0.0", "10.0.0.1", "localhost.evil.example", "127.0.0.1.nip.io"))
    remote = AccessPolicy.from_env({"RICETWIN_ALLOW_REMOTE_SCIENTIFIC": "1", "RICETWIN_ACCESS_TOKEN": TOKEN})
    assert decide(remote, "203.0.113.9", {"host": "x", "x-ricetwin-token": TOKEN}).allowed
    assert decide(remote, "203.0.113.9", {"host": "x"}).code == "TOKEN_REQUIRED"


# ----------------------------------------------------------------------------------------------------------- CORS, headers, errors
def test_no_cross_origin_access_is_granted(service):
    c = client(service)
    pre = c.options("/api/simulations", headers={"Origin": "https://evil.example", "Access-Control-Request-Method": "POST"})
    assert "access-control-allow-origin" not in {k.lower() for k in pre.headers}
    r = c.post("/api/simulations", json=SYN, headers={"Origin": "https://evil.example"})
    assert "access-control-allow-origin" not in {k.lower() for k in r.headers}


def test_security_headers_on_every_response(service):
    for r in (client(service).get("/api/health"), client(service).post("/api/simulations", json=SCI, headers={"Via": "1.1 x"})):
        for name, value in SECURITY_HEADERS.items():
            assert r.headers.get(name) == value, name


def test_unexpected_errors_return_json_without_internals():
    def broken():
        raise RuntimeError("secret internal detail C:\\path")

    svc = SimulationService(engine_factory=broken)
    app = create_app(svc)

    @app.get("/api/_boom")
    def boom():
        raise RuntimeError("secret internal detail C:\\path")

    r = TestClient(app, client=LOCAL, base_url=LOCAL_URL, raise_server_exceptions=False).get("/api/_boom")
    assert r.status_code == 500 and r.json() == {"error": {"code": "INTERNAL_ERROR", "message": "an unexpected error occurred on the server", "details": []}}
    assert "secret" not in r.text
