"""Day 21: the PUBLIC deployment mode (owner's decision to publish the live model): open engine runs on allowed hosts, with cost limits.

Engine runs are replaced by a stub (as in test_access_policy.py): the policy and the limits are under test, not the engine.
"""
from datetime import date

import pytest
from fastapi.testclient import TestClient

from ricetwin.api.access import AccessPolicy, decide
from ricetwin.api.app import IMMUTABLE, create_app
from ricetwin.api.limits import PublicLimits, cost_of
from ricetwin.api.simulation_service import SimulationService
from ricetwin.crop_engine.adapter import OspyAdapter

HOST = "ricetwin-demo.example.org"
SITE = f"https://{HOST}"
VISITOR = ("203.0.113.9", 40000)  # a remote visitor, not this computer
SCI = {"source": "local_scientific", "scenario": "normal"}
SYN = {"source": "synthetic_demonstration"}


class _CannedEngine:
    def __init__(self, result):
        self._result = result

    def metadata(self):
        return OspyAdapter().metadata()

    def validate(self, request, weather):  # pragma: no cover
        pass

    def run(self, request, weather):
        return self._result


@pytest.fixture(scope="module")
def result(adapter, baseline):
    return adapter.run(*baseline)


@pytest.fixture
def public(monkeypatch):
    monkeypatch.setenv("RICETWIN_DEPLOYMENT_MODE", "public")
    monkeypatch.setenv("RICETWIN_ALLOWED_HOSTS", f"{HOST}, www.{HOST}")
    for name in ("RICETWIN_ACCESS_TOKEN", "RICETWIN_ALLOW_REMOTE_SCIENTIFIC", "RICETWIN_STATIC_DIR", "RICETWIN_TRUST_PROXY",
                 "RICETWIN_PUBLIC_RATE", "RICETWIN_PUBLIC_MAX_CONCURRENT", "RICETWIN_PUBLIC_DAILY_BUDGET", "RICETWIN_PUBLIC_MAX_BODY_BYTES"):
        monkeypatch.delenv(name, raising=False)
    return monkeypatch


def client(result, base_url=SITE, peer=VISITOR):
    service = SimulationService(engine_factory=lambda: _CannedEngine(result))
    return TestClient(create_app(service), client=peer, base_url=base_url)


def err(r):
    body = r.json()["error"]
    return body["code"], (body["details"] or [{}])[0].get("reason")


# ------------------------------------------------------------------------------------------------ access
def test_a_remote_visitor_on_an_allowed_host_can_run_the_crop_model_without_a_token(public, result):
    c = client(result)
    r = c.post("/api/simulations", json=SCI, headers={"Origin": SITE, "Sec-Fetch-Site": "same-origin"})
    assert r.status_code == 200, r.text
    assert r.json()["result"]["result_sha256"] == result.result_sha256
    src = {s["id"]: s for s in c.get("/api/simulations/sources").json()["sources"]}
    assert src["local_scientific"]["available"] is True and "public demo server" in src["local_scientific"]["description"]


def test_another_host_name_is_refused(public, result):
    r = client(result, base_url="https://evil.example.net").post("/api/simulations", json=SCI)
    assert r.status_code == 403 and err(r) == ("FORBIDDEN_ORIGIN", "HOST_NOT_ALLOWED")


@pytest.mark.parametrize("headers", [{"Origin": "https://evil.example.net"}, {"Referer": "https://evil.example.net/page"}, {"Origin": "null"},
                                     {"Sec-Fetch-Site": "cross-site"}])
def test_pages_of_other_websites_cannot_start_runs(public, result, headers):
    r = client(result).post("/api/simulations", json=SCI, headers=headers)
    assert r.status_code == 403 and err(r) == ("FORBIDDEN_ORIGIN", "CROSS_ORIGIN")


def test_all_allowed_host_names_work_and_comparisons_and_decisions_are_guarded_too(public, result):
    assert client(result, base_url=f"https://www.{HOST}").post("/api/simulations", json=SCI).status_code == 200
    bad = client(result, base_url="https://evil.example.net")
    assert bad.post("/api/comparisons", json={}).status_code in (403, 422)
    for path in ("/api/comparisons", "/api/decisions/optimize", "/api/decisions/evaluate"):
        r = bad.post(path, json={})
        assert r.status_code != 200


def test_public_mode_hides_the_api_docs(public, result):
    c = client(result)
    assert c.get("/docs").status_code == 404 and c.get("/openapi.json").status_code == 404


def test_policy_unit_rules_for_public_mode():
    p = AccessPolicy.from_env({"RICETWIN_DEPLOYMENT_MODE": "public", "RICETWIN_ALLOWED_HOSTS": "A.example.org"})
    assert p.is_public and p.engine_runs_enabled and p.allowed_hosts == frozenset({"a.example.org"}) and p.token is None
    assert decide(p, "198.51.100.1", {"host": "a.example.org:443"}).allowed  # a port in the Host header is fine
    assert not decide(p, "198.51.100.1", {"host": "b.example.org"}).allowed
    assert not decide(p, "198.51.100.1", {}).allowed  # no Host at all
    assert not decide(p, "198.51.100.1", {"host": "a.example.org", "origin": "ftp://a.example.org"}).allowed
    server = AccessPolicy.from_env({"RICETWIN_DEPLOYMENT_MODE": "server"})
    assert not server.engine_runs_enabled and not server.is_public


# ------------------------------------------------------------------------------------------------ cost limits (HTTP)
def test_the_per_client_rate_limit_answers_429_with_retry_after(public, result):
    public.setenv("RICETWIN_PUBLIC_RATE", "2/600")
    c = client(result)
    assert [c.post("/api/simulations", json=SYN).status_code for _ in range(2)] == [200, 200]
    r = c.post("/api/simulations", json=SYN)
    assert r.status_code == 429 and r.json()["error"]["code"] == "RATE_LIMITED" and int(r.headers["Retry-After"]) > 0
    assert c.get("/api/health").status_code == 200  # GET requests are not limited


def test_another_client_has_its_own_rate_allowance(public, result):
    public.setenv("RICETWIN_PUBLIC_RATE", "1/600")
    app = create_app(SimulationService(engine_factory=lambda: _CannedEngine(result)))
    a = TestClient(app, client=("203.0.113.1", 1), base_url=SITE)
    b = TestClient(app, client=("203.0.113.2", 1), base_url=SITE)
    assert a.post("/api/simulations", json=SYN).status_code == 200
    assert a.post("/api/simulations", json=SYN).status_code == 429
    assert b.post("/api/simulations", json=SYN).status_code == 200


def test_a_large_body_is_refused_before_it_is_read(public, result):
    public.setenv("RICETWIN_PUBLIC_MAX_BODY_BYTES", "64")
    r = client(result).post("/api/simulations", content=b"{" + b" " * 200 + b"}", headers={"Content-Type": "application/json"})
    assert r.status_code == 413 and r.json()["error"]["code"] == "REQUEST_TOO_LARGE"


def test_limits_are_not_applied_in_local_mode(monkeypatch, result):
    monkeypatch.delenv("RICETWIN_DEPLOYMENT_MODE", raising=False)
    monkeypatch.setenv("RICETWIN_PUBLIC_RATE", "1/600")
    c = TestClient(create_app(SimulationService(engine_factory=lambda: _CannedEngine(result))), client=("127.0.0.1", 1), base_url="http://127.0.0.1:8000")
    assert [c.post("/api/simulations", json=SYN).status_code for _ in range(3)] == [200, 200, 200]


# ------------------------------------------------------------------------------------------------ cost limits (unit)
def test_concurrency_limit_and_release():
    lim = PublicLimits(max_concurrent=2, rate_units=100)
    assert lim.admit("a", 1, None) is None and lim.admit("b", 1, None) is None
    busy = lim.admit("c", 1, None)
    assert busy.status == 503 and busy.code == "SERVER_BUSY"
    lim.release()
    assert lim.admit("c", 1, None) is None and lim.active == 2


def test_rate_window_slides():
    t = [0.0]
    lim = PublicLimits(max_concurrent=99, rate_units=10, rate_window_s=60, clock=lambda: t[0])
    assert lim.admit("a", 10, None) is None
    lim.release()
    refused = lim.admit("a", 1, None)
    assert refused.code == "RATE_LIMITED" and 1 <= refused.retry_after_s <= 61
    t[0] = 60.0
    assert lim.admit("a", 1, None) is None


def test_daily_budget_resets_on_a_new_utc_day():
    day = [date(2026, 11, 29).isoformat()]
    lim = PublicLimits(max_concurrent=99, rate_units=1000, daily_budget=12, today=lambda: day[0])
    assert lim.admit("a", 10, None) is None
    lim.release()
    assert lim.admit("b", 3, None).code == "DAILY_BUDGET_EXHAUSTED"
    day[0] = date(2026, 11, 30).isoformat()
    assert lim.admit("b", 3, None) is None and lim.day_units == 3


def test_costs_follow_the_engine_work():
    assert cost_of("/api/simulations") == 1 and cost_of("/api/comparisons") == 3 and cost_of("/api/comparisons/export/csv") == 1
    assert cost_of("/api/decisions/optimize") == 10 and cost_of("/api/decisions/evaluate") == 2 and cost_of("/api/decisions/export/md") == 1


def test_client_key_uses_forwarded_for_only_behind_a_trusted_proxy():
    hdr = {"x-forwarded-for": "198.51.100.5, 10.0.0.1"}
    assert PublicLimits(trust_proxy=False).client_key("10.0.0.1", hdr) == "10.0.0.1"
    assert PublicLimits(trust_proxy=True).client_key("10.0.0.1", hdr) == "198.51.100.5"
    assert PublicLimits(trust_proxy=True).client_key("10.0.0.1", {}) == "10.0.0.1"
    # Day 21: behind Cloudflare (Render), the edge's own header wins over a forgeable X-Forwarded-For
    both = {"cf-connecting-ip": "203.0.113.50", "x-forwarded-for": "198.51.100.5"}
    assert PublicLimits(trust_proxy=True).client_key("10.0.0.1", both) == "203.0.113.50"
    assert PublicLimits(trust_proxy=False).client_key("10.0.0.1", both) == "10.0.0.1"


@pytest.mark.parametrize("env", [{"RICETWIN_PUBLIC_RATE": "abc"}, {"RICETWIN_PUBLIC_RATE": "0/60"}, {"RICETWIN_PUBLIC_MAX_CONCURRENT": "0"}])
def test_invalid_limit_settings_stop_the_server(env):
    with pytest.raises(ValueError):
        PublicLimits.from_env(env)


# ------------------------------------------------------------------------------------------------ the web app on the same origin
def test_the_built_web_app_is_served_with_the_right_cache_headers(public, result, tmp_path):
    (tmp_path / "assets").mkdir()
    (tmp_path / "index.html").write_text("<!doctype html><title>RiceTwin</title>", encoding="utf-8")
    (tmp_path / "assets" / "app-abc123.js").write_text("console.log(1)", encoding="utf-8")
    public.setenv("RICETWIN_STATIC_DIR", str(tmp_path))
    c = client(result)
    page = c.get("/")
    assert page.status_code == 200 and "RiceTwin" in page.text and page.headers["cache-control"] == "no-cache"
    asset = c.get("/assets/app-abc123.js")
    assert asset.status_code == 200 and asset.headers["cache-control"] == IMMUTABLE
    health = c.get("/api/health")
    assert health.status_code == 200 and health.json()["status"] == "ok" and health.headers["cache-control"] == "no-store"
    assert c.get("/api/does-not-exist").status_code == 404


def test_a_missing_build_stops_the_server(public, result, tmp_path):
    public.setenv("RICETWIN_STATIC_DIR", str(tmp_path))
    with pytest.raises(RuntimeError, match="index.html"):
        client(result)
