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
