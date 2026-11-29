"""Day 21: cost limits for the PUBLIC deployment mode (RICETWIN_DEPLOYMENT_MODE=public, see ricetwin.api.access).

In public mode anyone can start crop-model runs, and every run costs CPU seconds (an optimisation costs dozens of runs). These limits bound that cost.
They apply to POST requests under /api/ only (GET requests are cheap and cached):

  * request size: a body larger than RICETWIN_PUBLIC_MAX_BODY_BYTES (default 65536) is refused (413) before it is read;
  * concurrency: at most RICETWIN_PUBLIC_MAX_CONCURRENT requests (default 2) are being handled at once; more are refused at once with 503 SERVER_BUSY
    (the engine itself runs one simulation at a time, so a long queue would only make every visitor wait);
  * per-client rate: each client may spend RICETWIN_PUBLIC_RATE units per window (default "40/600": 40 units per 600 s), 429 RATE_LIMITED after;
  * daily budget: the whole server spends at most RICETWIN_PUBLIC_DAILY_BUDGET units per UTC day (default 2000), 429 DAILY_BUDGET_EXHAUSTED after.

Units: a simulation counts 1, a scenario comparison 3 (three engine runs), a strategy evaluation 2, an optimisation 10. Exports count 1.
The client is identified by the TCP peer, or, with RICETWIN_TRUST_PROXY=1 (set it only behind a trusted proxy), by the address the proxy reports:
CF-Connecting-IP first (Render's public hostnames sit behind Cloudflare, which sets this header itself and replaces a value sent by the client), then the
first X-Forwarded-For address. Day 21 live test: Render passes a client-supplied X-Forwarded-For through, so that header alone can be forged; the
concurrency limit and the daily budget bound the server's total cost in any case.
"""
from __future__ import annotations

import os
import threading
import time
from collections import deque
from dataclasses import dataclass, field
from datetime import datetime, timezone

ENV_MAX_CONCURRENT = "RICETWIN_PUBLIC_MAX_CONCURRENT"
ENV_RATE = "RICETWIN_PUBLIC_RATE"
ENV_DAILY_BUDGET = "RICETWIN_PUBLIC_DAILY_BUDGET"
ENV_MAX_BODY = "RICETWIN_PUBLIC_MAX_BODY_BYTES"
ENV_TRUST_PROXY = "RICETWIN_TRUST_PROXY"

COSTS = (("/api/decisions/optimize", 10), ("/api/decisions/evaluate", 2), ("/api/comparisons/export", 1), ("/api/decisions/export", 1),
         ("/api/comparisons", 3), ("/api/simulations", 1))


def cost_of(path: str) -> int:
    for prefix, units in COSTS:
        if path == prefix or path.startswith(prefix + "/"):
            return units
    return 1


@dataclass(frozen=True)
class Refusal:
    status: int
    code: str
    message: str
    retry_after_s: int | None = None


@dataclass
class PublicLimits:
    max_concurrent: int = 2
    rate_units: int = 40
    rate_window_s: float = 600.0
    daily_budget: int = 2000
    max_body_bytes: int = 65536
    trust_proxy: bool = False
    clock: object = time.monotonic
    today: object = field(default=lambda: datetime.now(timezone.utc).date().isoformat())
    _lock: threading.Lock = field(default_factory=threading.Lock, init=False, repr=False)
    _active: int = field(default=0, init=False)
    _spent: dict = field(default_factory=dict, init=False, repr=False)  # client -> deque[(t, units)]
    _day: str = field(default="", init=False)
    _day_units: int = field(default=0, init=False)

    @classmethod
    def from_env(cls, environ=None) -> "PublicLimits":
        env = os.environ if environ is None else environ

        def positive(name: str, default: int) -> int:
            raw = env.get(name)
            if raw is None or raw.strip() == "":
                return default
            value = int(raw)
            if value < 1:
                raise ValueError(f"{name} must be a positive integer (got {raw!r})")
            return value

        rate = (env.get(ENV_RATE) or "40/600").split("/")
        if len(rate) != 2 or int(rate[0]) < 1 or float(rate[1]) <= 0:
            raise ValueError(f"{ENV_RATE} must look like UNITS/SECONDS, for example 40/600")
        return cls(max_concurrent=positive(ENV_MAX_CONCURRENT, 2), rate_units=int(rate[0]), rate_window_s=float(rate[1]),
                   daily_budget=positive(ENV_DAILY_BUDGET, 2000), max_body_bytes=positive(ENV_MAX_BODY, 65536),
                   trust_proxy=env.get(ENV_TRUST_PROXY) == "1")

    def client_key(self, peer_host: str | None, headers) -> str:
        if self.trust_proxy:
            edge = (headers.get("cf-connecting-ip") or "").strip()
            if edge:
                return edge
            first = (headers.get("x-forwarded-for") or "").split(",")[0].strip()
            if first:
                return first
        return peer_host or "unknown"

    def admit(self, client: str, units: int, content_length: str | None) -> Refusal | None:
        """Reserves a slot for one request, or says why not. On success the caller MUST call release() when the request is done."""
        if content_length is not None:
            try:
                too_big = int(content_length) > self.max_body_bytes
            except ValueError:
                return Refusal(400, "INVALID_REQUEST", "the Content-Length header is not a number")
            if too_big:
                return Refusal(413, "REQUEST_TOO_LARGE", f"the request body is larger than {self.max_body_bytes} bytes")
        now = self.clock()
        with self._lock:
            day = self.today()
            if day != self._day:
                self._day, self._day_units = day, 0
            if self._day_units + units > self.daily_budget:
                return Refusal(429, "DAILY_BUDGET_EXHAUSTED", "this public demo has used its simulation budget for today (UTC); please try again tomorrow, or run the app locally", 3600)
            spent = self._spent.setdefault(client, deque())
            while spent and now - spent[0][0] >= self.rate_window_s:
                spent.popleft()
            used = sum(u for _, u in spent)
            if used + units > self.rate_units:
                wait = int(self.rate_window_s - (now - spent[0][0])) + 1 if spent else int(self.rate_window_s)
                return Refusal(429, "RATE_LIMITED", f"too many simulations from your connection; please wait about {wait} s", wait)
            if self._active >= self.max_concurrent:
                return Refusal(503, "SERVER_BUSY", "the public demo is busy with other visitors' simulations; please try again in a moment", 10)
            self._active += 1
            spent.append((now, units))
            self._day_units += units
            if len(self._spent) > 10_000:  # forget idle clients so memory stays bounded
                for key in [k for k, d in self._spent.items() if not d or now - d[-1][0] >= self.rate_window_s][:5000]:
                    self._spent.pop(key, None)
            return None

    def release(self) -> None:
        with self._lock:
            self._active = max(0, self._active - 1)

    @property
    def active(self) -> int:
        return self._active

    @property
    def day_units(self) -> int:
        return self._day_units
