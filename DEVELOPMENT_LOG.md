# DEVELOPMENT_LOG — Mekong RiceTwin

Append-only. Each day: goal, actions with exact commands, results, deviations, open items. Raw outputs under `docs/evidence/dayNN/`.

---

## Day 1 — 2026-11-08 — Research, decisions, planning
**Goal:** inspect environment, research AquaCrop 7.3 / Python implementations / NASA POWER, evaluate architecture, define contracts, write requirements and a 21-day plan. **No application code written** (by design).

### 1. Environment inspection
Commands (PowerShell/Git Bash) and results:
- `Get-ChildItem -Force "…\Mekong RiceTwin"` → folder was empty; not a git repository.
- `node --version` → v24.11.1 · `npm --version` → 11.6.2 · `python --version` → Python 3.12.5 (only 3.12 installed per `py --list`) · `git --version` → 2.52.0.windows.1 · `pnpm` → not found.
- Hardware: 31.8 GB RAM, 21.6 GB free on C:, GPU NVIDIA RTX 3050 Laptop + Intel Iris Xe.
- Global Python already has fastapi 0.128.0, pytest 9.0.3, pydantic 2.12.3, numpy 2.4.3, scipy 1.17.0, numba 0.63.1, httpx 0.28.1. (Global pandas 2.3.3 failed under `python -I` with "No module named dateutil" — an isolated-mode artefact; global environment is not used for the project, a venv will be.)
- `npm view <pkg> version` → react 19.3.1, vite 8.3.6, three 0.187.0, @react-three/fiber 9.8.2, @react-three/drei 10.7.9, playwright 1.65.0.
- Native-binary tests (because a policy blocked one earlier, see below): in a scratch venv numpy 2.5.4, matplotlib 3.11.2, tqdm load OK; `esbuild 0.28.2` installed with npm and transformed TypeScript OK.
- **Finding R-ENV-1:** in a fresh venv `pip install aquacrop` pulled `pandas 3.1.1`; `import pandas` failed: *"DLL load failed while importing pandas_parser: An Application Control policy has blocked this file."* Installing `pandas==2.3.3` fixed it. Seaborn (imports pandas) failed for the same reason before the pin.

### 2. Research performed
| Subject | Method | Findings |
|---|---|---|
| FAO AquaCrop 7.3 announcement | WebSearch + WebFetch of the FAO news page | Released 2026-07-30; "first Python implementation of its source code"; new: automatic soil hydraulic properties from texture, frequency analysis; official repo `https://github.com/un-fao/fao-AquaCrop`. |
| 7.3 release note PDF | WebFetch | Could not extract text (compressed streams). Only the table-of-contents titles were visible via search (transpiration coefficient ageing, *fcumul* default, root-zone extraction). **Detailed 7.3 changes not read** → open item. A copy was saved by the tool at `C:\Users\chant\.claude\projects\…\tool-results\webfetch-1794122688247-h6s61w.pdf`; Day 2/5: extract with a PDF tool. |
| FAO repo contents | `git clone --depth 1 https://github.com/un-fao/fao-AquaCrop.git` into scratchpad; file listing; read LICENSE/README/COPYRIGHT/entry points; imports census; `py_compile` of all `.py` on Python 3.12.5 | HEAD `227bca87ee9b0e083ee262baf77908e38ba378a0` (2026-08-03). **License: FAO copyright — non-commercial use free "upon request"; commercial/educational reproduction not permitted** (verbatim saved). Python source: `AquaCrop73_src/src/modules/*.py`, 31,814 lines, file-driven, module globals (482 `global` in `run.py`), `tkinter` progress window, only NumPy as third-party import, no tests directory, stray `simul.py.codexbak`. All 20 `.py` compile on 3.12.5. Release archives: GUI zip, standalone zips for Windows/Linux/macOS. Archive SHA-256s in `docs/evidence/day01/fao_repo_inspection.txt`. |
| Rice parameters in FAO 7.3 distribution | Python `zipfile` listing/extraction of `gui/GUI_AC7.3.zip` | `DATA/PaddyRice.CRO` ("Default Paddy Rice, Calendar (LosBanos, 15Jan04)", AquaCrop version tag 7.3), `PaddyRiceGDD.CRO`, `PADDY.SOL`, `ExampleBunds.MAN` (bund 0.25 m), `LosBanos.*` and `Phanrang.*` (Vietnam) climate files. Rice files are **not** in the Python source tree. Crop file sets anaerobiotic point = 0 (no aeration/waterlogging stress). |
| Standalone executable | Listed contents only | Windows zip has `AquaCrop73.exe`, `SIMUL/` and PyInstaller `_internal` (numpy 2.4.6). **Not executed on Day 1.** |
| AquaCrop-OSPy | WebSearch/WebFetch of `aquacropos/aquacrop`; `pip install aquacrop` into scratch venv; read installed source | README: not official, mirrors FAO v7.1 minus salinity/fertility/weeds/perennials; Apache-2.0 `LICENSE` in wheel (METADATA classifier says MIT); installed version **3.1.0** (web search snippet had said 3.0.11 — the installed version is authoritative); `Requires-Python >=3.9`; deps matplotlib, numpy, pandas, seaborn, tqdm. Crops include `PaddyRice`, `PaddyRiceGDD`, `localpaddy`; `Soil('Paddy')`; `FieldMngt(bunds, z_bund, mulches…)`. |
| NASA POWER | WebSearch; live API call | Endpoint `/api/temporal/daily/point` with `parameters, community, longitude, latitude, start, end, format`; OpenAPI at `/api/temporal/daily/openapi.json` (not fetched). Real request succeeded (below). The resolution/known-bias statements and the acknowledgement wording were **not** read from the official docs → open item. |

### 3. Live data and smoke tests
```
curl -s -m 60 "https://power.larc.nasa.gov/api/temporal/daily/point?parameters=T2M_MAX,T2M_MIN,PRECTOTCORR,ALLSKY_SFC_SW_DWN,RH2M,WS2M,EVPTRNS&community=AG&longitude=105.99&latitude=11.48&start=20230101&end=20231231&format=JSON"
→ HTTP 200, 43048 bytes
```
API v2.10.3, sources MERRA2/SYN1DEG/POWER, fill_value -999, 365 values per parameter, 0 fill values. Ranges 2023: Tmax 25.4–41.5 °C, Tmin 17.5–29.5 °C, rain 0–30.0 mm/d (annual 1485 mm), Rs 8.4–25.3 MJ/m²/d, RH 45–94 %, wind 0.5–4.1 m/s. Saved as `docs/evidence/day01/nasa_power_daily_11.48N_105.99E_2023.json` (SHA-256 `5d9541d4…fb42`).

```
venv_ospy\Scripts\python.exe -I docs\evidence\day01\smoke_ospy_paddyrice.py <power json>
```
- Quick FAO-56 ETo (unvalidated): annual 1604 mm, mean 4.39 mm/d.
- OSPy `PaddyRice`, planting 15 Jun, sim 1 Jun–30 Nov 2023, `Soil('Paddy')`, saturated start, bunds 0.15 m: **0.19 s**; harvest 2023-09-27; dry yield **7.47 t/ha**, fresh 8.30, potential 7.51, irrigation 0 mm.
- The script's second half (manual stepping through `_initialize/_perform_timestep`) was sloppy: it ran 5 steps and then `get_crop_growth()` raised *"cannot get results without running the model"*. Exit code 1. This confirmed that the public getters need `run_model()`; stepping is **not** used in the design. (The script is preserved as-is as evidence, including that failure.)

### 4. Decisions made (details in ARCHITECTURE §1, MODEL_ASSUMPTIONS)
1. Engine = AquaCrop-OSPy 3.1.0 behind a `CropEngine` interface; labelled "AquaCrop-compatible, not FAO AquaCrop".
2. FAO 7.3 = local validation oracle only; not vendored; license question to FAO pending.
3. Batch run + playback (single immutable `SimulationResult`); no per-day streaming.
4. Contracts: Pydantic → JSON Schema → TypeScript types.
5. pandas pinned to 2.3.3 (R-ENV-1).
6. Validation tolerances pre-registered before any comparison.
7. Excess-water scenario will not be tuned to reduce yield; flood damage, if shown, is a separate labelled non-AquaCrop indicator (decision on Day 6).

### 5. Files created today
`PROJECT_PLAN.md`, `REQUIREMENTS.md`, `ARCHITECTURE.md`, `MODEL_ASSUMPTIONS.md`, `DEVELOPMENT_LOG.md`, `docs/evidence/day01/{environment.txt, fao_repo_inspection.txt, nasa_power_daily_…2023.json, smoke_ospy_paddyrice.py}`.
Scratch (not in project, may be deleted by OS): FAO clone, extracted GUI data, `venv_ospy`, in the session scratchpad.

### 6. Tests / checks run today
No project test suite exists yet (no project code). Checks performed: tool-version probes; native-import probes (numpy, matplotlib, tqdm OK; pandas 3.1.1 blocked; pandas 2.3.3 OK; esbuild OK); `py_compile` of 20 FAO source files on 3.12.5 (all OK); live NASA POWER request (200, schema and fill-value check); OSPy smoke run (completed; stepping probe failed as noted).

### 7. Not done / unverified (explicitly)
- The FAO 7.3 standalone/Python **was not executed**; no FAO-vs-OSPy numbers exist yet.
- 7.3 release-note details not read; NASA POWER resolution/acknowledgement text not read; Cambodian yield statistics not sourced; farm point's province/elevation not verified.
- OSPy daily ponding/flux output **not inspected**; water-balance closure not tested; whether `drainage_events` or threshold ponding can be represented is unknown.
- Playwright/Chromium/WebGL, Vite 8 + R3F 9 + React 19 compatibility **not tested**.
- No git repository yet; nothing committed.
- The smoke test's 7.47 t/ha is **not** a validated or Cambodia-representative result.

### 8. Next task (Day 2) — see PROJECT_PLAN "Day 2" and the final Day-1 report.

---

## Day 2 - 2026-11-08 - Toolchain gate G1
**Goal:** Git foundation; pinned Python backend (health endpoint only); pinned React/Three/R3F frontend shell; Vitest; Playwright + WebGL2; `scripts/test-all.ps1`. **No agricultural calculation was written.** Evidence: `docs/evidence/day02/`.

### 1. Git
- `git init -b main`; wrote `.gitignore` (ignores `reference/`, `.venv`, `node_modules`, caches, build output, Playwright reports/results, `.env*`, keys). Verified with `git check-ignore -v` that `reference/x.CRO`, `node_modules/`, `frontend/dist/`, `backend/.venv/`, `test-results/`, `playwright-report/`, `.env` are ignored.
- Reviewed all 10 files before staging; secret-pattern grep (`api key|secret|token|password|BEGIN PRIVATE|@gmail`) matched only `.gitignore` itself. Commit **be9f7a4** `docs: Day 1 research, plan, requirements, architecture, assumptions` (Day 1 documents + evidence unchanged).
- Git warned that LF would become CRLF. Resolution: added `.gitattributes` (`* text=auto eol=lf`, `docs/evidence/** -text`, `*.json -text`, `*.ps1 eol=crlf`) so evidence bytes and recorded hashes stay exact.

### 2. Backend (`backend/`, Python 3.12.5, venv `backend/.venv`)
Commands:
```
python -m venv .venv
.venv\Scripts\python.exe -m pip install --upgrade pip           -> pip 26.3
.venv\Scripts\python.exe -m pip install "aquacrop==3.1.0" "pandas==2.3.3" fastapi uvicorn pydantic pytest httpx
.venv\Scripts\python.exe -m pip freeze > requirements.lock       (38 lines)
.venv\Scripts\python.exe -m pytest -v                            -> 13 passed, 1 warning
.venv\Scripts\python.exe -m pip check                            -> No broken requirements found. (exit 0)
.venv\Scripts\python.exe -m compileall -q src tests              -> exit 0
.venv\Scripts\python.exe -m uvicorn ricetwin.api.app:app --app-dir src --port 8765  + curl -i http://127.0.0.1:8765/api/health
   -> HTTP/1.1 200 OK  {"status":"ok","service":"mekong-rice-twin-api"}
```
Exact versions (all in `backend/requirements.lock`; direct pins in `requirements.txt`): aquacrop 3.1.0, pandas 2.3.3, numpy 2.5.4, fastapi 0.162.2, starlette 1.10.0, uvicorn 0.54.0, pydantic 2.14.3, pydantic_core 2.50.4, pytest 9.2.0, httpx 0.28.1, matplotlib 3.11.2, seaborn 0.13.2, pillow 13.0.0, python-dateutil 4.0.0, pip 26.3.
Files: `pyproject.toml`, `src/ricetwin/api/app.py` (`GET /api/health` -> `{"status":"ok","service":"mekong-rice-twin-api"}`), `tests/api/test_health.py` (3 tests: exact contract + content-type, POST -> 405, unknown route -> 404), `tests/test_native_imports.py` (10 tests: numpy, pandas, pydantic_core, matplotlib, PIL, kiwisolver, contourpy, aquacrop import; pandas == 2.3.3; aquacrop == 3.1.0).
Note: the lock is exact-version but **not hash-pinned**.
Warning kept visible (not hidden): `StarletteDeprecationWarning: Using httpx with starlette.testclient is deprecated; install httpx2 instead.` The task asked for HTTPX, so it stays; revisit when Starlette removes support.

### 3. Frontend (`frontend/`, Node 24.11.1, npm 11.6.2)
Peer-dependency check before install (`npm view <pkg> peerDependencies engines`):
- `@react-three/fiber@9.8.2` needs `react >=19 <19.4` -> React 19.3.1 satisfies. `@react-three/drei@10.7.9` needs `react ^19`, `three >=0.159`, fiber `^9`. `@vitejs/plugin-react@6.2.1` needs `vite ^8`. `vitest@5.1.0` accepts `vite ^8`, Node `^24`. `vite@8.3.6` needs Node `>=20.19/22.12`.
- **Problem:** `jsdom@31` requires Node `^24.15.0`; this machine has 24.11.1. **Resolution:** pinned `jsdom@29.1.1` (engine `>=24.0.0`).
- **Risk checked:** `typescript@7.0.2` is a native compiler (`@typescript/typescript-win32-x64/lib/tsc.exe`). It runs here (`tsc --version` -> 7.0.2) and typechecks; kept.
```
npm install --save-exact react@19.3.1 react-dom@19.3.1 three@0.187.0 @react-three/fiber@9.8.2 @react-three/drei@10.7.9
   -> added 94 packages, 0 vulnerabilities
npm install --save-exact --save-dev vite@8.3.6 @vitejs/plugin-react@6.2.1 vitest@5.1.0 jsdom@29.1.1 @testing-library/react@16.3.3 @testing-library/dom@10.4.2 @types/react@19.3.0 @types/react-dom@19.3.0 @types/three@0.187.0 @types/node@24.19.2 typescript@7.0.2 @playwright/test@1.65.0
npm ls                       -> exit 0 (no invalid or missing required peers)
npm ls --all | grep -ciE "invalid|missing|UNMET"  -> 77 matches. CORRECTION: an earlier draft of this entry said 0; docs/evidence/day02/versions.txt records 77.
   Classified: all 77 are "UNMET OPTIONAL DEPENDENCY" lines (optional peers such as sass, less, stylus, terser, tsx, yaml, jiti, happy-dom, msw, immer, react-native,
   and lightningcss/rolldown binaries for other OSes/CPUs, e.g. lightningcss-linux-x64-gnu, fsevents). Non-optional problems: 0. `npm ls --all` exit code 0.
npm audit                    -> found 0 vulnerabilities
npx tsc --noEmit             -> exit 0
npx vitest run               -> 2 files, 11 tests passed
npm run build                -> vite 8.3.6, 572 modules, dist/assets/index-*.js 1,157 kB (316.5 kB gzip), built in ~0.7 s
```
Warning kept visible: Vite "chunk larger than 500 kB" (three.js). Code-splitting is deferred to Day 18 (performance); not a failure.
Exact versions: react 19.3.1, react-dom 19.3.1, three 0.187.0, @react-three/fiber 9.8.2, @react-three/drei 10.7.9, vite 8.3.6, @vitejs/plugin-react 6.2.1, vitest 5.1.0, jsdom 29.1.1, @testing-library/react 16.3.3, @testing-library/dom 10.4.2, typescript 7.0.2, @playwright/test 1.65.0, @types/react 19.3.0, @types/react-dom 19.3.0, @types/three 0.187.0, @types/node 24.19.2 (`frontend/package.json` uses exact versions; `package-lock.json` committed).
App: header with `HealthIndicator` (real `fetch('/api/health')` through the Vite proxy; validates the body; shows an honest error state), and a minimal R3F `<Canvas>` with a spinning orange cube + drei `OrbitControls`. It is a placeholder, **not** the agricultural scene. Vitest: `parseHealth` accepts the exact contract / rejects 6 malformed payloads, `fetchHealth` request + HTTP-error, `HealthIndicator` ok state and error state (11 tests).

### 4. Playwright / Chromium / WebGL
- `npx playwright install chromium` -> Chrome for Testing **158.0.8127.18** (playwright build v1254) and Chrome Headless Shell 158.0.8127.18 installed under `%LOCALAPPDATA%\ms-playwright` (other builds 1223/1234/1248 from older projects also exist there). Exit 0. No Application Control block on the browser executables.
- **Investigation first** (`frontend/scripts/probe-webgl.mjs`, output `docs/evidence/day02/webgl_probe.json`): all four configurations launched and created WebGL2 with 0 console errors:
  - A. headless shell, defaults -> `ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero)...))` = **software rendering by default**, max texture 8192.
  - B. full Chromium (`channel: chromium`) -> `ANGLE (Intel, Intel(R) Iris(R) Xe Graphics ... Direct3D11)` = **hardware GPU (the Intel iGPU, not the RTX 3050)**, max texture 16384.
  - C/D. explicit `--use-angle=swiftshader --use-gl=angle --enable-unsafe-swiftshader --ignore-gpu-blocklist` -> SwiftShader.
  So no fallback hacks were required; the SwiftShader flags are used only in the isolated test project.
- `frontend/playwright.config.ts`: two projects, **both always run, none skipped**: `chromium-swiftshader` (explicit software GL) and `chromium-gpu` (hardware). Playwright starts its own backend (uvicorn :8000) and `vite preview` (:4173) with `reuseExistingServer: false`.
- `frontend/e2e/webgl.spec.ts` (2 tests x 2 projects = 4): (1) app opens, title; (2) canvas mounts; (3) three.js reports WebGL2 and the browser confirms `WebGL 2.0` on that canvas; (4) frame counter reaches >= 5 and keeps increasing, and `readPixels` shows the centre pixel = cube orange (255,127,0 +-8) and corner pixel = clear colour (16,24,32 +-8); (5/6) `window.__RICETWIN_TEST__.marker === 'ricetwin-g1-toolchain-v1'` read by Playwright; real FastAPI health shows `ok`; zero browser console/page errors. Second test: a mocked 503 must produce the error state (proves the indicator is not a fake "ok").
- Renderer strings captured in `docs/evidence/day02/e2e_results_summary.json`: SwiftShader project -> SwiftShader; GPU project -> Intel Iris Xe D3D11.

Errors met and how they were handled (nothing was ignored or loosened to pass):
1. **GPU project failed: `console.error: Failed to load resource: 404`** (swiftshader/headless shell didn't request it). Probe of response events did not show it (favicon fetches are browser-internal). Fix: real inline SVG favicon in `index.html`. Re-ran: pass. The error assertion stays strict.
2. **Flaky failure in the first full `test-all` run** (swiftshader, fixed 500 ms frame sampling: counter did not advance in 500 ms while the CPU was busy after build/vitest). Measured: 8/8 pass in isolation, so load-dependent. Fix: replaced the fixed sleep with `expect.poll(...).toBeGreaterThan(f1)` (still fails if rendering stops). Evidence of the failing run kept in `test-all_run1.txt`. After the fix: `--repeat-each=6` on both projects -> **24/24 passed**; final `test-all` run passed.
3. **Mutation check (TEST-4):** changed the cube colour to `#00ff00` in `testHook.ts`, rebuilt, ran the swiftshader E2E -> **failed** with `centre pixel 0,255,0,255 should be cube orange`. Reverted and rebuilt; passes again.
4. Shell tooling: a very large heredoc was rejected by the shell (nothing executed); files were written with the editor tool instead. No project impact.

### 5. Native binary / Application Control investigation (`docs/evidence/day02/native_binaries.txt`)
- Frontend natives present: `@rolldown/binding-win32-x64-msvc/rolldown-binding.win32-x64-msvc.node` (used by every build), `@typescript/typescript-win32-x64/lib/tsc.exe` (used by typecheck), `lightningcss-win32-x64-msvc/lightningcss.win32-x64-msvc.node` (loaded with `require`). All executed successfully. There is no esbuild in the Vite 8 dependency tree.
- Backend natives: 88 `.pyd` files across pandas (44), numpy (19), matplotlib (8), PIL (8), fontTools (6), pydantic_core, kiwisolver, contourpy. A script imported every `.pyd`: **85 OK, 3 FAILED**:
  - `fontTools.cu2qu.cu2qu` and `fontTools.pens.momentsPen`: **"An Application Control policy has blocked this file."** (optional Cython speed-ups).
  - `matplotlib.backends._tkagg`: "Failed to load Tcl_SetVar" (Tk GUI backend, a different error; `tkinter.Tcl()` works; the project uses the Agg backend only).
  - Functional follow-up: `matplotlib.pyplot` (Agg), `savefig` PNG and PDF, `fontTools.ttLib`, `fontTools.subset`, `seaborn`, `import aquacrop` all work.
- Conclusion: Application Control blocks some newly installed unsigned native extensions (pandas 3.1.1 on Day 1; two optional fontTools extensions today). Nothing the project needs is blocked, but this can recur whenever a native package is added or upgraded, so every new native dependency must be import-tested.

### 6. `scripts/test-all.ps1`
Runs 8 steps and never short-circuits: backend pytest, pip check, compileall, `requirements.lock` equals the installed environment, frontend typecheck, vitest, production build, Playwright (both projects). Missing venv/node_modules is reported (a step then fails). Exit code 1 if any step fails (demonstrated: run 1 exited 1 because of the flaky E2E) and 0 only if all pass.
Final run (`docs/evidence/day02/test-all_final.txt`): 
```
backend: pytest  PASS   backend: pip check PASS   backend: compileall PASS   backend: lock matches env PASS
frontend: typecheck PASS   frontend: vitest PASS   frontend: production build PASS   e2e: playwright PASS
RESULT: PASS (all 8 steps), SCRIPT EXIT CODE: 0
```
(pytest 13 passed; vitest 11 passed; playwright 4 passed, 0 flaky, 0 skipped.) Harmless log noise: Node `NO_COLOR ignored because FORCE_COLOR is set` (set by Playwright).

### 7. Licensing (unresolved item carried forward)
AquaCrop-OSPy 3.1.0: wheel METADATA classifier says MIT, the wheel's LICENSE file is Apache-2.0, and GitHub shows Apache-2.0. **Unresolved.** The package is used only as a pip dependency; no AquaCrop-OSPy or FAO source is vendored or copied into this repository. Working notes: `docs/licenses/third-party-notes.md`. Action before any public release: ask upstream and re-check.

### 8. Documentation edits to Day 1 files (with reason)
- `ARCHITECTURE.md` repo tree: replaced the root `e2e/` line with a note that E2E lives in `frontend/e2e/`. Reason: Playwright resolves `@playwright/test` from `frontend/node_modules`; a root `e2e/` could not import it without a second package. No other Day 1 document changed.

### 9. Not verified / remaining limitations
- `npm run dev` (Vite dev server with proxy) was **not** run; only `vite preview` of the production build was tested.
- Tests and `playwright.config.ts` assume Windows (`..\backend\.venv\Scripts\python.exe`, PowerShell script). Not tested on Linux/macOS or in CI; no CI configured.
- The `chromium-gpu` project requires a working hardware WebGL2 device; on a machine without one it will fail (by design, not skipped).
- Chromium picks the Intel iGPU, not the RTX 3050; not investigated (not needed yet; revisit for Day 18 performance work).
- Python lock is exact but not hash-verified; no frontend coverage or lint configured yet.
- The 3D content is a test cube only. No weather, engine, contract or scientific code exists; Day 1 open items (FAO oracle not run, 7.3 release-note text, POWER docs, ponding output, location verification) are unchanged.
- OSPy license discrepancy unresolved (above).

### 10. G1 verdict
All required checks executed and passed in the final `test-all` run (exit 0). **G1: PASSED**, with the limitations above.


---

## Day 3 - 2026-11-08 - Weather pipeline and FAO-56 ETo (gate G2)
**Goal:** NASA POWER client + cache + QA, FAO-56 daily Penman-Monteith ETo with worked-example validation, verified site, frozen 2019-2023 dataset, documentation.
**Not done by design:** no CropEngine / AquaCrop adapter, no rice model, no 3D farm. Existing application code (backend `/api/health`, frontend shell, G1 tests) was not modified.
Documentation location note: the task listed `docs/MODEL_ASSUMPTIONS.md` and `docs/DEVELOPMENT_LOG.md`; those two documents live in the repository root since Day 1, so they were
**appended there** instead of duplicating them. New files are in `docs/`.

### 1. Research (primary sources read, not snippets)
| Source | Method | Used for |
|---|---|---|
| POWER Daily OpenAPI spec `/api/temporal/daily/openapi.json` (API v2.10.3) | `curl`, parsed | endpoint, parameters, `time-standard` LST (default)\|UTC, `start >= 19810101`, status codes 200/422/429/500/503 |
| POWER parameter dictionary `/api/system/manager/parameters?community=ag&temporal=daily` | `curl`, parsed | units, definitions, source tags for the 7 candidates: **all 7 exist for AG/DAILY** incl. `T2MDEW` |
| POWER FAQ (Data, Solar, Meteorology, Other), methodology (index, data sources: meteorology, energy fluxes, derived met parameters, communities), referencing | WebFetch | resolution (MERRA-2 0.5x0.625 deg; solar 1x1 deg), daily averaging, latency, LST definition, citation text |
| FAO-56 Chapters 2, 3, 4 (`x0490e06/07/08.htm`) | WebFetch | equations, worked examples (inputs and results), u2 floor 0.5 m/s, `Rs/Rso <= 1.0` (upper only), `Tmean = (Tmax+Tmin)/2`, dew-point note |
| Open Development Cambodia boundary layers; MEF open-data portal | WebFetch/WebSearch/`curl` | MEF offers CSV lists only; ODC offers polygons (EPSG:4326 via `srsName`) |
| Copernicus DEM GLO-30 on AWS Open Data; vertical datum | `curl -I`, rasterio range reads, WebSearch | tile `Copernicus_DSM_COG_10_N11_00_E105_00_DEM` (49,594,021 B, ETag 9061198d...); EGM2008 (EPSG:3855) per Copernicus Data Space / Earth Engine docs |
Gaps: POWER pages `/docs/methodology/meteorology/` and `/data-sources/` (listed in `llms.txt`) return 404; WS2M derivation not found; the web fetcher summarised pages, so wording to be quoted
in publications must be re-checked on the original pages; Copernicus handbook body not read.

### 2. Site verification - **BLOCKER found, handled openly**
* `backend/scripts/verify_location.py --lat 11.48 --lon 105.99` -> exit 2, `BLOCKER`: no province/district/commune contains the point; nearest province Svay Rieng at 9.9 km, then Tboung Khmum 17.9 km, Prey Veng 23.1 km.
  Method sanity check: known town coordinates (Prey Veng, Svay Rieng, Kampong Cham, Takeo) resolve to the right provinces. Original-coordinate evidence preserved (`..._ORIGINAL_coordinate_FAILED.json`).
* The assistant chose a candidate: 11.55 N, 105.47 E -> `verify_location.py` exit 0: Prey Veng / Svay Antor / Angkor Tret (province boundary 22.6 km away, district 6.7 km, commune 1.8 km).
  **This choice is not yours yet - please confirm or give another coordinate**; `freeze_power_dataset.py` takes the coordinate as an argument.
* Elevation: `verify_elevation.py` (rasterio 1.5.2 in an isolated scratch venv, not a project dependency) -> pixel (1620, 1692) = 9.926 m; windows 3x3 mean 9.74, 11x11 median 9.88, 33x33 median 9.89 m (range 9.28-14.63).
  POWER's own grid-cell elevation (15.06 m) is recorded but unused.

### 3. Implementation (all new files; commit contains them)
`backend/src/ricetwin/`: `weather/{errors,power_params,cache,power_client,qa,dataset}.py`, `eto/fao56.py`, `geo/pip.py`.
`backend/scripts/`: `verify_location.py`, `verify_elevation.py`, `freeze_power_dataset.py`, `mutation_check.py`.
`backend/tests/`: `conftest.py` (network guard), `power_factory.py` (synthetic responses), `fixtures/fao56_worked_examples.json`, `unit/` (6 files), `scientific/`, `integration/`.
`data/weather/prey_veng_angkor_tret_2019_2023/` (10 files + `MANIFEST.sha256`). Docs: `docs/{SCIENTIFIC_METHOD,DATA_DICTIONARY,VALIDATION_REPORT}.md`. No new Python or npm package was installed
in the project environments (`requirements.lock` identical to `pip freeze`; httpx/numpy were already dependencies).

Design decisions (D3-1 .. D3-6, detail in SCIENTIFIC_METHOD): explicit LST; `T2MDEW`-based Eq. 14 as primary `ea` with Eq. 19 and Eq. 48 sensitivity series; `WS2M` used as delivered (no second conversion) with the FAO 0.5 m/s floor flagged;
`ALLSKY_SFC_SW_DWN` as `Rs` with the `Rs/Rso <= 1` limit flagged; site latitude and DEM elevation (not POWER's) as inputs; hard errors vs warnings QA with no filling.

### 4. Real-data results
* Fetch through the new client: HTTP 200, 213,253 bytes, 1 attempt; second identical call served from cache (0 HTTP requests, covered by a test). Frozen at 2026-11-08T08:15:59Z.
* 1,826 daily records, 2020-02-29 present, no gaps/duplicates, 0 fill values, units as documented, hard errors 0, warnings: 2020-06-14 (286.35 mm) and 2020-06-15 (391.13 mm).
  The rain review trigger was lowered from 300 to 200 mm/day after the first look so that both days are flagged (reporting only; data untouched).
* ETo mean 4.598 mm/day (min 1.667, max 9.231); annual 1,527-1,771 mm. Full tables: `docs/VALIDATION_REPORT.md`.

### 5. Tests, commands and results
| Command (from repo root) | Result |
|---|---|
| `backend\.venv\Scripts\python.exe -m pytest -q` | 320 passed, 1 deselected (`live`), 1 warning; exit 0 |
| `... -m pytest -q tests/scientific tests/unit/test_eto_fao56.py` | 161 passed; exit 0 |
| `... -m pytest -q <cache, client, QA, pip tests> tests/integration` | 146 passed, 1 deselected; exit 0 |
| `backend\.venv\Scripts\python.exe -m pip check` / `-m compileall -q src tests` | No broken requirements found / exit 0 |
| `backend\.venv\Scripts\python.exe backend\scripts\mutation_check.py` | 16/16 defects caught, source restored byte-identical; exit 0 |
| `powershell -File scripts\test-all.ps1` | `RESULT: PASS (all 10 steps)`, exit code 0; vitest 11 passed, Playwright 4 passed |
Test composition (321 collected): API 3, native imports 10, point-in-polygon 7, ETo unit/degenerate 113, FAO-56 worked examples 48, POWER client 67 (+1 live), cache 14, QA 39, frozen data 20.

### 6. Errors, failures and how they were resolved
1. Day 1 coordinate failed point-in-polygon (see 2). Resolution: evidence kept, candidate site proposed, user confirmation requested.
2. MEF portal has no polygons. Resolution: ODC layers (CC BY), deviation recorded.
3. Copernicus URL first used `_DEM_COG_` and returned 404; correct prefix is `Copernicus_DSM_COG_10_...`.
4. First ETo test run: 5 slope-derivative tests, 1 stability bound and 1 wind-height guard test failed. Causes: my tolerance ignored FAO's rounded constant 4098 (4098.171 exact); my "< 30 mm" bound was arbitrary; and a real code gap (0.1 m wind height accepted) - fixed in code (minimum 0.5 m sanity bound).
5. One QA test used a wrong hand estimate of Ra (test fixed to derive Ra from the function).
6. Mutation run 1: 15/16 caught; `G` ignored survived (Example 17's G shifts ETo by about 0.04, inside the 0.05 tolerance). Added a dedicated `G` test; run 2: 16/16. The mutation script also initially restored files with changed line endings (text-mode write); fixed to restore bytes, verified with `cmp`.
7. First full `test-all`: exit 1. (a) My network guard blocked asyncio's loopback sockets and broke the 3 Day 2 health tests - guard now blocks non-loopback only, Day 2 tests untouched; (b) Playwright refused to start because the dev servers started for the user's earlier request still held port 8000 - stopped, re-ran, restarted them afterwards (http://127.0.0.1:5173/ is up again).
   (That failing run's log was overwritten by the passing run; the failure text is quoted here from the terminal.)
8. Shell: large heredocs were avoided; long files were written with the editor tool.

### 7. Evidence (`docs/evidence/day03/`)
`location_verification_ORIGINAL_coordinate_FAILED.json`, `site_candidate/{location_verification.json, location_matched_features.geojson, elevation_verification.json}`, `worked_examples_results.md`,
`eto_summary_stats.txt`, `mutation_checks.txt`, `test-all_final.txt`. Frozen dataset manifest (SHA-256): see `docs/DATA_DICTIONARY.md` section 3; raw response `71d9db898c8bc5a22bd0867395c4d41ae8d6b7eb9e284c5e103668b047ba7cc0`.
Boundary raw downloads (not committed, 17 MB): province `2607fe1a13f10010...` (2,422,027 B), district `0d06db7b743091aa...` (4,662,800 B), commune `efe58adc65b2e361...` (9,891,045 B); full hashes in `location_verification.json`.

### 8. Remaining limitations / open items
Candidate site unconfirmed by the user; MEF polygons unavailable; 677 mm two-day rain event unexplained; ETo not compared with measurements; WS2M derivation and Copernicus acknowledgement wording unverified; POWER citation text taken from a summarised page;
Day 1 open items (FAO oracle run, 7.3 release-note text, ponding output, Cambodian yield statistics, OSPy license) unchanged; `live` test never run (by design).

### 9. G2 verdict
Weather pipeline tests and scientific ETo validation both pass (evidence above): **G2 PASSED**, conditional on the user confirming (or replacing) the candidate study site; if a different coordinate is chosen, re-run the Task 2 scripts and `freeze_power_dataset.py` and the frozen-data tests.


---

## Day 4 - 2026-11-08 - Crop engine adapter (gate G3)

**Goal:** verify the approved location evidence; inspect the installed AquaCrop-OSPy 3.1.0; design a stable `CropEngine` contract; implement `OspyAdapter`; establish what `surface_storage` means; demonstrate water-balance
closure; compare `PaddyRice` and `PaddyRiceGDD`; build NORMAL / DROUGHT / EXCESS WATER; decide the calibration status; test, document, commit. **No 3D work.** Documents were appended in the root files
(`ARCHITECTURE.md`, `MODEL_ASSUMPTIONS.md`, `DEVELOPMENT_LOG.md`, `REQUIREMENTS.md`, `PROJECT_PLAN.md`) and in `docs/` (`SCIENTIFIC_METHOD.md`, `VALIDATION_REPORT.md`, `DATA_DICTIONARY.md`, `decisions/ADR-001`, `ADR-002`).

### 1. Task 0 - location evidence (commands)
* `backend\scripts\verify_location.py --lat 11.55 --lon 105.47 --out docs\evidence\day04\location --cache backend\.cache\admin_day4` -> exit 0, OK: Prey Veng KH14 / Svay Antor KH1413 / Angkor Tret KH141301, all inside; boundary distances 22,560 / 6,692 / 1,834 m.
* Re-retrieved layers: same sizes and feature counts, **different SHA-256**; diagnosis by feature-by-feature comparison: only the server `timeStamp` (6 bytes) differs.
* Village "Ta Ream Lech": WFS has no village layer (`InvalidParameterValue`); MEF API `.../pd_66a8603a00604c000123e147/json` returned 403 for the default urllib agent, 422 for `page_size` > 200, 429 when paging quickly; binary search over 73 sorted pages found
  commune 141301 with 13 villages incl. **Ta Ream Lech 14130105** (`docs/evidence/day04/location/mef_village_list_check.json`). Geometric distance to the village cannot be tested.
* The frozen dataset's embedded request, retrieval metadata, raw-response coordinates, site record, location and elevation evidence and 10 file hashes were checked against the approved point (15 checks, now code: `verify_site_correspondence`).

### 2. Task 1 - source inspection (what was read)
`core.py`, `entities/{crop,soil,fieldManagement,irrigationManagement,output,co2,inititalWaterContent}.py`, `entities/crops/crop_params.py` (PaddyRice vs PaddyRiceGDD dictionaries printed side by side), `timestep/{run_single_timestep,
outputs_when_model_is_finished,reset_initial_conditions,check_if_model_is_finished,adaptive_planting,update_time}.py`, `solution/{rainfall_partition,infiltration,irrigation,drainage,tile_drainage,transpiration,soil_evaporation,capillary_rise,
groundwater_inflow,root_zone_water}.py`, `initialize/{read_model_initial_conditions,read_weather_inputs,read_irrigation_management,read_model_parameters,compute_variables,create_soil_profile}.py`. Findings: SCIENTIFIC_METHOD Day 4 sections 1-8.
Notable: positional weather columns; layer-2 initial water 0; planting-day reset; zero rows after harvest; aeration switches `Aer=-1e10`, `LagAer=1e10`; `TileDrain` off by default and ignoring ponded water; `Tr` includes pond transpiration; irrigation gross with efficiency.

### 3. Implementation (new files)
`backend/src/ricetwin/crop_engine/{protocol,models,adapter,exceptions,weather,water_balance,derive,scenarios,reference_check}.py`; scripts `engine_experiments.py` (evidence generator), `mutation_check.py` (extended, lock file, end-of-run hash check);
tests `unit/test_engine_contract_and_validation.py`, `unit/test_engine_derive_and_balance.py`, `integration/test_engine_ospy_adapter.py`, `scientific/test_engine_{water_balance,surface_storage_and_tile_drain,crops_scenarios_reference}.py`, helper `tests/raw_ospy.py`, fixtures in `tests/conftest.py`;
`scripts/test-all.ps1` now has 12 steps. No package was installed in the project environments (lock unchanged); `rasterio` is used only in a scratch environment (Day 3).

### 4. Experiments and results - see VALIDATION_REPORT Day 4
Closure 2.93e-13 mm over 20 configurations; scenarios NORMAL 7.323 / DROUGHT 3.493 (-52.3 %) / EXCESS 7.389 t/ha (+0.9 %); PaddyRiceGDD 6.977 / 1.574 / 7.037; reference cross-check yield mean |diff| 2.9 % (criterion 2 % **not met**), runoff within 2.2 mm.

### 5. Decisions
D4-1 `surface_storage` = ponded depth, exposed with caveats; D4-2 balance equation with infiltration internal; D4-3 `TileDrain` semantics; ADR-001 default crop PaddyRice (independent of yield); ADR-002 calibration status **PROVISIONAL**;
SCI-5 revised (documented reason); simulation starts on the planting day; initial ponding 40 mm and bund 150 mm as synthetic baseline assumptions with published sensitivity; `drainage_events`/`threshold_ponding` removed from the contract.

### 6. Problems met and how they were handled
1. MEF API blocked/limited (403 / 422 / 429) -> polite binary search. 2. A flawed Day 1 initial-water setup discovered (E-1). 3. NaN weather crashed validation in the hash -> fixed, test added. 4. CO2 lookup returned None -> mirrored `np.interp`. 5. Several of my own test expectations were wrong
(hand arithmetic; Ksat-limited pond decay guess; a Tmin/Tmax swap that proved invisible; dry-season window killing the crop; coverage floors guessed too high) -> corrected from measured behaviour, tolerances of published/pre-registered numbers untouched.
6. SCI-5 contradicted AquaCrop -> requirement revised openly. 7. GDD maturity is "nearest day to 1900 GDD", not "first day >= 1900" -> test states the measured rule. 8. Mutation-run incident (background subshell survived, two runs collided, one file left mutated) -> detected by the baseline check,
sources verified/restored, lock + hash check added. 9. One mutation survived (adapter efficiency) -> test added and verified. 10. The gate's first attempt failed at Playwright because my own API dev server held port 8000 -> stopped that single PID (an earlier, broader
process-kill command was refused by the permission system and was not retried in that form).

### 7. Tests (see VALIDATION_REPORT D4-11)
`scripts\test-all.ps1` -> **PASS (all 12 steps), exit 0**: backend 451 passed (131 new), frontend 11, Playwright 4. Mutation checks 29/30 caught (+1 fixed and verified). Evidence: `docs/evidence/day04/{test-all_final.txt, mutation_checks.txt, engine_experiments.json, closure_summary.json, location/}`.

### 8. Remaining limitations
See VALIDATION_REPORT D4-12 and ADR-002. In short: uncalibrated potential-level yields (about 2x national mean), no waterlogging response, FAO 7.3 oracle not yet run, village not geometrically verified, unresolved AquaCrop-OSPy licence discrepancy, Starlette/httpx deprecation warning.

### 9. G3 verdict
Engine adapter, output contracts, reproducibility and the required scientific checks (independent water-balance closure, ponded-water semantics, crop comparison, scenarios, input validation, determinism) are verified by the passing gate: **G3 PASSED**,
with calibration status **PROVISIONAL**. The yield-gap and "uncalibrated" labelling is a condition for any user-facing display.

---

## Day 5 - 2026-11-08 - FAO AquaCrop 7.3 oracle (gate G4): **BLOCKED BY PERMISSION**

* **Task 0 (permission gate):** no written FAO authorization exists (none in the repo, `docs/`, or project folder; no `reference/` directory). FAO COPYRIGHT: non-commercial use "authorized free of charge, upon request"; README calls the release open source. Public availability was not treated as permission. **The FAO 7.3 binary was not downloaded or executed; `run_fao_oracle.py` was not written; no oracle outputs or comparison numbers exist.** G4 is neither passed nor failed.
* **Task 1 (integrity):** tree clean at `89194bc`; frozen weather `weather_daily.csv` SHA-256 `22ee20e6...` unchanged; full mutation suite re-run: **30/30 caught**, including adapter irrigation efficiency (now caught through `OspyAdapter`); all 10 mutated source files byte-identical after the run; committed source hashes verified (`docs/evidence/day05/source_hashes_before.txt`, 0 mismatches); no lock file left.
* **Task 2:** `docs/validation/input_parity_matrix.md` (18 settings, none verified equivalent; OSPy mirrors FAO 7.1, oracle is 7.3).
* **Drafts:** `docs/validation/fao_permission_request.md` (NOT sent; needs the user's name and affiliation), `docs/validation/oracle_report.md` (status only, no results).
* **Tests:** `scripts/test-all.ps1` PASS (all 12 steps), exit 0 on the second attempt: backend 451 passed, Vitest 11, Playwright 4. The first attempt failed only at Playwright because my own preview API server held port 8000; I stopped that single task and re-ran. No test added, removed or weakened.
* Next: user sends the request and stores the reply under `docs/validation/permission/`; only then the oracle run.

---

## Day 6 - 2026-11-08 - Interactive 3D farm foundation (user-defined gate G5)

**Data status: SYNTHETIC DEMONSTRATION DATA - NOT MEASURED FARM OBSERVATIONS.** Not engine output, not calibrated. FAO 7.3 not downloaded (G4 still BLOCKED BY PERMISSION); AquaCrop-OSPy licence still unresolved; nothing third-party distributed.
Re-sequencing note: the original plan had 3D work after the API; the Day 6 brief moved it forward and called its gate "G5". The original "G5 API" remains open (recorded in PROJECT_PLAN).

* **Inspection (Task 1):** commit `035bbb1`, planning docs, `models.py`, frontend (Vite 8 / React 19.3.1 / three 0.187.0 / R3F 9.8.2 / drei 10.7.9, lockfile unchanged: **no package added**). Finding: **no generated TypeScript contracts existed** and the contract has **no `crop_stage` field**.
  Decisions: export the Pydantic JSON Schema (`backend/scripts/export_contract_schema.py`), hand-write TS interfaces and enforce parity by tests; derive the visual stage from the phenology milestones (documented visual classification). CropEngine/OspyAdapter untouched.
* **Synthetic fixture (Task 3):** `backend/src/ricetwin/synthetic/demo_season.py` builds a real `SimulationResult` (104 days from 2030-06-15) from illustrative closed-form curves + a trivial pond bucket; deterministic, versioned (`synthetic_demo_season_v1`), manifest with SHA-256, declares itself synthetic in `engine`, `label`, warnings, provenance. See `docs/visualization/synthetic_demo_data.md`.
* **Adapter (Task 2):** `frontend/src/viz/sceneState.ts` (pure): scientific values copied, visual values documented in `docs/visualization/visualization_mapping.md`. Water: `mm/1000 x 3` (documented x3 vertical exaggeration on ponding and bund).
* **Scene (Task 4-6, 8):** `frontend/src/scene/farm/*` (FarmScene, FarmTerrain, RicePlots, IrrigationCanals, WaterSurface, RicePlants, FarmCamera, PlotSelector, SceneLighting + FarmIndicators). 6 plots x 247 hills = 1,482 plants as 6 InstancedMeshes; 4 procedural stages; no external assets. Plots are visualization subdivisions of one field-average result and are labelled so.
* **Timeline UI (Task 7):** `sim/timeline.ts` (pure reducer, selects an index only) + SimulationTimeline / Controls / DateDisplay / SelectedDaySummary / PlotInspector.
* **Design problem found by looking at the screenshots and fixed:** with x4 exaggeration a 60 mm pond hid all seedlings; lowered to x3, water opacity 0.72 -> 0.55, minimum plant scale 0.45 -> 0.7, seedling length 0.22 -> 0.3. Haze points were squares -> round sprite. Tests/E2E constants updated with it (they are my own Day 6 tests).
* **Routing / G1 tests:** the farm is the default page; the Day 2 cube shell is at `/?view=toolchain`. The two G1 Playwright tests only changed their URL to that (every assertion kept). `tsconfig.json` gained `resolveJsonModule`; `src/vite-env.d.ts` added for CSS import types.
* **Gate:** `scripts/test-all.ps1` now has 13 steps (new: fixture and schema `--check` against their generators). **PASS, exit 0**: backend pytest 460 passed (9 new), Vitest 108 passed (97 new incl. contract parity, validation, adapter, stage, timeline, UI, geometry, error boundary), Playwright 22 passed (18 new: 9 farm tests x 2 renderers; the 4 old G1 tests included).
  Evidence: `docs/evidence/day06/test-all_final.txt`.
* **Performance (measured by `e2e/farm.spec.ts`, 4 s windows, viewport 1280x720, canvas 940x513 CSS px, headless):**
  Intel Iris Xe (ANGLE D3D11, hardware): **~120 fps** overview / ~119 fps top view (probably capped by display refresh, so headroom is not measured);
  SwiftShader (software): **~12 fps** both views. Scene: 45 draw calls, 66,986 triangles, 41 geometries, 3 textures. Files: `docs/evidence/day06/perf_*.json`. One machine, one resolution: not a benchmark.
* **Not done / not tested:** mutation suite was **not re-run** (no mutated source file changed; the new backend module is not in its list); no test on other GPUs, phones or browsers other than Chromium; bundle is one 1.27 MB chunk (three.js), no code-splitting; no real engine result displayed (none can be served: no API route yet); canal water is decorative.
* Visual verdict from my own screenshots (seedling, tillering, dry day, ripening, plot close-up): the scene reads as a bunded paddy with canals, standing water over plants that change by stage; plant geometry is stylised, not photoreal.

### Day 6 addendum (same day) - decorative scenery and sunrise background, frontend only
Request: "add some objects to feel like real people; background like the second image" (Cambodian sunrise over rice fields with sugar palms).
* Added (all generated in code, no assets): `SkyBackdrop` (sunrise dome + baked environment map), `Scenery` (56 instanced sugar palms, 150-tree horizon line, 3 stilt houses, 4 farmers in conical hats, seedling bundles), warm low-sun lighting, larger ground, fog, lower default camera, more reflective water material.
* Honesty: scenery is labelled in the HUD as decorative and not simulated; farmers' pose follows only the visual stage; nothing in the contract, adapter, backend or fixture changed. The two reference photos are not in the repository.
* First grading was wrong (mustard grass, flat water, camera too high to show the sky); fixed after viewing screenshots.
* Tests added: `viz/scenery.test.ts` (8) and one E2E test (scenery counts, HUD label, pose by stage, draw calls < 120) on both renderers. No existing test changed in this addendum.
* **Performance after the scenery (supersedes the earlier ~12 fps figure for the software renderer):** Intel Iris Xe hardware ~120 fps (unchanged, likely refresh-capped); SwiftShader software **~6 fps** (was ~12). Scene: 77-78 draw calls, ~88,500 triangles (was 45 / 66,986). Files: `docs/evidence/day06/perf_*.json`. Cost of the scenery on software rendering is therefore about 2x; not optimised yet (candidates: fewer tree-line instances, lower-poly palm crowns, hiding scenery below a distance).

### Day 6 addendum 2 - golden-hour dawn pass (frontend only)
Request: a National-Geographic-style golden-hour dawn image brief (ripe golden rice in the foreground, flooded terraces reflecting sunrise, silhouetted sugar palms, soft horizon, morning mist). Interpreted as the look to aim for in the 3D scene (no raster image was generated).
* Added: foreground fringe of the same crop/stage/water (decorative, not a model plot), GPU wind sway on all rice, two drifting mist layers, sun moved into the default view direction. Docs: `docs/visualization/3d_scene_architecture.md` section 4c.
* Tests: 1 more unit test (fringe is not a simulated plot and overlaps none), E2E scenery test extended (2 mist layers; the fringe water height equals the plots' water height). No existing test changed.
* Seen in screenshots at the ripening day: golden foreground rice, glare path on the canal, mist over the distant palms. The sun disc itself is hidden behind the top-left HUD panel in the default view.
* **Performance after the dawn pass (day index 60, supersedes the previous figures):** Intel Iris Xe ~120 fps (unchanged, likely refresh-capped); SwiftShader software ~5-6 fps. Scene: 86 draw calls, 114,411 triangles (was 78 / ~88,500). Files: `docs/evidence/day06/perf_*.json`. The software renderer is now clearly slow; optimisation is still pending (fewer instances, simpler palm crowns, distance culling).

### Day 6 addendum 3 - story media for sharing (video + images)
Request: record a video of the simulation and images of the daily change, to post on LinkedIn.
* Added `frontend/scripts/capture_story.mjs` (deterministic per-day capture of the real app on the Iris Xe, 2 camera views x 104 days + clean key-day stills; 0 browser errors; live water height/visibility matched the data on all 208 frames) and `scripts/make_story_media.py` (H.264 video + captioned montage and before/after images). Docs: `docs/visualization/story_media.md`. Output is in git-ignored `media/`.
* Playwright's bundled ffmpeg is WebM-only; an H.264 ffmpeg came from `imageio-ffmpeg` installed in a scratch virtualenv outside the project (project lock untouched).
* Every image/frame carries the synthetic-data notice. No application source changed, so the test gate was not re-run for this addendum.


---

## Day 7 - 2026-11-09 - Simulation API connected to the 3D farm (gate G6, user-approved)

**Scope:** connect the Python crop engine to the existing interactive farm. Full description: `docs/api/simulation_api.md`. Model status unchanged: **AquaCrop-OSPy 3.1.0, PROVISIONAL, not calibrated, not validated for Cambodia.** G4 (FAO 7.3) still blocked; OSPy licence unresolved; the scientific source is local-only.

* **Backend:** `api/simulation_models.py`, `simulation_service.py`, `simulations.py`, `app.py`. `POST /api/simulations` and `GET /api/simulations/sources` return a `SimulationEnvelope` that wraps the EXISTING `SimulationResult` (no second contract). Sources: `synthetic_demonstration` (deterministic fixture, no crop model) and `local_scientific` (`OspyAdapter`, frozen NASA POWER weather, documented baseline). The service caches immutable results (16), joins identical in-flight requests (one engine execution), runs one engine job at a time, waits at most 120 s, maps every failure to a stable error code, and verifies provenance (`verify_provenance`) before returning or caching. Scientific source answers loopback clients only and can be disabled.
* **Result identity:** the default scientific run returns `sim_034c84e04ac006ab8c20`, yield 7.322825 t/ha, identical to Day 4 evidence (the documented baseline window was kept exactly so its hashes did not change).
* **Frontend:** `api/simulations.ts` (schema check, result check, provenance cross-check; no fallback), `sim/useSimulationRun.ts` (run lifecycle, duplicate-click guard), `ui/SimulationWorkspace.tsx` + `SourceControls` + `ProvenancePanel` + banners. The farm opens on the synthetic source; the scientific run starts only on Run; a failure shows an error and NO data. TypeScript contracts for the envelope are checked against four exported JSON Schemas.
* **Defects found by my own tests and fixed:** a tampered weather dataset raised `CacheIntegrityError`, which was not mapped to `WEATHER_DATA_UNAVAILABLE` (it is now); the engine fails with a bare `IndexError` when fewer than about 135 weather days follow planting (planting 20 Nov or 1 Sep 2023), so non-baseline planting uses a 300-day window and requires at least 200 days (documented; 2019-01-01..2023-06-15 accepted); a React StrictMode re-mount could leave the run hook stuck (controller ownership fixed); a leftover dev server on port 8000 blocked the gate three times, so the gate now uses its own API port (`RICETWIN_API_PORT=8765`).
* **Evidence hygiene:** the gate's performance test overwrote the committed Day 6 performance files; Day 6 files were restored from Git and the test now writes to `docs/evidence/day07/`.
* **Tests (final gate `docs/evidence/day07/test-all_final.txt`): PASS (all 14 steps), exit 0:** backend pytest 521 passed (61 in `test_simulation_api.py`), Vitest 209 passed, Playwright 38 passed (software SwiftShader and hardware Intel Iris Xe). New browser tests read expected values from the live API and compare them with the real scene objects (water mesh height, plant stage, date), including an error path that must show no data and a duplicate-click test (one request).
* **Mutation suite (`docs/evidence/day07/mutation_checks.txt`):** 39 mutants (30 earlier + 9 new for the API: provenance, hash check, no fallback to synthetic data, cache key, local-only guard, timeout, planting window, disabled flag). **38/39 caught.** The survivor was a real gap: a synthetic-source result without its SYNTHETIC warnings was accepted. A test was added; a targeted re-run with that mutation applied fails the new test, and the file was restored byte-identical. **The full suite was not repeated after that fix.** Baseline 507 passed; all 13 mutated files byte-identical afterwards; 0 hash mismatches against the pre-run snapshot.
* **Performance profile (`docs/visualization/performance_profile.md`, data `profile_gpu.json`):** Intel Iris Xe, uncapped: median 550 fps (1.8 ms/frame), baseline drift 395-717 fps, so per-part costs below a few tenths of a millisecond are noise; the only consistent effect is the aggregate scenery (about 1.2 ms). **No optimisation was made.** One GPU, one resolution, Chromium only. The software renderer stays at about 5-7 fps (informational).
* **Process:** the profiling and mutation runs were not overlapped. A stale API server started by me earlier (port 8000, pre-Day-7 code) could not be stopped (process termination was denied by the permission system); a fresh API (8010) and front end (5174) were started for the user instead.


---

## Day 8 - 2026-11-09 - Scenario comparison laboratory (gate G7)

**Part A - previous-milestone audit (done first, `docs/status/previous_milestone_audit.md`, commit `89796b8`).** Days 1-7 audited against Git history and committed evidence (54 evidence files hash-verified; frozen weather dataset 10/10; `crop_engine/` unchanged since `89194bc`; `282164e` an ancestor of HEAD). Day 7 (G6) was finished first: final gate 14/14, full mutation 38/39 with the survivor fixed and re-verified, committed as `80d3ced`, tree clean, baseline re-verified. Closed during the audit: a stale PROJECT_PLAN row, a missing Day 1 hash manifest. **Day 5 / G4 stays BLOCKED BY AN EXTERNAL DEPENDENCY: `docs/validation/permission/` does not exist and no FAO correspondence is in the repository, so the reported agreement could not be verified and nothing was downloaded or run.** OSPy licence re-inspected (metadata MIT, bundled LICENSE Apache-2.0): unresolved, local execution only. None of the register items blocks Day 8.

**Part B - implementation.**
* **Backend `ricetwin/scenarios/`:** contracts (`ScenarioDefinition`, `ScenarioManifestEntry`/`ScenarioManifest`, `MetricValue`/`MetricDelta`, `ComparisonSeries`, `ComparisonRequest`, `ScenarioOutcome`, `ComparisonReport`; the scientific payload is the existing `SimulationResult`), definitions (Day 4 constants imported), 17 metrics from the daily arrays, date-aligned series, a separate illustrative economics calculator, one implementation of the four exports, and `ComparisonService` (sequential through the existing `SimulationService`; independent weather-transformation check; input-identity check; content-keyed cache). `POST /api/comparisons`, `POST /api/comparisons/export/{kind}`. `SimulationService` gained `scenario_inputs()` and `engine_metadata()` (behaviour unchanged).
* **Front end `src/lab/`:** `ScenarioLab` with one `SimulationProvider` for the active scenario (the selected date survives a scenario switch, retargeted by date), `ScenarioSelector`, `AgriculturalKPIs`, `YieldComparison`, `BiomassComparison`, `WaterBalanceChart` (+ cumulative charts), `CanopyComparison`, `PondingComparison`, `EconomicsComparison` (editable assumptions), `ScenarioComparison` (table + manifest), `ExportButtons`, `LabNotices`; small SVG chart components (no new dependency; colours from the validated reference palette, dash patterns for identity). `/?view=lab`.
* **Results (real run `cmp_1cbe9f734e75a1ac817d`):** NORMAL 7.323 t/ha, DROUGHT 3.493 (-52.3 %), EXCESS WATER 7.389 (+0.9 %); identical to Day 4 (same result hashes). Table: `docs/evidence/day08/scenario_summary.json`.
* **Tests:** final gate `scripts/test-all.ps1` PASS 15/15, exit 0: backend 629, Vitest 313, Playwright 56 (software + hardware). Details: VALIDATION_REPORT Day 8.
* **Mutation:** 58 mutants. Run 1: 56/58; survivors fixed with two new tests (each verified to kill its mutant; files restored byte-identical). Run 2 (full suite on the final tree, after the fix): 58/58 caught, 0 survivors; baseline 616 passed; all 20 mutated source files byte-identical afterwards; 0 hash mismatches against the pre-run snapshot.
* **Performance:** scenario switch median 26.6 ms (hardware) / 344 ms (software) = about two frames; one canvas; no optimisation (`docs/visualization/lab_performance.md`). Note: the hardware run holds the display rate (60 fps this session); the earlier uncapped profile measured a median of 550 fps for the same scene.
* **Defects found and fixed:** stale-hover chart click (only the real-browser test could see it), native constraint validation hiding the form's message, the farm performance test overwriting Day 7 evidence (Day 7 files restored from Git; the test now writes to `day08`).
* **Not done / limits:** no comparison with observations; potential-level uncalibrated yields; no waterlogging response (excess water cannot lose yield; flood damage neither simulated nor claimed); economics are illustrative placeholders; FAO 7.3 cross-check blocked; OSPy licence unresolved; one machine, one GPU, Chromium only; the dev servers I started earlier (API 8000 and 8010, Vite 5173 and 5174) are still running and were not terminated (a request to stop a process was denied earlier); the gate uses its own API port 8765.


---

## Day 9 - 2026-11-09 - Smart Farm Decision Lab (gate G8)

**Part A - previous-milestone re-audit** (`docs/status/previous_milestone_audit.md` section 6): tree clean at `ac18429`; Days 1-7 evidence 54/54 hashes OK; Day 8 evidence 15/15 OK,
gate 15/15, mutation 58/58; a fresh backend run on the untouched HEAD gave 629 passed. **G4 remains BLOCKED BY EXTERNAL DEPENDENCY:** the user again reported FAO's agreement,
but `docs/validation/permission/` still does not exist and no FAO text is in the repository, so the scope could not be read; nothing was downloaded or executed. G6 APPROVED/PASSED, G7 PASSED.

**Part B - implementation.**
* **Task 1:** installed AquaCrop-OSPy irrigation source read and probed (`docs/decision/irrigation_capabilities.md`). Supported in the lab: rainfed (0), threshold (1), schedule (3).
  Key fact: threshold irrigation never maintains ponding.
* **Backend `ricetwin/decision/`:** `models.py` (contracts), `strategies.py` (mapping, bounded grid), `optimizer.py` (budget accounting, feasibility, selection, Pareto),
  `service.py` (orchestration through `SimulationService.run_prepared`, independent weather check, content cache), `exports.py` (5 downloads), `capabilities.py` (methods,
  3 challenges); `api/decisions.py` (4 endpoints). Shared economics gained an optional per-mm water cost. `crop_engine/` unchanged.
* **Front end `src/decision/`:** the nine requested components + `DecisionLab`, `DecisionExports`, `useDecisionRun`, `decisionData`; `api/decisions.ts`; `/?view=decision`.
  The existing FarmScene shows the active strategy (inflow marker + HUD on irrigation days; timeline ticks).
* **Results (`decision_summary.json`):** DROUGHT reference 7.403 t/ha with 198 mm. Challenge A -> threshold 30 %: 100 mm, 98.3 %. Challenge B (100 mm) -> threshold 50 %, 15 mm events:
  100 mm, 99.7 %. Challenge C (85 %) -> threshold 10 %: 50 mm, 85.5 % (highest estimated profit: threshold 40 %, 120 mm). NORMAL weather -> rainfed (98.9 % of the reference).
* **Tests:** gate 16/16 PASS on the second attempt (attempt 1 failed one SwiftShader test that read the water mesh one frame early - test fixed, evidence kept);
  backend 683 (54 new), Vitest 351 (38 new), Playwright 64 (8 new). Mutation 81 mutants: run 1 80/81 (gap fixed), run 2 81/81.
* **Changed earlier tests (not weakened):** the schema-export count 5 -> 8 (plus the three names asserted); Day 7/8 performance tests write to `day09/`.
* **Process:** dev servers for the visual check started and stopped by me; mutation runs, evidence generation and the gate never overlapped. In dev mode React StrictMode logs
  "synchronously unmount a root" (same on the untouched Day 8 lab); the production-build browser tests record no console errors.
* **Not done / limits:** see VALIDATION_REPORT Day 9. G4 still blocked; OSPy licence unresolved; one machine.

---

## Day 10 - 2026-11-09 - Calibration and validation foundation (gate G9) - **IN PROGRESS (saved, gate not yet passed)**

Saved at the user's request (CPU at 99 %); NOT a release. Done: Part A re-audit (`docs/status/previous_milestone_audit.md` section 7; G4 still BLOCKED BY PERMISSION,
G8 PASSED); official sources researched, downloaded with TLS verification and hashed (`data/reference/cambodia_agriculture/SOURCES.json`, originals git-ignored);
`backend/src/ricetwin/calibration/` (sources, xlsx, units, classify, geography, ingest, comparability, observations, split, metrics, sensitivity); processed CAS rice
statistics + quality report + comparability assessment; blank observation template; sensitivity evidence (`docs/evidence/day10/`); 6 calibration documents;
backend 722 passed; mutation 105/105 caught.
Gate attempts: 1 failed (one SwiftShader cold-start timeout in a Day 6 test; 30/30 on re-run); 2 failed (Day 9 decision test on SwiftShader: diagnosed as the old
headless shell issuing NO requestAnimationFrame callbacks without input; fixed in the test with a documented 1-pixel mouse nudge over the header, 8/8 on both renderers);
3 interrupted by the user. **To finish:** run `scripts/test-all.ps1` (all 18 steps), add the VALIDATION_REPORT Day 10 section and the day10 evidence hash manifest, then
commit "feat(science): add Cambodian crop calibration and validation foundation". Calibration status remains PROVISIONAL - NOT LOCALLY CALIBRATED.

### Day 10 continuation - 2026-11-28 - project recovery and the G9 gate (G9 NOT PASSED)

**Recovery.** The local project folder had been deleted. The repository was cloned from `https://github.com/THYCHANTHA/Mekong-RiceTwin.git` into `D:\Mekong-RiceTwin`
(an empty folder, nothing overwritten). The remote holds a single branch, `wip/day10-g9-calibration-foundation` (HEAD `5839ac0`, parent `08bf740` = G8); no `main`, no tags.
`backend/.venv` was recreated from `requirements.lock` (pip check OK, lock equals the environment) and `frontend/node_modules` with `npm ci` (0 vulnerabilities).
Fresh baseline on the untouched clone: backend 722 passed, Vitest 351, typecheck and build OK; the two source/ingestion `--check` steps failed because the git-ignored
originals were lost with the folder.

**Source restoration.** The 8 NIS originals listed in `SOURCES.json` were downloaded from their recorded URLs (`curl --proto =https`, certificate verification on) into a
staging folder outside the repository, hashed there, and copied into `data/reference/cambodia_agriculture/raw/` only after all 8 matched the registered SHA-256 and size
(8/8, byte-identical publications). No expected hash or register entry was changed. `raw/` remains git-ignored (`git check-ignore` verified); no original is committed.
`register_cambodia_sources.py --check` and `ingest_cambodia_agriculture.py --check`: True.

**Browser.** Playwright 1.65.0 requires Chromium and Chrome Headless Shell revision 1254 (158.0.8127.18); installed with `npx playwright install chromium` (exit 0),
both executables present. No browser version changed.

**Gate attempts after recovery** (all logs in `docs/evidence/day10/`):
* attempt 4: 17/18 steps passed; Playwright 62 passed / 2 failed: (a) `[chromium-gpu]` the first launch of the new Chromium was blocked by Windows Application
  Control (exit 0xC0E90002), later launches fine; (b) `[chromium-swiftshader]` farm page unresponsive for 15 s.
* attempt 5: 17/18; Playwright 63 passed / 1 failed: `[chromium-swiftshader]` decision test, water mesh still at the previous run's height after 15 s.
* diagnosis (`docs/evidence/day10/swiftshader_stall_diagnosis.md`): the page was not wrong but frozen for 31-46 s; CPU profiles showed no JavaScript; Chrome traces
  showed a 36 s GPU-process task (`BeginAccessImages` in `FinishPaintRenderPass`) and the renderer blocked in a synchronous command-buffer wait; the console showed
  "GPU stall due to ReadPixels" although the application never reads pixels. Controlled runs (3 each): default trace 2 failed; screencast off 3 failed; **DOM
  snapshots off 3 passed**; tracing off 3 passed. Cause: the Playwright trace snapshotter reading the WebGL canvas back on the software renderer.
  Two hypotheses were tested and refuted on the way ("old headless shell only"; "trace screencast").
* fix: `frontend/playwright.config.ts` `trace: { mode: 'retain-on-failure', snapshots: false }`. No assertion, timeout, retry count, browser or application code changed.
* attempt 6: **PASS (all 18 steps, exit 0)** - backend 722 passed (1 deselected: the live network test, by design), Vitest 351, Playwright 64 passed / 0 failed / 0 skipped on both renderers (`test-all_gate6_passed_after_trace_fix.txt`).
* attempt 7 (final verification after the documentation): **FAIL** - 17/18; Playwright 63 passed / 1 failed: `[chromium-swiftshader]` first farm test. This disproved my
  earlier assumption that the farm-test stalls were the same mechanism. Second diagnosis: the failure needs the decision PERFORMANCE test immediately before it
  (perf test then farm test fails; light decision test then farm test passes) and persists with `--trace=off`; a traced probe showed the new page blocked 23.6 s in
  `EstablishGpuChannelSync` while the GPU process's main thread was still busy with work left from the previous test. Not fixed: the remedies change what the gate
  tests and need the owner's decision (`swiftshader_stall_diagnosis.md` section 5).

**Mutation suite:** not re-run (no source file it mutates changed since its 105/105 run on 2026-11-09; the only changes are the Playwright trace setting and documents).

**G9 verdict: NOT PASSED.** All G9-specific checks pass (source register and ingestion reproducible from verified originals, comparability, observation contract, split,
metrics, sensitivity, 105/105 mutation) and the full 18-step gate passed once (attempt 6), but the required final verification run failed in the software-renderer browser
step (mechanism B above). The `feat(science): add Cambodian crop calibration and validation foundation` commit was therefore NOT made. G9 is in any case a calibration and
validation FOUNDATION: even when passed it does not calibrate or validate the model.

**Scientific status unchanged:** PROVISIONAL - NOT LOCALLY CALIBRATED. No field observation exists; CAS/census/USDA figures are aggregate all-season statistics used only for
plausibility screening (the simulated baseline is 2.1-2.7x the official non-aromatic yields); no crop parameter was changed; fertilizer (nutrient) stress and waterlogging
are not modelled; synthetic data stay labelled; G4 (FAO 7.3) remains BLOCKED (no written permission in `docs/validation/permission/`); OSPy licence unresolved.

**Open items:** Chromium's ~36 s readback stall itself was not investigated further; whether a person using a software-rendered browser (without Playwright tracing) sees
similar stalls is untested; Application Control may block other newly downloaded executables on first launch.

**Evidence-manifest check after the recovery (2026-11-28):** `docs/status/evidence_hashes_days01-07.txt` 53/54 OK; Day 8 and Day 9 manifests OK; frozen weather `MANIFEST.sha256` OK;
new `docs/evidence/day10/evidence_hashes.txt` (18 files) verifies. The one mismatch is `docs/evidence/day01/fao_repo_inspection.txt`: the fresh checkout equals the committed
blob, which has not changed since its only commit `be9f7a4` (`git log` shows one commit), but differs from the hash recorded on Day 8 (`74653f7c...`). LF, CRLF and
byte-order-mark variants of the committed bytes do not reproduce the recorded hash, so the Day 8 manifest hashed the old machine's working copy, which evidently differed in
bytes from what was committed (probably line endings: the file was committed before `.gitattributes` existed). The recorded content is what Git holds; the old manifest
line was not edited.

---

## Day 11 - 2026-11-28 - Multi-year and planting-date robustness (SCI-9, SCI-10)

* **Inspection:** `POST /api/simulations` already accepted any planting date inside the frozen 2019-2023 POWER dataset (300-day window, >= 200 days required), and the
  engine offers PaddyRice (calendar) and PaddyRiceGDD (thermal time); but no multi-year or planting-date sweep existed and SCI-9 / SCI-10 were open.
* **Implemented (smallest useful change, backend only):** `backend/src/ricetwin/robustness/sweep.py` (cells run through the existing API service path; NOT_RUN instead of
  extrapolation; QA flags from the dataset's own quality report; statistics; paired drought effects; reproducible report hash), `backend/scripts/run_robustness.py
  [--check]`, 16 tests, 6 mutants, gate step 19, `docs/robustness/ROBUSTNESS_METHOD.md`, generated `ROBUSTNESS_RESULTS.md`, evidence `docs/evidence/day11/`.
  No engine, contract, API or frontend code changed; no parameter changed; no new dependency.
* **Results:** 120 cells, 108 executed, 12 not run, 12 QA-flagged (VALIDATION_REPORT D11-1..D11-9).
* **Hypotheses checked on the way:** (1) "the 2021-06-15 baseline differs from other 2021 dates because of its shorter weather window" - **refuted** (five window ends give
  identical daily results; the difference is water stress: 91 of 104 days ponded); (2) "the year-to-year rise is CO2" - **confirmed** on the raw engine with constant CO2.
* **Important limitation found:** with ponding, weather affects yield only through water stress; real weather variability (radiation, temperature) is not expressed in
  unstressed yields of this engine configuration. Documented in ROBUSTNESS_METHOD.md section 3 and as a report statement; worth recording in the UI limitations later.
* **Tests:** backend `pytest -q` 738 passed, 1 deselected; compileall; `run_robustness.py --check` True; schema/recorded-data checks True; scoped mutation 6/6.
  **Not run:** the full browser gate (would rewrite committed Day 10 browser evidence; its software-renderer step is still intermittent), the full 111-mutant suite.
* **G9 remains NOT PASSED** (Day 10); this work does not depend on it.

### Day 11 addendum - engine review and data gap G-8 (Mission C)

* **Review (read, not changed):** `crop_engine/water_balance.py` (combined soil + ponded storage; infiltration internal, not double-counted; irrigation entering the field
  net of efficiency; tolerance 1e-9 mm justified against observed 3e-13 mm), `crop_engine/derive.py` (phenology milestones, excess-water indicators kept out of yield),
  the engine's season termination (`check_if_model_is_finished`, `run_single_timestep`, `canopy_cover`). No defect found; closure holds in all 108 robustness cells.
* **G-8 resolved (DATA_GAP_REGISTER):** with MaturityCD 110 and SenescenceCD unchanged the canopy declines to zero on day 105, the engine declares `crop_dead` and
  harvests; the harvest index was already HI0 at day 101, so the yield is unchanged. MaturityCD 101 truncates yield formation (HI 0.416, 7.08 t/ha). 3 tests in
  `tests/scientific/test_engine_season_termination.py`; CALIBRATION_PROTOCOL now says maturity must be calibrated jointly with senescence / canopy decline.
* No engine parameter, contract or code changed. Backend `pytest -q`: 741 passed, 1 deselected.

### Day 11 addendum - documentation and release-readiness audit (Missions G and H)

* New: root `README.md` (purpose, capabilities with status, architecture, layout, installation, running, testing, reproducibility, limitations, attribution, licence
  status), `docs/USER_GUIDE.md` (3D farm, Scenario Lab, Decision Lab: what each control does and what each visual element means), `docs/LIMITATIONS.md` (all scientific
  limitations on one page with the evidence for each), `docs/status/RELEASE_READINESS.md` (checklist; verdict NOT READY for public release), docs index updated.
* Verified before documenting: `npm run dev` with the Vite proxy (never tested since Day 2): API on 8000 and Vite on 5173 started, `/api/health` 200 and a synthetic
  `POST /api/simulations` 200 through the proxy, `index.html` served; both servers (and their child processes) stopped afterwards, ports free.
  Links and file references in the new documents resolved by a script (only the `dayNN` placeholder pattern is not a file).
* Audit commands: `git grep` for credential patterns (none), `git status --ignored` (NIS originals, venv, caches ignored; nothing generated is tracked by mistake),
  largest tracked files (<= 616 kB), version strings (not aligned), bundle size (1.50 MB single chunk). No screenshots exist in the repository and none were made.
* No code changed.

---

## Day 12 - 2026-11-28 - Daily crop and paddy-water twin (product sprint)

**Priority change (user, 2026-11-28):** 80 % build / 20 % verify; intermittent browser failures are documented and deferred unless they block a feature.
**G9 (practical closure):** the NIS originals were already restored and verified (8/8); Day 10 documentation, evidence manifest and gate logs are complete; gate
attempt 6 passed all 18 steps, the final verification (attempt 7) failed on the software-renderer stall (mechanism B). **G9 stays NOT PASSED** and is recorded as
an open release blocker (`docs/status/RELEASE_READINESS.md`); development continues.

* Committed the reviewed Scenario Lab notice (weather acts on yield only through water stress): `5cbbdab`.
* **Built:** crop-development and paddy-water panels under the 3D farm (`frontend/src/twin/`), sharing the selected day with the scene and timeline; charts select
  the day for the whole page. Contract fields only; water accounting = backend equation with the engine residual shown; water stress = Tr / potential Tr; no
  irrigation requirement invented. Details: `docs/evidence/day12/IMPLEMENTATION_NOTES.md`, `FEATURES.md`. Commit `fede17c`.
* **Verified:** typecheck; build; Vitest 368/368 (full, repeated); new unit/component tests 17; Playwright GPU twin + farm + simulation 18/18; screenshots of the
  working page (`docs/evidence/day12/screenshots/`). Not run: full gate, software-renderer project, backend tests (no backend change).
* **Open:** intermittent Vitest setup failure (every file fails before any test; passes on re-run; cause unknown, caches ruled in and out without a conclusion);
  mechanism B (Day 10). The Scenario and Decision Labs do not show the daily twin yet.


---

## Day 13 - 2026-11-28 - Scenario intelligence and agricultural overview (product sprint)

* **Inspection:** `POST /api/comparisons` already accepted planting date, crop and scenarios and returns results, metrics and economics; the Lab UI only sent
  `{}`. No backend change was needed. The endpoint has no irrigation input, so the Lab states "rainfed" instead of offering a control.
* **Built** (commit `201a164`): Scenario Lab settings (planting date, PaddyRice / PaddyRiceGDD, scenarios; minimal request, re-run only on change, invalid dates
  blocked); keep-and-compare up to 4 runs (server metrics + transpiration achieved, differences, crop-age-aligned charts, factual explanation incl. planting-year
  CO2 effect); the Day 12 daily twin of the active scenario inside the Lab; the agricultural overview `/?view=overview` (crop, weather, water, production,
  illustrative economics; every figure with its source). Details: `docs/evidence/day13/`.
* **Root cause found and fixed** (commit `8ab963e`): the "intermittent" Vitest setup failure since Day 11 depends on the case of the Windows drive letter in the
  working directory (`d:/` fails 2/2, `D:/` passes 2/2); `npm test` now starts Vitest from an upper-case path. Earlier cache hypotheses were refuted.
* **Verified:** typecheck; build (1.54 MB); Vitest 383/383; Day 13 unit/component tests 15; Playwright GPU lab + day13 + twin + farm 22/22 (real engine; values
  equal independent API calls); screenshots of the working interface. Not run: full gate, software-renderer project, backend tests (no backend change).
* **Open:** G9 NOT PASSED (mechanism B); kept runs are not persisted across reloads; the overview has no economics editor; crop parameters are not adjustable
  (default, uncalibrated; only the two engine crop files are offered).


---

## Day 14 - 2026-11-28 - 3D farm realism pass (product sprint)

* **Inspection:** instanced rice hills (one draw call per plot), four procedural hill shapes by derived stage, plant scale from canopy cover, flat brown soil,
  flat water plane, no shadows; only water height, stage, size and a few indicators reached the scene; soil and leaves ignored the simulated water state.
  Plots were already keyboard-selectable (P1-P6 buttons).
* **Built** (commit `695080c`): richer hills (gradients, twisted blades, culms, panicles with grains; <= 148 triangles per hill, inside the Day 6 budget), soil
  beds whose colour follows simulated soil water and dry-season cracks without standing water, water-stress leaf tint (1 - Tr/Tr,potential), decorative
  ripples, low-sun shadows on hardware renderers only, test-hook probes. Mappings: `docs/visualization/visualization_mapping.md` (Day 14 section).
* **Verified:** realismMapping 8 tests (real run: the season's driest day = wetness 0 and full cracks; ponded days = wet, no cracks; tiny soil-water range = wet);
  e2e `realism.spec` (material values equal the mapping of independent API data on three days; shadows on GPU, off on SwiftShader); Vitest 391/391; Playwright
  GPU all specs 36/36; SwiftShader realism + farm 11/11; typecheck; build.
* **Performance** (`e2e/farm.spec` PERFORMANCE, Intel Iris Xe): 143.7 / 144.1 fps before and after (display-capped, so remaining headroom is not measured);
  draw calls 89 -> 103; triangles 114,443 -> 350,162. SwiftShader 5.97 / 7.7 -> 5.35 / 6.97 fps (about -10 %). Files in `docs/evidence/day14/`.
* **Limits:** plant shapes stay a drawing convention (not cultivar morphology); cracks and ripples are decorative patterns; the soil mapping is relative to each
  season's own range (not an absolute moisture scale); shadows absent on software renderers. G9 still NOT PASSED.


---

## Day 15 - 2026-11-28 - Decision Lab summary and tablet layouts (product sprint)

* **Inspection:** the optimization report already carries the server's explanation, the full-irrigation baseline, the NORMAL reference (a different weather
  scenario) and, in every search, a rainfed candidate under the SAME weather; the explanation was shown only inside the candidate section.
* **Built** (commit `908e8a1`): `decision/DecisionSummary.tsx` + `decisionTradeoffs.ts` (water saved vs full irrigation in mm, % and m3/ha; yield kept;
  gain over the same-weather rainfed candidate; extra grain per m3 of irrigation; illustrative profit differences; irrigation calendar with derived stage;
  the server explanation moved here); the daily twin of the strategy shown in the farm; tablet CSS (below 820 px the farm layouts grow with their content,
  compact overlays). Recorded Challenge A example: 98 mm (49 %) saved for 98.3 % of the reference yield; +3.79 t/ha over rainfed for 100 mm = 3.79 kg/m3.
* **Defect found by looking at tablet screenshots:** in portrait the stacked side panel (date, selected day, plots, provenance) was clipped inside a
  fixed-height row. Fixed. The first version of the new clipping check did not detect it (verified by running it against the old CSS); it was rewritten to
  detect any nested clipping container and now fails without the fix (`aside.side hides 808 px`) and passes with it.
* **Verified:** day15.test 5 tests; Vitest 396/396; e2e `tablet.spec` (2 viewports x 4 views, real engine); Playwright GPU all specs 38/38; typecheck; build.
  Not run: full gate, software-renderer project, backend tests (no backend change).
* **Limits:** tablet tested in desktop Chromium with tablet viewports (no touch device, no Safari/iPadOS); trade-offs are model differences under one
  weather scenario; G9 still NOT PASSED.


---

## Day 16 - 2026-11-28 - Accessibility and code-splitting (product sprint)

* **Code-splitting** (commit `6d16e00`): lazy views in `App.tsx`; the 3D scene split into an eager `FarmScene` wrapper (WebGL check, error boundary, loading
  message stay synchronous) and a lazy `FarmCanvas` with all three.js code. Measured in the browser (`e2e/bundle.spec`, fresh context, uncompressed JS):
  overview 365 kB (was 1,556 kB; no three.js), Scenario Lab 415 kB and Decision Lab 525 kB before a run, 3D farm 1,309 kB. A named vendor chunk
  (`advancedChunks`) was tried and **reverted**: it moved React into the three.js chunk, so every page would have downloaded three.js again.
* **Accessibility** (WCAG 2.2, existing toolchain; `@axe-core/playwright` NOT added - new dependency, owner approval pending): contrast audit as a test
  (`a11y/contrast.test.ts`, light + dark, text 4.5:1, chart graphics 3:1). Failures found and fixed: EXCESS WATER line 2.8:1 (now `#15966a`), ripening line
  1.9:1 (new `--ripening-line` `#946f0e`; the first choice `#a07a12` failed the 4.5:1 text check and was darkened), dark-theme error text 2.7:1 and pressed-button
  text 2.2:1. Skip link, `<h1>`, focus outlines, keyboard-operable charts (`a11y/chartKeys.ts`), slider `aria-valuetext`, a text description of the 3D view
  (`sceneDescription`), reduced motion (`a11y/motion.ts`: sway, ripples, mist, idle figures).
* **Verified:** contrast 38 + a11y 6 unit tests; e2e `a11y.spec` (Tab to skip link, Enter to main, chart arrow keys and End move the 3D farm's day, description
  and slider text follow) and `bundle.spec`; Vitest 440/440; Playwright GPU all specs 40/40; SwiftShader farm, webgl, realism, a11y 14/14; typecheck; build.
* **Limits:** no automated axe audit; no session with a real screen reader; the three.js chunk is still 934 kB (only on 3D views); G9 still NOT PASSED.


---

## Day 17 - 2026-11-28 - Reproducible demo, guided product tour, fresh-clone verification (product sprint)

* **One-command demo** (commit `0b4b653`): `scripts\start-demo.ps1` checks Node.js 24.11+, Python 3.12 in `backend\.venv` (and imports the API), the frontend
  packages (`-Install` creates what is missing from the lock files), refuses busy ports and a demo that is still running, starts uvicorn and Vite (or
  `-Production`: build + `vite preview`) in the background with logs in `.demo\`, waits for API health, page, `/api` forwarding and the data sources, and opens
  the guided tour. On failure it prints the log tail and stops what it started. `stop-demo.ps1` stops only the recorded processes (start time checked).
  **Found and fixed:** the first version (`Start-Process` with redirection) never returned to a caller reading its output through a pipe, because the servers
  inherited the pipe handle; the services are now started through `cmd.exe` with `UseShellExecute` (no handle inheritance). Returns 4.7 s after start.
* **Guided tour** (commits `0b4b653`, `081e1c4`): 21 steps (Overview 7, 3D farm 5, Scenario Lab 5, Decision Lab 4); the step lives in the address (`tour=<n>`);
  each step highlights and scrolls to a real `data-testid` element; optional actions operate the real controls (run the engine on the farm, run the scenarios,
  keep a run + plant 2021-07-15 + run + keep, run the decision evaluation); tags SYNTHETIC / PROVISIONAL / ILLUSTRATIVE / REAL WEATHER / DECORATIVE; no numbers
  in the tour text (unit-tested); keyboard: focus on the step title, Tab between buttons, Escape leaves. The tour first cost every page about 18 kB in the entry
  chunk; it is now lazy-loaded only when `tour=` is in the address (entry 226.55 kB, tour 17.69 kB).
* **Fresh clone** (`docs/evidence/day17/FRESH_CLONE.md`): local clone of `0b4b653` in `D:\rt-fresh`, `PIP_NO_CACHE_DIR=1` and an empty npm cache; `start-demo.ps1
  -Install -Production` exit 0 in 135.4 s; `pip freeze` equals `requirements.lock` (38/38); `POST /api/simulations` (local scientific, normal) returned the
  committed recorded `simulation_id` and `result_sha256`; all views and the tour in Chromium with no console errors (12/12); backend 741 passed, 1 deselected;
  git tree clean afterwards; re-verified after `git pull` to `081e1c4`. Shared and not re-tested: Python, Node.js, Playwright browsers; no second machine.
* **Deployment preparation** (nothing deployed): `docs/deployment/DEPLOYMENT_READINESS.md`, `.env.example`. New finding recorded: a reverse proxy on the same
  machine would make every visitor look like a loopback client, so `require_local_client` is not access control in such a deployment.
* **Verified:** tour unit 12; Vitest 452/452; typecheck; build; e2e `tour.spec` GPU 2/2 and SwiftShader 2/2 (once); `tablet`, `a11y`, `bundle` GPU 4/4.
  **Not run:** full gate (G9 still open), other browser specs, backend tests in the working copy (no backend change), mutation checks, the browser-opening and
  `-Wait` modes of the start script, a real screen reader.


---

## Day 18 - 2026-11-28 - CI, presenter mode, accessibility automation, security, second-machine readiness (product sprint)

* **Security** (commit `ba72e26`): the Day 17 weakness (a same-machine reverse proxy made every visitor "local") is fixed by `ricetwin.api.access`: an engine
  request is local only with a loopback peer, no forwarding header, a local Host, a local or absent Origin/Referer (not cross-site) and, when configured, the
  per-run token (`RICETWIN_ACCESS_TOKEN`, added by the Vite proxy; created by `start-demo.ps1` and Playwright). `RICETWIN_DEPLOYMENT_MODE=server` switches
  engine runs off and hides the API docs; the remote opt-in now requires the token; unsafe configuration stops the API. Security headers; JSON 500 without
  internals. Tests: `test_access_policy.py`; one existing test tightened (remote opt-in); backend 766 passed; mutations: access 8/8, api 11/11, app 1/1,
  local-only 3/3. End to end in the real demo: app 200, direct 403 `TOKEN_REQUIRED`, foreign Origin 403. Observation: uvicorn's default proxy-header
  handling rewrites the peer, so a forwarded request is refused as `NOT_LOOPBACK` (still refused).
* **Accessibility automation** (commit `33182f1`): `@axe-core/playwright` 4.14.1 (dev-only, approved); `e2e/axe.spec.ts` over the four views and the tour in
  both themes with real results; 5 real findings fixed (dark-theme link colour, selected-row tag contrast, "Previous day" name, SVG bars without role);
  0 violations. axe "incomplete": colour contrast of SVG chart text (reasons recorded; manual review open). My first explanation (WebGL canvas) was wrong
  and was corrected.
* **Presenter mode** (commit `255612c`): 5-minute (10 steps) and 10-minute (16 steps) scripts over ten talk sections, speaker notes for both audiences, timer,
  clicker keys, `-Present 5|10`; every quoted number recomputed from the recorded API data by a unit test; `e2e/presenter.spec.ts`;
  `docs/evidence/day18/PRESENTER_SCRIPT.md`.
* **CI** (commit `dddcdfd`): `.github/workflows/ci.yml` (backend, frontend; manual non-blocking browser job), `scripts/check_secrets.py`,
  `scripts/ci_local.py`; local replay of both blocking jobs from the workflow file in the temporary clone at `dddcdfd` (no local changes; Day 17 venv reused, node_modules reinstalled by npm ci): **PASSED** (18/18 steps). Not run on GitHub (nothing pushed). Skips and reasons: `docs/ci/CI.md`.
* **Second-machine readiness**: `scripts/check-setup.ps1` (19 checks, READY here with 1 warning: Smart App Control on) and `docs/SETUP_WINDOWS.md`.
  **No second computer was available.**
* **Verified:** backend 766; Vitest 471 (one load-sensitive failure in `decisionLab.test.tsx` while a mutation run used the CPU; passed alone and in the
  next full run); Playwright GPU 17/17 (axe 10, presenter, tour 2, keyboard, tablet 2, bundle). **Not run:** the workflow on GitHub, the full gate and
  SwiftShader suites (G9), the full mutation run, a second computer, a real screen reader or clicker.
* **Process notes:** deleting the ignored folders of the temporary clone (`git clean -fdX` in `D:\rt-fresh`) was refused by the permission system, so the
  CI replay reused that clone's Day 17 virtual environment (lock equality verified by the workflow) while `npm ci` reinstalled `node_modules`. A command once
  resolved a relative path against `frontend\` and created an empty untracked `frontend\scripts\start-demo.ps1`, removed at once.


---

## Day 19 - 2026-11-28 - Release-candidate preparation (product sprint)

* **Version** (commit `387042b`): one project version, **0.9.0**, in `VERSION` and copied by `scripts/version.py` into pyproject, `ricetwin.__version__`
  (FastAPI version and a new `/api/health` field `version`; header shows it), package.json and package-lock.json; `--check` in CI. Interface versions stay
  separate (`docs/release/VERSIONING.md`). Two exact health-contract tests updated to the new exact shape.
* **CHANGELOG.md**, **THIRD_PARTY_NOTICES.md** (generated: 38 Python pins with licences from package metadata, 66 npm packages in the app tree, 140 npm dev
  tools; AquaCrop-OSPy licence question flagged; `webgl-constants` declares no licence), **release checklist** (`docs/release/RELEASE_CHECKLIST.md`) and
  `scripts/release_check.py` (version, notices, all 16 evidence manifests with the documented Day 1 mismatch as KNOWN, secrets, restricted files,
  documents, git; owner blockers from the checklist). CI now runs the release check in machine-only mode instead of the separate secret scan.
* **Chart-text contrast** (commit `23b2414`): measured directly in the browser where axe was "incomplete": 0 failures in 702 measurements (lowest 5.75:1
  light, 6.82:1 dark); a control with pale text fails as expected. Checklist item 8 resolved.
* **Presenter rehearsal check** (commit `8199f21`): notes must fit each step's time at 130 words per minute; the 5-minute script was over at the introduction
  (36 s / 30) and the 3D step (34 / 30) and was rebalanced (291 s). Living copy `docs/PRESENTER_SCRIPT.md`. Gate script header lists its 19 steps;
  pyproject description fixed.
* **Verified:** backend 782 passed (1 deselected); Vitest 474; typecheck; build; Playwright GPU: chart-text 9/9, tablet, webgl, axe, keyboard 15/15;
  CI replay in the temporary clone at `ceb1d9c`: PASSED (18/18 steps); release check: all machine checks PASS, verdict NOT READY FOR RELEASE (8 owner blockers).
  **Not run:** the workflow on GitHub, the full gate and SwiftShader suites (G9), mutation checks (no engine or API logic changed), a second computer.
* **CI replay:** attempt 1 at `8199f21` failed 17/18 (a Vitest component test timed out at the 5 s default while a browser run shared the CPU;
  1.97 s idle); `testTimeout` raised to 15 s (commit `ceb1d9c`, no assertion changed); attempt 2 passed 18/18.
* **Slip:** `npx tsx --version` fetched `tsx` into npm's cache (not a project dependency, not used further).
* **Addendum (after the evidence commit):** `scripts/release_check.py --machine-only` (the mode CI uses) printed `RELEASE CHECK: READY` because it skips the owner blockers; it now prints `MACHINE CHECKS PASSED (owner blockers not evaluated ...)` and a test forbids `READY` in that mode. Backend release-tooling tests 17/17.

---

## Day 20 - 2026-11-28 - Owner decisions, G9, hand-over (final sprint)

* **Owner decisions** (asked at the start): G9 remedy "own browser per test"; push the WIP branch (no `main`, no tag, no force-push); licence MIT.
* **Licence** (commit `2dd3ba3`): `LICENSE` (MIT), `license` fields in pyproject and package.json (+ lock), README, notices regenerated; checklist item 1
  resolved; `LICENSE` required by the release check.
* **G9 remedy** (commit `3ddce90`): `frontend/e2e/fixtures.ts` gives every software-renderer test its own browser; all specs import from it. The first
  version did not await the browser's exit and the reproduction still failed 1 test (the heavy browser was still shutting down); with the awaited close the
  reproduction passed 14/14 twice (shared browser: 2 failures, as on Day 10). Tests, assertions, timeouts and retries unchanged.
* **Full gate after the remedy: PASS at the first attempt** (19/19 steps; backend 783, Vitest 474, Playwright 124/124 on both renderers). **G9 passed.**
* **Push**: `5839ac0..3ddce90`. GitHub reported `startup_failure` for the push run and a manual run; the owner read the reason on the run page: "recent
  account payments have failed or your spending limit needs to be increased" (Billing & plans). The workflow itself was never evaluated. No deployment,
  status or environment was created (checked through the API); check suites of other GitHub apps on the account (Vercel, Render, Cursor, Claude) were queued.
* **Hand-over**: `docs/HANDOVER.md`; README and `docs/README.md` link it; CHANGELOG `[Unreleased]`.
* **Owner request (end of day)**: make the 3D farm look like the owner's reference photos and video, with people working. Decisions: CC0 assets allowed,
  midday sky, work after the gate. The references are used only as visual reference (third-party material); candidate CC0 assets identified.
* **Not run:** full mutation run (no engine/API logic changed), a second computer, the workflow on GitHub.

---

## Day 20 (evening) - 2026-11-28 - 3D farm realism with CC0 assets (owner's request)

* **Request:** make the farm look like the owner's reference photos and video of Cambodian rice fields, with people working. **Decisions (asked):** CC0
  assets; midday sky; after the Day 20 gate. The references are third-party material and were used only as visual reference.
* **Built** (commit `445c123`): CC0 photo sky + HDR lighting (Poly Haven), CC0 mud / crack / grass textures (Poly Haven), decorative paddies to the horizon,
  merged grass bunds, a canopy layer whose opacity is the simulated canopy cover, CC0 animated mannequins (Quaternius) dressed in a shader with checked shirts
  and hats, activity by season (`activityFor`: transplanting, weeding, inspecting, harvesting in the last 10 days with sheaves and a carrier), a code-drawn
  hand tractor at the seedling stage, clustered tree crowns. Code-drawn fallbacks for every asset. Sources: `frontend/public/assets/cc0/SOURCES.md`.
* **Behaviour change, tested:** workers harvest bent over at the end of the season (were upright). GPU draw calls 75-90 (were 103; budget 120).
* **Checked before the commit:** typecheck, Vitest 476, build, Playwright 3D specs 36/36 on both renderers, backend 783, secret scan, notices.
* **Mistake caught on Day 21:** the screenshots for the owner's post showed the synthetic demonstration season with its notice cropped out; they were
  replaced by screenshots of the real AquaCrop-OSPy run with the notice kept, and the post text was corrected.

---

## Day 21 - 2026-11-29 - Final day: full gate, final report, portfolio-ready documentation

* **Full gate on the realism code:** attempt 0 interrupted by the end of the session (41 browser tests passed); attempt 1 **FAIL 18/19** (one GPU browser
  test: "WebGL 2 is not available" after ~90 tests in one browser; next test passed); 3 isolated reproduction runs 45/45; a real leak found on the way
  (`webgl2Available()` kept one WebGL context per 3D-view mount) and fixed (`ab74c2c`), cause of attempt 1 not proven; attempt 2 **PASS 19/19**
  (backend 783, Vitest 476, Playwright 126/126). No test, assertion, timeout or retry was changed.
* **Version 0.10.0**, CHANGELOG; backend, Vitest and build re-run after the change.
* **Documents:** `docs/FINAL_REPORT.md`, `docs/CASE_STUDY.md`, README opening (screenshot, "Start here"), user guide 3D table, HANDOVER status (and a
  corrupted path repaired), PROJECT_PLAN, RELEASE_READINESS.
* **Honest images:** re-taken from the real AquaCrop-OSPy run with the source notice (`docs/evidence/day21/screens/`); a portfolio pack and a 28-second
  screen recording were prepared for the owner outside the repository.
* **Open (owner):** AquaCrop-OSPy licence question, G4 permission, CI billing, second computer, personal paths in old logs, public repository / `main` / tag.
* **Not run:** second computer, real screen reader, GitHub workflow, full mutation run.

---

## Day 21 (afternoon) - 2026-11-29 - Public deployment of the live model, prepared

* **Owner's request:** publish the app so that others can test and use it. **Decisions (asked):** live model on a server (not the pre-computed demo
  that was recommended); host Vercel. Vercel cannot run the model (long-lived Python process, long requests), so the model and the web app go to **Render**
  as one service; Vercel's limitation was explained.
* **Built:** `public` deployment mode (allowed host names, cross-site refusal, no token, docs hidden), cost limits (2 concurrent requests, 40 units per
  visitor per 10 minutes, 2000 units per UTC day, 64 KB bodies), static web app served by the API, `Dockerfile`, `.dockerignore`, `render.yaml`,
  `docs/deployment/DEPLOY_PUBLIC.md`. One existing test changed on purpose ("public" is now a valid mode); new test cases for its requirements.
* **Verified:** backend 809 passed (26 new); 5 injected bugs caught; the app run as the container runs it and used by a browser as a visitor: 10/10 checks
  (`docs/evidence/day21_public/`).
* **Not done:** the Render service itself (owner's account), the Docker build and Linux (no Docker here), the live smoke test.

* **Live (Day 21, evening):** https://mekong-ricetwin.onrender.com is up (Render free plan, Oregon). Repository made public at the owner's choice after a full-history check (no
  restricted files, keys or private e-mails). Settings added to the owner's dashboard-created service through Render's API; a duplicate service deleted.
  Live smoke test 10/10 (simulation 3.2 s, Scenario Lab 4.1 s, Decision Lab 61 s). Finding: Render passes a client-supplied X-Forwarded-For through;
  fixed by identifying visitors with CF-Connecting-IP (`docs/evidence/day21_live/`).

