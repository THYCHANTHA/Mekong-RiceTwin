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
