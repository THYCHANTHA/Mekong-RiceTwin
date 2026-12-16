# Mekong RiceTwin

A Cambodian rice-paddy digital twin that couples a daily crop-and-water simulation with an interactive 3D farm. It runs a real crop model
(AquaCrop-OSPy) on real gridded weather (NASA POWER) for a verified point in Prey Veng province. You can scrub through the season, compare
weather scenarios and test irrigation strategies, and every number on screen traces back to a hashed input.

![Updated 3D farm at ripening on 22 Sep 2021, driven by AquaCrop-OSPy. The scene is illustrative; the landscape and worker photographs are decorative.](docs/evidence/current/01_harvest_overview.jpg)

*Live capture from the AquaCrop-OSPy run. Decorative landscape photo by D. A. Mottl and worker photos by Marind, CC BY-SA 4.0 ([credits](frontend/public/assets/cambodia/SOURCES.md)).*

**Try it live: [mekong-ricetwin.onrender.com](https://mekong-ricetwin.onrender.com)** (free server: the first visit after a quiet period takes about a minute; a Decision Lab search
about a minute) · **Start here:** [case study](docs/CASE_STUDY.md) (one page: the question, what it does, how it was checked, what it is not) ·
[final report](docs/FINAL_REPORT.md) (gates, verification, open items) · [hand-over](docs/HANDOVER.md) (run, test, change) ·
original-release screenshots in [docs/evidence/day21/screens/](docs/evidence/day21/screens/) · [publishing the live demo](docs/deployment/DEPLOY_PUBLIC.md).

> **Scientific status: PROVISIONAL - NOT LOCALLY CALIBRATED.** The crop model uses its default paddy-rice parameters (from Los Baños, Philippines). It has not
> been calibrated or validated against Cambodian field measurements, because none exist in this project. Simulated yields are potential-level values, about
> 2x the official national averages. Read [Scientific limitations](docs/LIMITATIONS.md) before using any number.

## What it does

| Capability | Where | Status |
|---|---|---|
| Daily rice growth (canopy, biomass, harvest index, phenology) and paddy water balance (rain, ponding, runoff, percolation, evaporation, transpiration) | backend `crop_engine/` | engine output; the water balance closes independently to < 1e-9 mm per day |
| Weather pipeline: NASA POWER client, cache, quality checks, FAO-56 Penman-Monteith ETo | backend `weather/`, `eto/` | tested against the FAO-56 worked examples (within 0.05 mm/day) |
| Interactive 3D farm: one continuous paddy field across 6 selectable field-average inspection zones, about 1,700 instanced rice plants by growth stage, ponded water height from the model, soil wetness and cracks, canopy closure, canals, timeline, plot inspector | `/` | the six zones share one simulated result; surrounding Cambodian scenery and workers are illustrative, not georeferenced or modelled |
| Photographic Cambodian rice-field landscape and animated field workers with visible hand-tractor and buffalo-plough operators | `/` | decorative scene, not georeferenced or modelled; landscape photo credit in `frontend/public/assets/cambodia/SOURCES.md`; CC0 character credits in `frontend/public/assets/cc0/SOURCES.md` |
| Daily crop and paddy-water twin under the farm: days after planting, derived stage, canopy and biomass vs no-stress, grain formation, water stress (Tr / potential Tr), daily water in/out with the engine's balance check, season-to-date totals, charts that select the day for the whole page | `/` | contract fields only; no irrigation requirement is computed by the engine (stated on screen) |
| Two data sources: a deterministic **synthetic demonstration** season, and the **local scientific** simulation | `/` | synthetic data are always labelled `SYNTHETIC DEMONSTRATION DATA - NOT MEASURED FARM OBSERVATIONS` |
| Scenario Lab: NORMAL vs DROUGHT vs EXCESS WATER (controlled weather transformations), 17 metrics, charts, illustrative economics, 4 exports | `/?view=lab` | stress tests, not forecasts |
| Interactive Scenario Lab settings (planting date 2019-01-01 to 2023-06-15, PaddyRice / PaddyRiceGDD, weather scenarios), comparison of up to 4 kept runs aligned by crop age, the daily twin of the active scenario | `/?view=lab` | rainfed only; model responses, not field results |
| Agricultural overview: crop, weather, water, production and illustrative economics of one season, every figure with its source | `/?view=overview` | PROVISIONAL model output; economics are placeholders |
| Decision Lab: rainfed, soil-moisture-threshold and fixed-schedule irrigation evaluated by the real engine; water budget, yield-retention target, Pareto frontier, 5 exports | `/?view=decision` | best candidate within a bounded grid, not agricultural advice |
| Decision summary (water saved, yield kept, gain over rainfed under the same weather, grain per m³ of irrigation, illustrative profit, irrigation calendar, reasoning) and the daily twin of the strategy shown | `/?view=decision` | model differences, not field-validated savings |
| Cambodian reference statistics (NIS CAS 2023/2024, Census of Agriculture 2023) with comparability screening; field-observation template; calibration and validation-split framework; parameter sensitivity | backend `calibration/`, `docs/calibration/` | framework only: no field data exist |
| Multi-year (2019-2023) and planting-date robustness sweep | backend `robustness/`, `docs/robustness/` | model behaviour, not validation |
| Guided product tour: 21 steps over the four views, highlights the real controls, can operate them for you, labels synthetic / provisional / illustrative information | header link "Guided tour", `/?view=overview&tour=0` | explains the product; shows no numbers of its own |
| One-command demo start and stop | `scripts\start-demo.ps1`, `scripts\stop-demo.ps1` | Windows PowerShell 5.1 and 7; tested on this machine and from a fresh clone |

Screenshots of the guided tour through all four views are in [docs/evidence/day17/screenshots/](docs/evidence/day17/screenshots/) (earlier days' evidence folders have more). `frontend/scripts/capture_story.mjs` and `scripts/make_story_media.py` generate a video and images from the running
app into the git-ignored `media/` folder ([docs/visualization/story_media.md](docs/visualization/story_media.md)).

## Architecture

```
NASA POWER (frozen, hashed) ──> weather QA + FAO-56 ETo ──> CropEngine interface ──> OspyAdapter (AquaCrop-OSPy 3.1.0)
                                                                     │
                                       SimulationResult (Pydantic contract, SHA-256 of inputs and outputs, provenance)
                                                                     │
         FastAPI: /api/simulations · /api/comparisons · /api/decisions   (local execution only; results cached by content)
                                                                     │
         React 19 + three.js / React Three Fiber: 3D farm, timeline, Scenario Lab, Decision Lab (TypeScript contracts checked against exported JSON Schemas)
```

The engine runs a whole season in one batch, and the browser plays it back day by day (no streaming). Every result carries its input hash, weather hash, engine
version and limitations. Details: [ARCHITECTURE.md](ARCHITECTURE.md), [docs/visualization/3d_scene_architecture.md](docs/visualization/3d_scene_architecture.md),
[docs/api/simulation_api.md](docs/api/simulation_api.md).

| Path | Contents |
|---|---|
| `backend/src/ricetwin/` | `weather/`, `eto/`, `geo/`, `crop_engine/`, `synthetic/`, `api/`, `scenarios/`, `decision/`, `calibration/`, `robustness/` |
| `backend/tests/` | unit, scientific and integration tests (network blocked by `conftest.py`) |
| `backend/scripts/` | dataset freezing, evidence generators (`--check` modes), mutation checks |
| `frontend/src/` | `scene/` (3D), `ui/`, `lab/`, `decision/`, `sim/` (timeline state), `viz/` (pure data-to-visual mapping), `contracts/`, `api/` |
| `frontend/e2e/` | Playwright browser tests on a software renderer (SwiftShader) and a hardware GPU |
| `data/weather/` | frozen NASA POWER dataset 2019-2023 with `MANIFEST.sha256` |
| `data/reference/`, `data/processed/` | Cambodian source register (metadata and hashes only) and derived reference statistics |
| `docs/` | method, validation, decisions (ADRs), evidence per day; index in [docs/README.md](docs/README.md) |

## Version and release status

Version **0.9.0** (`VERSION`; release-candidate preparation, **not released**). `CHANGELOG.md` lists what it contains; `THIRD_PARTY_NOTICES.md` lists
every package and its declared licence (generated). `backend\.venv\Scripts\python.exe scripts\release_check.py` runs the automated part of the
[release checklist](docs/release/RELEASE_CHECKLIST.md) and lists the owner decisions that still block 1.0.0 (licences, G4, G9, the first CI run on
GitHub, a second computer). Versioning rules: [docs/release/VERSIONING.md](docs/release/VERSIONING.md).

## Quick start: one command (Windows PowerShell)

From the repository root, on a machine with Python 3.12 and Node.js 24.11+. New computer? Run `powershell -NoProfile -ExecutionPolicy Bypass -File
scripts\check-setup.ps1 -Online` first (it checks every prerequisite and prints the fix); step by step: [docs/SETUP_WINDOWS.md](docs/SETUP_WINDOWS.md).

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\start-demo.ps1 -Install
```

It checks the tools, installs whatever is missing from the lock files (`-Install`; leave it out once installed), starts the API and the web app in the
background, waits until both really answer (including one check that the crop model is available), and opens the guided tour in your browser. Stop
everything with:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\stop-demo.ps1
```

Options: `-Production` (build and serve the production bundle), `-ApiPort` / `-WebPort` (defaults 8000 / 5173), `-NoBrowser`, `-NoTour`, `-Present 5` /
`-Present 10` (presenter mode with speaker notes and a timer; scripts in [docs/PRESENTER_SCRIPT.md](docs/PRESENTER_SCRIPT.md)),
`-Wait` (stay in the window; Ctrl+C stops both). Each start creates a fresh random access token that only the web app's proxy sends, so other programs
cannot start engine runs (Day 18). Logs go to `.demo\` (git-ignored). If a port is busy or a demo is already running, it says so and starts nothing; if a
service fails to start, it stops what it started and prints the end of the log. Details: [docs/evidence/day17/STARTUP.md](docs/evidence/day17/STARTUP.md).
Deployment is **not** set up; what it would need is reviewed in [docs/deployment/DEPLOYMENT_READINESS.md](docs/deployment/DEPLOYMENT_READINESS.md).

## Installation (tested on Windows 11 only)

Requirements: **Python 3.12** (tested 3.12.5), **Node.js 24.11+** (tested 24.11.1, npm 11.6.2), Git. Commands are for PowerShell from the repository root.

```powershell
# backend: exact versions from the lock file (pandas is pinned to 2.3.3: pandas 3.x was blocked by Windows Application Control on the development machine)
cd backend
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.lock
cd ..

# frontend
cd frontend
npm ci
npx playwright install chromium      # only needed for the browser tests (Chromium 158, Playwright build 1254)
cd ..
```

The Cambodian source originals (NIS workbooks and reports) are **not** in the repository, because NIS states no licence. The app does not need them; without
them, only the source-register and ingestion `--check` step of the test gate fails. To restore them, download each file listed in
`data/reference/cambodia_agriculture/SOURCES.json` from its `url` into `data/reference/cambodia_agriculture/raw/`, then run
`backend\.venv\Scripts\python.exe backend\scripts\register_cambodia_sources.py --check` (it verifies SHA-256 and size).

## Running

```powershell
# terminal 1 - API on http://127.0.0.1:8000
cd backend
.\.venv\Scripts\python.exe -m uvicorn ricetwin.api.app:app --app-dir src --host 127.0.0.1 --port 8000

# terminal 2 - web app on http://127.0.0.1:5173 (Vite proxies /api to port 8000; set RICETWIN_API_PORT for another port)
cd frontend
npm run dev
```

Open `http://127.0.0.1:5173/` (3D farm), `/?view=overview` (agricultural overview), `/?view=lab` (Scenario Lab) or `/?view=decision` (Decision Lab). The scientific source answers only clients on the same
computer (loopback), and setting `RICETWIN_DISABLE_LOCAL_SCIENTIFIC=1` turns it off. FastAPI's default interactive docs at `/docs` are not disabled; they are
not part of the tested contract. User guide: [docs/USER_GUIDE.md](docs/USER_GUIDE.md). Hand-over (run, test, change, status, open items on one page): [docs/HANDOVER.md](docs/HANDOVER.md).

## Testing

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\test-all.ps1
```

The gate runs 19 steps and never stops early:
- backend pytest, overall and per area
- generator `--check` steps (fixtures, schemas, recorded API data, the source register, processed statistics, the observation template, the robustness sweep)
- pip check, compileall, and a check that `requirements.lock` matches the installed environment
- frontend typecheck, Vitest and the production build
- Playwright on SwiftShader (software) and on the hardware GPU

It exits non-zero if any step fails. Latest recorded counts: backend 741 passed (1 deselected: the live NASA POWER test); Vitest 383 (2026-11-28). The earlier intermittent Vitest setup failure was caused by a
lower-case Windows drive letter in the working directory and is fixed: `npm test` starts Vitest from an upper-case path (`docs/evidence/day13/`); Playwright 64 in the last full gate; Day 12 added one browser test (`e2e/twin.spec.ts`), so a full run now has 66 (33 tests x 2 renderers); Day 13 added `e2e/day13.spec.ts` (2 more tests, 70 in total). Day 16 added `a11y` and `bundle` specs; Day 17 added `e2e/tour.spec.ts` (the guided tour, walked with the keyboard against the real engine). Vitest: 452 (Day 17). Day 18: backend 766, Vitest 471, and `e2e/axe.spec.ts` (accessibility audit) and `e2e/presenter.spec.ts` (presenter mode).

The mutation checks (`backend\.venv\Scripts\python.exe backend\scripts\mutation_check.py`, 111 deliberate defects) show that the backend tests can fail; they are
not part of the default run.

**Accessibility and loading (Day 16, 18):** a skip link, keyboard-operable charts and timeline, a text description of the 3D view, reduced-motion support,
and a WCAG contrast test for both themes. Views load on demand; the overview downloads 365 kB of JavaScript and no three.js. Day 18 adds an automated
axe-core audit (`frontend/e2e/axe.spec.ts`, dev-only dependency `@axe-core/playwright`): the four views and the tour, light and dark theme, with real
results loaded; it fails on any serious or critical WCAG 2.2 A/AA violation (0 after the Day 18 fixes).

**Continuous integration (Day 18):** `.github/workflows/ci.yml` runs backend tests, generator checks, the lock and secret checks, `npm audit`, typecheck,
Vitest and the production build on Windows, with a manual, non-blocking browser job. Pushed on Day 20: GitHub reported `startup_failure` (no job started:
an account billing or spending-limit message, see [docs/ci/CI.md](docs/ci/CI.md)); the blocking jobs pass when replayed locally from the workflow file
(`scripts/ci_local.py`). What it skips and why: [docs/ci/CI.md](docs/ci/CI.md).

**Engine access (Day 18):** crop-model runs are accepted only from this computer through the web app: a request forwarded by a proxy, sent to a
non-local host name, sent by another website or missing the per-run token is refused, and `RICETWIN_DEPLOYMENT_MODE=server` switches engine runs off.
Public deployment stays disabled ([docs/deployment/DEPLOYMENT_READINESS.md](docs/deployment/DEPLOYMENT_READINESS.md)).

**Fixed on Day 20 (was a known issue):** on the software renderer, the first farm test after the Decision Lab performance test sometimes failed, because
Chromium's GPU process stalled ([diagnosis](docs/evidence/day10/swiftshader_stall_diagnosis.md)). Every software-renderer test now gets its own browser
(`frontend/e2e/fixtures.ts`); the full gate passed at the first attempt ([docs/evidence/day20/](docs/evidence/day20/)).

## Reproducibility

- The weather is frozen (`data/weather/prey_veng_angkor_tret_2019_2023/`, `MANIFEST.sha256`); nothing in the app downloads data.
- Results are deterministic: the same request gives the same `result_sha256` (the documented baseline is `034c84e0...`, 7.323 t/ha dry yield).
- Every committed evidence file is hash-listed (`docs/status/evidence_hashes_days01-07.txt`, `docs/evidence/dayNN/evidence_hashes.txt`).
- Generated files are checked against their generators by the `--check` steps.

## Scientific limitations (summary)

Full list: [docs/LIMITATIONS.md](docs/LIMITATIONS.md).

- **No local calibration or field validation:** default crop parameters, no Cambodian field observations, yields about 2x the national CAS means.
- **Not modelled:** fertilizer (nutrient stress), waterlogging, flood damage, pests, diseases, weeds, lodging and salinity. EXCESS WATER therefore cannot reduce yield.
- **Weather acts on simulated yield only through water stress:** fully ponded seasons give the same yield whatever the weather; the year-to-year difference is the
  engine's CO2 adjustment ([docs/robustness/ROBUSTNESS_METHOD.md](docs/robustness/ROBUSTNESS_METHOD.md)).
- **One verified point** (11.55 N, 105.47 E), gridded weather estimates rather than station or farm measurements, and one generic paddy soil.
- **Economics are illustrative placeholders,** not Cambodian market data. The Decision Lab result is the best candidate within a bounded grid, not advice.
- **FAO AquaCrop 7.3 cross-validation (G4) is blocked:** written permission from FAO is not in the repository, and nothing from FAO 7.3 was downloaded or run.

## Data sources and attribution

- **Weather:** "The data was obtained from National Aeronautics and Space Administration (NASA) Langley Research Center's Prediction Of Worldwide Energy Resources
  (POWER) project funded through the NASA Earth Science Division." POWER Daily API 2.10.3, retrieved 2026-11-08 ([docs/DATA_DICTIONARY.md](docs/DATA_DICTIONARY.md)).
- **Crop model:** [AquaCrop-OSPy](https://github.com/aquacropos/aquacrop) 3.1.0, an independent Python implementation of AquaCrop (not the official FAO software),
  used as a pip dependency. Its licence metadata is inconsistent (MIT classifier, Apache-2.0 licence file) and is unresolved, so it is used for local execution only
  ([docs/licenses/third-party-notes.md](docs/licenses/third-party-notes.md)).
- **Location checks:** Open Development Cambodia administrative boundaries (CC BY), the MEF village list, and Copernicus DEM GLO-30 for elevation (the required
  acknowledgement wording has not been verified yet).
- **Cambodian statistics:** National Institute of Statistics (NIS), Ministry of Planning, and Ministry of Agriculture, Forestry and Fisheries (MAFF), Cambodia
  Agriculture Survey 2023 and 2024 and Census of Agriculture 2023, plus USDA FAS GAIN report CB2025-0006. Only metadata, hashes and cited figures are committed
  ([docs/calibration/DATA_SOURCE_REGISTER.md](docs/calibration/DATA_SOURCE_REGISTER.md)).

## Project status and licence

Development follows a 21-day plan with gates ([PROJECT_PLAN.md](PROJECT_PLAN.md)); the day-by-day record is in [DEVELOPMENT_LOG.md](DEVELOPMENT_LOG.md).

Licence: **MIT** ([LICENSE](LICENSE)), chosen by the owner on Day 20. The MIT licence covers the code and documentation written for this project. It does not cover third-party components (their own licences:
`THIRD_PARTY_NOTICES.md`), the data sources (NASA POWER, Copernicus DEM, OpenDevelopment Cambodia, NIS: their own terms), or AquaCrop-OSPy, whose
licence question is still open (`docs/licenses/third-party-notes.md`).
