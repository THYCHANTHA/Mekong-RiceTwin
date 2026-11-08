from fastapi.testclient import TestClient

from ricetwin.api.app import app

client = TestClient(app)


def test_health_returns_exact_contract():
    r = client.get("/api/health")
    assert r.status_code == 200
    assert r.json() == {"status": "ok", "service": "mekong-rice-twin-api"}
    assert r.headers["content-type"].startswith("application/json")


def test_health_rejects_post():
    assert client.post("/api/health").status_code == 405


def test_unknown_route_is_404():
    assert client.get("/api/does-not-exist").status_code == 404
