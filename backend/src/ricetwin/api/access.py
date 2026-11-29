"""Day 18: who may start a crop-model (engine) run.

The engine is AquaCrop-OSPy, whose licence question is unresolved, and engine runs cost CPU time. Until the licence and security questions are settled the
project must NOT offer engine runs to other people. Day 17 found that the earlier rule ("the TCP peer is 127.0.0.1") is not access control: a reverse proxy
on the same machine connects from 127.0.0.1 on behalf of every visitor. This module replaces that rule with a policy that fails closed.

Configuration (environment variables, read on every request so a misconfiguration can never be cached as "allowed"):

  RICETWIN_DEPLOYMENT_MODE   local (default) | server | public
      server: engine runs are switched OFF whatever else is set, and the interactive API docs are not served.
      public (Day 21, the owner's decision to publish the live model): engine runs are open to anyone who reaches the server, WITHOUT a token, and protected
      by cost limits instead (ricetwin.api.limits: concurrent requests, per-client rate, daily budget, request size). Requires
      RICETWIN_ALLOWED_HOSTS (the host names the site is served under; any other Host is refused) and refuses cross-site requests: an Origin or Referer, if
      present, must name an allowed host. RICETWIN_ACCESS_TOKEN and RICETWIN_ALLOW_REMOTE_SCIENTIFIC must not be set in this mode (a token cannot be kept
      secret in a public web page). API docs are not served.
  RICETWIN_ACCESS_TOKEN      optional shared secret, at least 32 characters. When set, every engine request must carry it in the X-RiceTwin-Token header
      (compared in constant time). scripts/start-demo.ps1 and the Playwright configuration create a fresh random token per run and give it to the API and
      to the Vite proxy, which adds the header; the browser never sees it.
  RICETWIN_ALLOW_REMOTE_SCIENTIFIC=1
      allow engine requests that do not come from this computer, but ONLY together with RICETWIN_ACCESS_TOKEN (the token is then the authentication).
      Without a token this setting makes every engine request fail (ACCESS_MISCONFIGURED) instead of opening the engine to the network.
  RICETWIN_DISABLE_LOCAL_SCIENTIFIC=1  (unchanged, handled by SimulationService) switches the engine source off.

A request is "local" only if ALL of these hold:
  1. the TCP peer is a loopback address;
  2. it carries no proxy-forwarding header (Forwarded, X-Forwarded-*, X-Real-IP, Via, ...): a forwarded request came from somewhere else;
  3. its Host header names this computer (127.0.0.1, localhost, ::1), which also defeats DNS-rebinding pages;
  4. an Origin or Referer header, if present, is a page on this computer, and the browser did not mark it Sec-Fetch-Site: cross-site
     (another website cannot make the visitor's browser start engine runs);
  5. if a token is configured, the token matches.
Checks 2-4 are defence in depth, not authentication: a proxy can be configured to rewrite Host and drop headers. That is why `server` mode exists and why a
token is required for anything beyond this computer.
"""
from __future__ import annotations

import hmac
import ipaddress
import os
from dataclasses import dataclass
from urllib.parse import urlsplit

ENV_DEPLOYMENT_MODE = "RICETWIN_DEPLOYMENT_MODE"
ENV_ACCESS_TOKEN = "RICETWIN_ACCESS_TOKEN"
ENV_ALLOW_REMOTE = "RICETWIN_ALLOW_REMOTE_SCIENTIFIC"
ENV_ALLOWED_HOSTS = "RICETWIN_ALLOWED_HOSTS"
TOKEN_HEADER = "x-ricetwin-token"
MIN_TOKEN_LENGTH = 32
DEPLOYMENT_MODES = ("local", "server", "public")

LOOPBACK_NAMES = {"localhost", "127.0.0.1", "::1"}
PROXY_HEADERS = (
    "forwarded", "x-forwarded-for", "x-forwarded-host", "x-forwarded-proto", "x-forwarded-port", "x-forwarded-server", "x-real-ip", "via",
    "x-original-forwarded-for", "x-client-ip", "true-client-ip", "cf-connecting-ip", "fastly-client-ip", "x-cluster-client-ip",
)


class AccessConfigError(ValueError):
    """The access configuration is unsafe or invalid; the server refuses it."""


@dataclass(frozen=True)
class AccessPolicy:
    mode: str
    token: str | None
    allow_remote: bool
    allowed_hosts: frozenset[str] = frozenset()

    @classmethod
    def from_env(cls, environ=None) -> "AccessPolicy":
        env = os.environ if environ is None else environ
        mode = (env.get(ENV_DEPLOYMENT_MODE) or "local").strip().lower()
        if mode not in DEPLOYMENT_MODES:
            raise AccessConfigError(f"{ENV_DEPLOYMENT_MODE} must be one of {', '.join(DEPLOYMENT_MODES)} (got {mode!r})")
        token = env.get(ENV_ACCESS_TOKEN) or None
        if token is not None and len(token) < MIN_TOKEN_LENGTH:
            raise AccessConfigError(f"{ENV_ACCESS_TOKEN} must be at least {MIN_TOKEN_LENGTH} characters long")
        allow_remote = env.get(ENV_ALLOW_REMOTE) == "1"
        if mode == "public":
            if token is not None or allow_remote:
                raise AccessConfigError(f"{ENV_DEPLOYMENT_MODE}=public does not use {ENV_ACCESS_TOKEN} or {ENV_ALLOW_REMOTE}: unset them (a token cannot be kept secret in a public page)")
            hosts = frozenset(h.strip().lower() for h in (env.get(ENV_ALLOWED_HOSTS) or "").split(",") if h.strip())
            if not hosts:
                raise AccessConfigError(f"{ENV_DEPLOYMENT_MODE}=public requires {ENV_ALLOWED_HOSTS} (comma-separated host names the site is served under)")
            if any("/" in h or ":" in h or "*" in h for h in hosts):
                raise AccessConfigError(f"{ENV_ALLOWED_HOSTS} takes plain host names such as ricetwin.example.org (no scheme, port, path or wildcard)")
            return cls(mode=mode, token=None, allow_remote=False, allowed_hosts=hosts)
        if allow_remote and token is None:
            raise AccessConfigError(f"{ENV_ALLOW_REMOTE}=1 requires {ENV_ACCESS_TOKEN}: engine runs are never opened to the network without a secret")
        return cls(mode=mode, token=token, allow_remote=allow_remote)

    @property
    def engine_runs_enabled(self) -> bool:
        return self.mode in ("local", "public")

    @property
    def is_public(self) -> bool:
        return self.mode == "public"


@dataclass(frozen=True)
class Decision:
    allowed: bool
    code: str = "OK"
    reason: str = ""


def is_loopback_host(host: str | None) -> bool:
    if not host:
        return False
    if host.lower() in LOOPBACK_NAMES:
        return True
    try:
        return ipaddress.ip_address(host).is_loopback
    except ValueError:
        return False


def _hostname_of_host_header(value: str) -> str | None:
    value = value.strip()
    if not value:
        return None
    try:
        return urlsplit(f"//{value}").hostname
    except ValueError:
        return None


def _page_is_local(url: str) -> bool:
    if url == "null":  # sandboxed or file pages: not a page of this application
        return False
    try:
        parts = urlsplit(url)
    except ValueError:
        return False
    return parts.scheme in ("http", "https") and is_loopback_host(parts.hostname)


def decide(policy: AccessPolicy, peer_host: str | None, headers) -> Decision:
    """Whether a request may start an engine run. `headers` is a case-insensitive mapping (Starlette Headers)."""
    if not policy.engine_runs_enabled:
        return Decision(False, "ENGINE_DISABLED_IN_SERVER_MODE",
                        f"{ENV_DEPLOYMENT_MODE}=server: crop-model runs are switched off on this server (licence and security review not complete)")

    if policy.is_public:
        return _decide_public(policy, headers)

    token_ok = policy.token is not None and hmac.compare_digest((headers.get(TOKEN_HEADER) or "").encode(), policy.token.encode())
    if policy.allow_remote:  # explicitly opened to other machines: the token alone authenticates
        return Decision(True) if token_ok else Decision(False, "TOKEN_REQUIRED", "a valid access token is required for engine runs")

    if not is_loopback_host(peer_host):
        return Decision(False, "NOT_LOOPBACK", "the request does not come from this computer")
    forwarded = [h for h in PROXY_HEADERS if h in headers]
    if forwarded:
        return Decision(False, "PROXIED_REQUEST", f"the request was forwarded by a proxy ({forwarded[0]}), so it is not a local request")
    if not is_loopback_host(_hostname_of_host_header(headers.get("host") or "")):
        return Decision(False, "NON_LOCAL_HOST", "the Host header does not name this computer")
    for name in ("origin", "referer"):
        value = headers.get(name)
        if value is not None and not _page_is_local(value):
            return Decision(False, "CROSS_ORIGIN", f"the request was sent by a page that is not on this computer ({name})")
    if (headers.get("sec-fetch-site") or "").lower() == "cross-site":
        return Decision(False, "CROSS_ORIGIN", "the browser marked the request as cross-site")
    if policy.token is not None and not token_ok:
        return Decision(False, "TOKEN_REQUIRED", "this server requires its access token for engine runs (start the app with scripts\\start-demo.ps1)")
    return Decision(True)


def _decide_public(policy: AccessPolicy, headers) -> Decision:
    """Public mode: anyone may start engine runs on an allowed host, from this site (cost limits apply separately, ricetwin.api.limits)."""
    host = _hostname_of_host_header(headers.get("host") or "")
    if host is None or host.lower() not in policy.allowed_hosts:
        return Decision(False, "HOST_NOT_ALLOWED", "the Host header is not one of the host names this site is served under")
    for name in ("origin", "referer"):
        value = headers.get(name)
        if value is None:
            continue
        try:
            parts = urlsplit(value)
        except ValueError:
            return Decision(False, "CROSS_ORIGIN", f"the {name} header is not a valid URL")
        if parts.scheme not in ("http", "https") or (parts.hostname or "").lower() not in policy.allowed_hosts:
            return Decision(False, "CROSS_ORIGIN", f"the request was sent by a page of another website ({name})")
    if (headers.get("sec-fetch-site") or "").lower() == "cross-site":
        return Decision(False, "CROSS_ORIGIN", "the browser marked the request as cross-site")
    return Decision(True)
