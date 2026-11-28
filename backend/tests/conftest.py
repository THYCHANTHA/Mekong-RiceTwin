"""Shared test configuration.

* Ordinary tests are OFFLINE: any attempt to open a network connection raises immediately.
  Only tests marked `live` (deselected by default, see pyproject.toml) may talk to NASA POWER.
* `power_factory` builds synthetic POWER-shaped responses for client / QA tests (clearly synthetic: never
  used as weather data for science, only to exercise code paths).
"""
import socket

import pytest


LOOPBACK = {"127.0.0.1", "::1", "localhost", "0.0.0.0"}  # in-process event-loop plumbing; not external network


@pytest.fixture(autouse=True)
def _clean_access_environment(monkeypatch):
    """Day 18: the access policy reads environment variables; a developer's shell (or a running demo) must not change test results."""
    for name in ("RICETWIN_DEPLOYMENT_MODE", "RICETWIN_ACCESS_TOKEN", "RICETWIN_ALLOW_REMOTE_SCIENTIFIC", "RICETWIN_DISABLE_LOCAL_SCIENTIFIC"):
        monkeypatch.delenv(name, raising=False)


@pytest.fixture(autouse=True)
def _block_network(request, monkeypatch):
    """Refuse every connection to a non-loopback address (asyncio/anyio use loopback socketpairs internally)."""
    if request.node.get_closest_marker("live"):
        return
    real_connect, real_connect_ex = socket.socket.connect, socket.socket.connect_ex

    def is_external(address) -> bool:
        if isinstance(address, tuple) and address:
            return str(address[0]) not in LOOPBACK
        return False  # AF_UNIX paths etc.

    def guarded_connect(self, address):
        if is_external(address):
            raise RuntimeError(f"NETWORK ACCESS BLOCKED: ordinary tests must run offline (tried {address!r}); mark real-API tests `live`")
        return real_connect(self, address)

    def guarded_connect_ex(self, address):
        if is_external(address):
            raise RuntimeError(f"NETWORK ACCESS BLOCKED: ordinary tests must run offline (tried {address!r}); mark real-API tests `live`")
        return real_connect_ex(self, address)

    monkeypatch.setattr(socket.socket, "connect", guarded_connect)
    monkeypatch.setattr(socket.socket, "connect_ex", guarded_connect_ex)


# ----------------------------------------------------------------------------------------------------------------------
# Crop-engine fixtures (Day 4). Session-scoped: the frozen weather is loaded and verified once; adapter runs are cached.
# ----------------------------------------------------------------------------------------------------------------------
from pathlib import Path  # noqa: E402

FROZEN_DIR = Path(__file__).resolve().parents[2] / "data" / "weather" / "prey_veng_angkor_tret_2019_2023"


@pytest.fixture(scope="session")
def frozen_dir() -> Path:
    return FROZEN_DIR


@pytest.fixture(scope="session")
def weather_full():
    from ricetwin.crop_engine.weather import load_weather_series

    return load_weather_series(FROZEN_DIR)


@pytest.fixture(scope="session")
def adapter():
    from ricetwin.crop_engine.adapter import OspyAdapter

    return OspyAdapter()


@pytest.fixture(scope="session")
def baseline(weather_full):
    from ricetwin.crop_engine.scenarios import baseline_request

    return baseline_request(weather_full, "PaddyRice")


@pytest.fixture(scope="session")
def scenario_results(adapter, weather_full):
    """{crop: {scenario: SimulationResult}} for both rice variants (computed once per test session)."""
    from ricetwin.crop_engine.scenarios import baseline_request, make_scenario

    out = {}
    for crop in ("PaddyRice", "PaddyRiceGDD"):
        req, w = baseline_request(weather_full, crop)
        out[crop] = {k: adapter.run(*make_scenario(k, req, w)) for k in ("normal", "drought", "excess_water")}
    return out
