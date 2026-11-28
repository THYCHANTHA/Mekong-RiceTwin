# Day 18 security review

Scope: who can start crop-model (engine) runs, configuration, CORS, response headers, error handling, dependency and secret checks, production build.
**Public deployment remains disabled**: the licence questions are open, and there is no user authentication.

## 1. The weakness found on Day 17, and the fix

**Weakness.** `require_local_client` allowed engine runs when the TCP peer address was loopback. A reverse proxy on the same machine connects from
127.0.0.1 on behalf of every visitor, so behind such a proxy every visitor could start engine runs (AquaCrop-OSPy, licence unresolved; CPU-expensive).
`RICETWIN_ALLOW_REMOTE_SCIENTIFIC=1` opened engine runs to every network client with no secret at all.

**Fix** (`backend/src/ricetwin/api/access.py`, used by every engine endpoint: simulations, comparisons and their exports, decision optimise / evaluate /
exports). Policy read on every request; anything unsafe fails closed.

| Rule | What it stops | Refusal reason |
|---|---|---|
| `RICETWIN_DEPLOYMENT_MODE=server` switches engine runs off, whatever else is set; API docs off | any engine use on a machine others can reach | `ENGINE_DISABLED_IN_SERVER_MODE` |
| peer must be loopback | other machines | `NOT_LOOPBACK` |
| no forwarding header (`Forwarded`, `X-Forwarded-For/Host/Proto/Port/Server`, `X-Real-IP`, `Via`, `X-Client-IP`, `True-Client-IP`, `CF-Connecting-IP`, ...) | **the Day 17 case**: a proxy on this machine | `PROXIED_REQUEST` |
| Host must name this computer (`127.0.0.1`, `localhost`, `::1`) | a proxy that passes the public host name; DNS rebinding | `NON_LOCAL_HOST` |
| Origin / Referer, if present, must be a page on this computer; `Sec-Fetch-Site: cross-site` refused | another website making the visitor's browser start runs (CSRF) | `CROSS_ORIGIN` |
| if `RICETWIN_ACCESS_TOKEN` is set, `X-RiceTwin-Token` must match (constant-time comparison) | other local programs and users; a proxy that rewrites everything | `TOKEN_REQUIRED` |
| `RICETWIN_ALLOW_REMOTE_SCIENTIFIC=1` now **requires** the token; then the token alone authenticates | an open engine on the network | API refuses to start; a running API answers `ACCESS_MISCONFIGURED` (503) |
| invalid mode or a token shorter than 32 characters | typos and weak secrets | API refuses to start (`AccessConfigError`) |

Refusals are HTTP 403 with the existing error code `LOCAL_ONLY` (the web app's error handling is unchanged) and the specific reason in `details`.

**Token in daily use.** `scripts/start-demo.ps1` and the Playwright configuration create a fresh random token per run (24 random bytes, hex) and give it
only to the two processes; the Vite proxy (dev and preview) adds the header to `/api` requests. The browser and the bundle never contain it. A request
straight to the API from another program is refused. Starting the API by hand without the variable keeps the Day 7 behaviour plus the new checks.

**Limits, stated plainly.** Checks 2-4 are defence in depth, not authentication: a proxy can be configured to rewrite the Host header and drop forwarding
headers. That is why `server` mode exists, and why there is deliberately no setting that serves engine runs to the public. The token is a shared secret
for one machine and one run, not a user login.

## 2. Verification
| Check | Result |
|---|---|
| `tests/integration/test_access_policy.py` (new): proxied requests (7 header kinds), public Host, DNS rebinding, foreign Origin / Referer / `null` / cross-site fetch, the web app's real headers accepted (`127.0.0.1`, `localhost`, `::1`), synthetic and read-only endpoints open, token required and compared exactly, proxied + token still refused, comparisons and decisions use the policy, server mode (engine off, docs 404, sources say why), unsafe configurations refuse to start, no CORS grant, security headers, JSON 500 without internals | part of backend **766 passed** |
| Existing local-only tests (simulation, scenario lab, decision lab) | pass unchanged, except one that was **tightened**: the remote opt-in alone used to return 200; it now requires the token (503 without, 403 with a wrong one, 200 with the right one) |
| Mutation checks `--only access` | **8/8 caught** (guard ignored, forwarding headers ignored, Host not checked, foreign Origin accepted, token not required, remote opt-in without token, server mode still runs the engine, peer not checked); sources byte-identical afterwards (`mutation_checks_access.txt`) |
| Mutation checks `--only "api:"` and `--only "app:"` | see `TEST_RESULTS.md` |
| Real browser through the token-carrying proxy | the Playwright suites ran with a per-run token (axe, tour, presenter specs): engine runs worked through the proxy |
| End to end against the real demo (`start-demo.ps1`, uvicorn + Vite dev server) | engine run through the web app: **200**; straight to the API without the token: **403 `TOKEN_REQUIRED`**; through the app with `X-Forwarded-For`: **403**; with a foreign `Origin`: **403 `CROSS_ORIGIN`**; security headers present on `/api/health` |
| Observation from that run | the forwarded request was refused with reason `NOT_LOOPBACK`, not `PROXIED_REQUEST`: uvicorn's default proxy-header handling (`--proxy-headers`, trusted from 127.0.0.1) had already replaced the client address with the forwarded one. Both paths refuse; the forwarding header itself stays in the request, so the `PROXIED_REQUEST` rule still applies if a proxy forwards a spoofed `X-Forwarded-For: 127.0.0.1`. A deployment should not widen uvicorn's `--forwarded-allow-ips` |

## 3. Other items reviewed
| Item | State after Day 18 |
|---|---|
| CORS | none configured, deliberately; tested that no `Access-Control-Allow-Origin` is sent, even to a preflight |
| Response headers | `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, `Cache-Control: no-store` on every API response (tested) |
| Error handling | unexpected exceptions return `{"error": {"code": "INTERNAL_ERROR", ...}}` without the exception text; the server log keeps the traceback (tested, and covered by a mutation) |
| API docs | on in `local` mode, off in `server` mode |
| Environment configuration | `.env.example` lists every variable; none is required; nothing reads `.env` automatically |
| Secrets | none permanent; the per-run token lives only in two processes' environments; CI runs `scripts/check_secrets.py` over tracked files (0 findings) |
| Dependencies | exact pins; CI fails if installed Python packages differ from `requirements.lock`, on `pip check` problems, and on `npm audit` high/critical advisories (0 today). `pip-audit` not added (new dependency, not approved); the Python lock is not hash-pinned |
| Production build | `build.sourcemap: false` explicit; the token is not compiled into the bundle (read only by the Node.js proxy) |
| Vite proxy | `changeOrigin: false`, `xfwd: false` (no forwarding headers added), so the API sees a local, unforwarded request from the app |

## 4. Still open (blocks any public deployment)
1. Licences: project licence; AquaCrop-OSPy MIT vs Apache-2.0.
2. User authentication and rate limiting before any multi-user use.
3. HSTS, Content-Security-Policy and TLS at a reverse proxy (none exists; nothing is deployed).
4. A hash-pinned Python lock and a Python vulnerability audit (owner decision on `pip-audit`).
