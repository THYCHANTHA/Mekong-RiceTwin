# Publishing the live demo (Day 21)

**Live since 2026-11-29: https://mekong-ricetwin.onrender.com** (Render free plan, region Oregon, service `srv-dc5t22cipgvc73b1k040`; it was created in the
dashboard, not from `render.yaml`, so its region differs from the blueprint's Singapore). Live smoke test 10/10: `docs/evidence/day21_live/`.

The owner decided on Day 21 to publish the **live** application: visitors run the real crop model (AquaCrop-OSPy) on a server. This page is the recipe and
the record of what protects the server. The licence question about AquaCrop-OSPy is still open (its package metadata says MIT, its bundled licence file
says Apache-2.0); both licences allow running the software as a service, and the owner chose to publish before the maintainers answer.

## What gets deployed
One web service, built from `Dockerfile`: the built web app and the API in one process on one address (the web app calls `/api/...` on its own origin, so
no forwarding and no CORS are needed). `render.yaml` describes it for Render.

| Setting (set in `Dockerfile` / `render.yaml`) | Value | Meaning |
|---|---|---|
| `RICETWIN_DEPLOYMENT_MODE` | `public` | anyone may run simulations, under the limits below; API docs hidden |
| `RICETWIN_ALLOWED_HOSTS` | `mekong-ricetwin.onrender.com` | the address the site is served under; requests for any other host name are refused. **Must match the real address** |
| `RICETWIN_STATIC_DIR` | `/app/web` | the built web app |
| `RICETWIN_TRUST_PROXY` | `1` | identify visitors by the address Render's proxy reports |
| `RICETWIN_PUBLIC_MAX_CONCURRENT` | `2` | at most 2 requests handled at once; more get "busy, try again" (503) |
| `RICETWIN_PUBLIC_RATE` | `40/600` | each visitor: 40 units per 10 minutes (a simulation 1, a comparison 3, a strategy evaluation 2, an optimisation 10), then 429 |
| `RICETWIN_PUBLIC_DAILY_BUDGET` | `2000` | the whole site: 2000 units per UTC day, then 429 until midnight UTC |
| (fixed) | 64 KB | largest request body (413 above) |

Also in place from Day 18: pages of other websites cannot start simulations (Origin, Referer and Sec-Fetch-Site checks), security headers on every response,
no error details sent to visitors, no secrets used.

## Deploy on Render (about 10 minutes, done by the owner)
1. Sign in at **render.com** with your GitHub account (the Render app is already allowed on your GitHub account).
2. Click **New** > **Blueprint**, choose the repository **THYCHANTHA/Mekong-RiceTwin**, branch `wip/day10-g9-calibration-foundation`. Render reads
   `render.yaml` and shows one web service, **mekong-ricetwin**. Click **Apply** (or **Deploy Blueprint**).
3. Wait for the first build (5-10 minutes: it installs Node and Python packages and builds the web app). The log ends with
   `Uvicorn running on http://0.0.0.0:...`.
4. Open the service page and copy its address. If it is **not** `https://mekong-ricetwin.onrender.com`, open **Environment**, set
   `RICETWIN_ALLOWED_HOSTS` to the new host name (without `https://`), and save (Render redeploys).
5. Open the address. The first visit after a pause can take up to a minute on the free plan (the service sleeps after 15 minutes without visitors).
6. Send the address to Claude for the live smoke test (the same checks as `docs/evidence/day21_public/smoke_local.txt`).

**Plan:** `render.yaml` uses the **free** plan. It has little CPU: a simulation takes several seconds and a Decision Lab search can take a minute or more.
The **Starter** plan (paid, monthly) keeps the service awake and is several times faster; change `plan:` in the Render dashboard if you want it.

**Updates:** every push to the branch redeploys automatically (`autoDeploy: true`).

**Switching it off:** in Render, **Suspend** the service, or set `RICETWIN_DEPLOYMENT_MODE` to `server` (the site stays up, simulations switch off).

## Why not Vercel
Vercel serves static sites and short-lived functions. The crop model needs a long-running Python process, and a Decision Lab search can take longer than
Vercel's limit for forwarding requests to another server. Vercel could host the web app alone with a rewrite of `/api/*` to the Render service, but long
searches would be cut off; one Render service avoids that.

## What was verified before publishing (Day 21, this computer)
* Backend tests 809 passed, including 26 new tests of public mode and the limits (`backend/tests/integration/test_public_mode.py`, `test_access_policy.py`);
  5 deliberately injected bugs in the new code were all caught.
* The app run exactly as the container runs it (public mode, web app served by the API, one port), driven by a browser as a visitor: simulation, Scenario
  Lab and Decision Lab work with no browser errors; other websites, oversized requests and the 41st request in 10 minutes are refused.
* **Not verified:** the Docker build itself and Linux (no Docker on this computer); Render's first build is the first Linux run. Speed on the free plan.

## Known limits of the public demo
* Results are kept in memory (16 most recent) and lost when the service restarts or sleeps.
* One simulation runs at a time; busy moments answer "please try again".
* Visitors are identified by `CF-Connecting-IP` (Cloudflare, in front of Render, sets it); without it, by the first `X-Forwarded-For` address, which a
  client can forge (found in the live test). The concurrency limit and the daily budget cap the total cost in any case.
* No user accounts. Nothing visitors do is stored.
