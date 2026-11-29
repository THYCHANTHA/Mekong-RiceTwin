# Deployment readiness (Day 17, updated Day 18, 2026-11-28; Day 21 addendum)

> **Day 21:** the owner decided to publish the live model. A `public` mode with cost limits, a `Dockerfile` and a Render blueprint now exist; the recipe
> and what protects the server are in [DEPLOY_PUBLIC.md](DEPLOY_PUBLIC.md). The sections below are the Day 17-18 review and remain the background; its
> 'no public mode' statements are superseded by that page. The AquaCrop-OSPy licence question is still open (both candidate licences allow running it
> as a service).

**Nothing has been deployed or published.** This page reviews what a future deployment would need, so that the decision can be made with the facts at
hand. Public deployment is **blocked**: the software licences are unresolved, and the API has no access control (section 6).

Verified on this machine: the production build (`npm run build`) served by `vite preview`, with the API on 127.0.0.1, started from a fresh clone by
`scripts\start-demo.ps1 -Install -Production` (see `docs/evidence/day17/FRESH_CLONE.md`). Not verified: any server, container, reverse proxy, HTTPS,
Linux/macOS host or second machine.

## 1. Shape of a deployment

| Part | What it is | How it runs today |
|---|---|---|
| Web app | static files in `frontend/dist/` (`npm run build`): `index.html` plus hashed files in `assets/` | `vite dev` or `vite preview` on 127.0.0.1 |
| API | FastAPI app `ricetwin.api.app:app` (Python 3.12, `backend/requirements.lock`) | `uvicorn ... --app-dir src --host 127.0.0.1` |
| Data | the frozen NASA POWER weather `data/weather/prey_veng_angkor_tret_2019_2023/` (committed, hash-checked) | read from the repository at start-up |
| Database | **none**; finished simulations are kept in an in-memory cache and lost on restart | - |

The web app calls the API with **relative paths** (`/api/...`, `frontend/src/api/*.ts`). It therefore expects the API on the **same origin**: in development
and preview, Vite forwards `/api` to `127.0.0.1:$RICETWIN_API_PORT` (`frontend/vite.config.ts`); in a deployment, a reverse proxy would serve `dist/` and forward
`/api` to uvicorn. An API on a different origin is deliberately **not supported**: there is no API-URL setting and no CORS configuration, so browsers block
cross-origin calls. Keep it that way unless there is a reason to change it.

## 2. Configuration (environment variables)

No variable is required; every default is safe for local use. Nothing reads a `.env` file automatically: set variables in the shell or the service manager.
`.env.example` lists them.

| Variable | Read by | Default | Effect |
|---|---|---|---|
| `RICETWIN_DISABLE_LOCAL_SCIENTIFIC` | API (`simulation_service.py`) | unset | `1` turns the crop-model source off; only the synthetic demonstration is served |
| `RICETWIN_DEPLOYMENT_MODE` | API (`access.py`) | `local` | `server` switches engine runs **off** whatever else is set and hides the API docs; the only setting for a machine others can reach. Any other value stops the API from starting |
| `RICETWIN_ACCESS_TOKEN` | API, Vite dev/preview proxy | unset | shared secret (32+ characters): engine requests must carry it in `X-RiceTwin-Token`. `start-demo.ps1` and Playwright create a fresh random one per run; the Vite proxy adds the header; the browser never sees it. A shorter value stops the API from starting |
| `RICETWIN_ALLOW_REMOTE_SCIENTIFIC` | API (`access.py`) | unset | `1` accepts engine requests from other machines **only with the token** (Day 18; before, it opened the engine to anyone). Without a token the API refuses to start, and a running API refuses engine runs (`ACCESS_MISCONFIGURED`). Not for a public server |
| `RICETWIN_API_PORT` | Vite dev/preview proxy, Playwright, `start-demo.ps1` | `8000` | port the web app forwards `/api` to |
| `RICETWIN_PERF_EVIDENCE_DIR`, `RICETWIN_SCREENSHOT_DIR`, `RICETWIN_EVIDENCE_DIR` | browser tests only | unset | where tests write evidence files |

There are **no secrets**: no API keys, passwords or tokens are needed at run time (NASA POWER is only contacted by the separate, manual weather download script,
and it needs no key). `.env`, `.env.*` (except `.env.example`), `*.pem`, `*.key` and `credentials*.json` are git-ignored.

## 3. Production build and static files

* `npm run build` type-checks and writes `frontend/dist/`. Files in `dist/assets/` carry a content hash in their names, so they can be cached for a long time;
  `index.html` must not be cached (it names the current hashed files).
* Each view and the 3D scene are separate chunks loaded on demand (Day 16): the overview downloads 365 kB of JavaScript, a 3D page about 1.3 MB.
* **Root path only:** Vite's `base` is `/` and the navigation links are absolute (`/?view=lab`). Serve the app at the root of a host name. Serving it under a
  sub-path (for example `example.org/ricetwin/`) would need `base` set and relative links: open item, not done.
* Vite still warns that the three.js chunk is larger than 500 kB. That is expected; it is loaded only on 3D pages.

## 4. API start-up

```powershell
cd backend
.\.venv\Scripts\python.exe -m uvicorn ricetwin.api.app:app --app-dir src --host 127.0.0.1 --port 8000
```

* Keep `--host 127.0.0.1` and put a reverse proxy in front. One uvicorn worker is enough and is what was tested: the service runs one engine simulation
  at a time (a single-thread executor) and caches results in memory. Several workers would each have their own cache and engine queue.
* Long requests: a Decision Lab optimisation runs dozens of engine simulations (seconds to about a minute). A proxy timeout must allow for that; the web app
  waits up to its own `DECISION_TIMEOUT_MS`.
* `/api/health` answers `{"status": "ok"}` and suits a liveness check. FastAPI's interactive docs (`/docs`, `/openapi.json`) are on in `local` mode and
  off in `server` mode (Day 18).

## 5. Data and model files

| Needed at run time | Where it comes from |
|---|---|
| Frozen weather 2019-2023 (`data/weather/prey_veng_angkor_tret_2019_2023/`) | in the repository; its hashes are checked by the backend tests |
| AquaCrop-OSPy 3.1.0 and its dependencies | `pip install -r backend/requirements.lock` (exact versions, **not hash-pinned**) |
| Recorded API test data (`frontend/src/test-data/`) | tests only |
| NIS Cambodian source originals | **not needed** by the app (only by the calibration source-register check); never redistributed |

## 6. Security review (blocks a public deployment)

| Topic | Finding | Needed before a public deployment |
|---|---|---|
| Authentication | none for users; engine runs can require a shared token (`RICETWIN_ACCESS_TOKEN`), which the demo uses per run | real user authentication before any multi-user deployment |
| **Loopback guard behind a proxy** (found Day 17, **fixed Day 18**) | the guard used to trust the TCP peer address alone, so a reverse proxy on the same machine made every visitor "local". Now (`backend/src/ricetwin/api/access.py`) a request is local only if the peer is loopback **and** it carries no forwarding header (`Forwarded`, `X-Forwarded-*`, `X-Real-IP`, `Via`, ...) **and** its Host names this computer **and** its Origin/Referer (if any) is a page on this computer and not `Sec-Fetch-Site: cross-site` **and** it carries the token when one is configured. Tested with real proxied requests (`tests/integration/test_access_policy.py`) and mutation checks | the checks are defence in depth, **not authentication**: a proxy can rewrite Host and drop headers. For any reachable machine set `RICETWIN_DEPLOYMENT_MODE=server` (engine off). There is deliberately no mode that serves engine runs to the public |
| Cost of requests | each engine run costs CPU seconds; an optimisation costs dozens of runs; there is no rate limit | rate limiting or authentication |
| CORS | not configured, deliberately: no `Access-Control-Allow-Origin` is ever sent (tested), so browsers allow same-origin calls only; cross-site requests to engine endpoints are also refused by the Origin check | keep same-origin |
| Host header | engine endpoints refuse a Host that is not this computer (defeats DNS rebinding); other endpoints accept any Host | set allowed hosts at the proxy |
| Response headers and errors | Day 18: every response carries `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, `Cache-Control: no-store`; unexpected exceptions return `{"error": {"code": "INTERNAL_ERROR"}}` without internals (tested) | add HSTS and a Content-Security-Policy at the proxy |
| Dependency and secret checks | Day 18 CI: `npm audit --audit-level=high`, installed Python packages must equal the exact lock, `pip check`, a secret scan of tracked files (`scripts/check_secrets.py`) | `pip-audit` (new dependency, not approved); hash-pinned Python lock |
| HTTPS | not handled by the app | terminate TLS at the proxy |
| Secrets | none used; credential scan clean (`RELEASE_READINESS.md` section 3) | keep secrets out of the repository |
| Personal paths in evidence | committed gate logs contain the local Windows user path | owner decision before the repository is made public |

## 7. Licences and attribution (blocks publication)

Unchanged from `docs/status/RELEASE_READINESS.md` section 5 and `docs/licenses/third-party-notes.md`:
* project licence: **MIT** since Day 20 (`LICENSE`; the project's own code only);
* **AquaCrop-OSPy 3.1.0**: package metadata says MIT, the bundled licence file is Apache-2.0; unresolved. The project currently runs it only locally, and a
  public service would run it for others;
* NASA POWER, Copernicus DEM and ODC boundary attributions are recorded (the Copernicus acknowledgement wording is still unverified); NIS figures are
  attributed and the originals are not redistributed; FAO AquaCrop 7.3 is not used.

## 8. Example reverse-proxy configuration (NOT TESTED)

For orientation only. It has not been run, and it does **not** address section 6. Do not use it for a public site before the blockers are resolved.

```nginx
server {
    listen 443 ssl;                      # certificates not shown
    server_name ricetwin.example.org;    # placeholder
    root /srv/ricetwin/frontend/dist;

    location /assets/ { add_header Cache-Control "public, max-age=31536000, immutable"; }
    location = /index.html { add_header Cache-Control "no-cache"; }
    location / { try_files $uri /index.html; }

    location /api/ {
        proxy_pass http://127.0.0.1:8000;  # uvicorn --host 127.0.0.1 --port 8000, one worker
        proxy_read_timeout 180s;           # Decision Lab optimisations
        client_max_body_size 64k;
    }
}
```

## 9. What remains before any deployment (in order)

1. Licences: a project licence, and an answer about AquaCrop-OSPy's (section 7).
2. Real user authentication; until then `RICETWIN_DEPLOYMENT_MODE=server` keeps engine runs off on any reachable machine (section 6, Day 18).
3. G9 and the other release blockers in `docs/status/RELEASE_READINESS.md`.
4. A tested deployment recipe (container or service definitions), on a machine other than this one.
