# ARCHITECTURE — Mekong RiceTwin

Status: **Day 1 design (proposed, not implemented).** Everything here is a plan unless marked *(verified)*.
Evidence for verified items: `docs/evidence/day01/`.

---

## 1. Engine decision (the most important decision of Day 1)

Three candidate crop engines were evaluated.

| | A. Official FAO AquaCrop 7.3 Python source | B. AquaCrop-OSPy 3.1.0 (`pip install aquacrop`) | C. Own simplified model |
|---|---|---|---|
| Origin | `un-fao/fao-AquaCrop`, HEAD `227bca8` (2026-08-03) *(verified)* | `aquacropos/aquacrop`, University of Manchester; README: "not an official implementation or version of the FAO AquaCrop model" *(verified)* | us |
| License | FAO copyright: non-commercial use authorised **free of charge "upon request"**; reproduction "for resale or other commercial purposes, including educational purposes, is not permitted" *(verified, verbatim in `fao_repo_inspection.txt`)* | Apache-2.0 (LICENSE file in wheel; wheel METADATA classifier says MIT — **inconsistent**, LICENSE file governs; re-check Day 2) *(verified)* | ours |
| Packaging | Not a package. 31,814 lines under `modules/`, file-driven (`.PRO` project files, `.CLI/.CRO/.SOL` inputs), module-global state (482 `global` statements in `run.py`), `tkinter` progress window, no tests, a `.codexbak` backup file committed *(verified)* | pip wheel, `AquaCropModel(...)` API, NumPy/pandas, 0.19 s per season *(verified)* | n/a |
| Rice | `PaddyRice.CRO`, `PaddyRiceGDD.CRO` + `PADDY.SOL` ship in the **GUI zip** `DATA/`, not in the Python source tree *(verified)* | `PaddyRice`, `PaddyRiceGDD`, `localpaddy` crops; `Soil('Paddy')`; `FieldMngt(bunds, z_bund)` *(verified)* | would need own parameters |
| AquaCrop version basis | 7.3 | README says it mirrors **v7.1** minus salinity, fertility stress, weeds, perennial herbaceous crops *(verified)* | none |
| Python 3.12 | all 20 source files compile on 3.12.5 *(verified; shipped `.pyc` are 3.13)* | works on 3.12.5 *(verified)* | n/a |

### Decision

1. **Production engine = AquaCrop-OSPy (B), wrapped behind our own `CropEngine` interface.**
   Reasons: permissive license that allows a public portfolio repo, importable API, fast enough for interactive re-runs, built-in paddy crop and bunds.
2. **Official FAO AquaCrop 7.3 (A) is used only as a local validation oracle**, never redistributed and never vendored into the repo (license). The standalone executable or Python source is run locally by the developer on identical inputs; only *our own derived comparison numbers* are committed. Whether even that is acceptable for a publicly released repo is an open question for FAO (`copyright@fao.org`) — see MODEL_ASSUMPTIONS §9.
3. **Option C is rejected** (would be an invented model and violates "no placeholder calculations presented as science"). We do add *thin, clearly named non-AquaCrop layers* (ETo calculation, economics, visual mapping, optional risk indicators); each is labelled in the API and UI.
4. **Naming rule:** UI, API and docs must say **"AquaCrop-OSPy 3.1.0 (AquaCrop v7.1-compatible open-source implementation)"**. The phrase "FAO AquaCrop 7.3" may appear only in the validation report, as the reference it was compared against. The engine name+version is a mandatory field in every result (`engine` block, §4).

### Engine isolation
`CropEngine` is a Python `Protocol`. Only `engine/ospy_adapter.py` imports `aquacrop`. If Day 4–5 gates fail, a different adapter can replace it without touching API, frontend or tests of the other layers.

---

## 2. System overview

```
 NASA POWER API ──► weather/power_client ─► cache (parquet/JSON, hashed) ─┐
 Synthetic field/soil/mgmt (versioned JSON, flagged synthetic) ───────────┤
 User controls (React) ─► ScenarioConfig ─► POST /api/simulate ───────────┤
                                                                           ▼
                                   ┌──────────── Python backend (FastAPI) ───────────┐
                                   │ weather QC + FAO-56 ETo  (own, unit-tested)     │
                                   │ engine/ospy_adapter  (AquaCrop-OSPy)            │
                                   │ derive/: water balance, stage, indicators       │
                                   │ economics/: cost, revenue (synthetic prices)    │
                                   └───────────────────────┬─────────────────────────┘
                                                           ▼
                                  SimulationResult  (ONE immutable object, daily arrays)
                                                           ▼
        ┌────────────────────── React app: single Zustand store ──────────────────────┐
        │ selectors(dayIndex) → DaySnapshot                                             │
        │   ├─► 3D scene (R3F)       reads DaySnapshot only                             │
        │   ├─► charts/dashboard     reads the SAME arrays + dayIndex                   │
        │   └─► scenario compare     reads N SimulationResults                          │
        └───────────────────────────────────────────────────────────────────────────────┘
```

### Why batch-run + playback (not per-day streaming)
A full season takes ~0.2 s in OSPy *(verified, 177-day run)*. The backend computes the whole season on every parameter change and returns the complete daily arrays. The timeline slider/playback only moves `dayIndex` through immutable data. This gives:
- the 3D scene, charts and KPIs are guaranteed to read the same numbers (CR-3 "connected simulation");
- scrubbing backward works, no state drift;
- trivial to test: `result.daily[i]` is the ground truth for everything.

The OSPy private stepping methods (`_initialize`, `_perform_timestep`) exist but are not used; they are underscore-private and the public `get_*` accessors raise before `run_model()`.

**Mid-season interventions** (e.g. "irrigate now" at day 60) are expressed as *declarative schedules in the ScenarioConfig* (irrigation schedule table, drainage events), then the whole season is re-run. Not as hidden mutable state.

---

## 3. Repository structure

```
Mekong RiceTwin/
├─ PROJECT_PLAN.md  REQUIREMENTS.md  ARCHITECTURE.md  MODEL_ASSUMPTIONS.md  DEVELOPMENT_LOG.md
├─ README.md                      # Day 20-21; honest status + how to run
├─ docs/
│  ├─ evidence/dayNN/             # raw outputs, command logs, hashes (append-only)
│  ├─ validation/                 # oracle comparison report, tolerances, plots
│  ├─ decisions/                  # ADR-NNN-*.md (one per decision change)
│  └─ licenses/                   # third-party notices (OSPy Apache-2.0, NASA POWER citation, three.js MIT ...)
├─ contracts/                     # SINGLE SOURCE for data shapes
│  ├─ simulation.schema.json      # JSON Schema (generated from Pydantic, committed)
│  └─ examples/*.json             # golden request/response examples used by both test suites
├─ backend/
│  ├─ pyproject.toml              # pinned: aquacrop==3.1.0, pandas==2.3.3, numpy, fastapi, pydantic>=2, httpx, pytest
│  ├─ src/ricetwin/
│  │  ├─ api/                     # FastAPI app, routers, error model
│  │  ├─ contracts/               # Pydantic models (ScenarioConfig, SimulationResult ...)
│  │  ├─ weather/                 # power_client.py, cache.py, qc.py, eto_fao56.py, synthetic_weather.py (scenario perturbation)
│  │  ├─ data/                    # synthetic_farm.json, soil_profiles.json, management_presets.json (each with provenance)
│  │  ├─ engine/                  # protocol.py, ospy_adapter.py
│  │  ├─ derive/                  # water_balance.py, phenology_stage.py, risk_indicators.py
│  │  ├─ economics/               # model.py, price_inputs.json (synthetic, flagged)
│  │  ├─ scenarios/               # baseline.py, drought.py, excess_water.py
│  │  └─ provenance.py            # builds the provenance block
│  └─ tests/
│     ├─ unit/  scientific/  integration/  api/
│     └─ fixtures/                # frozen NASA POWER slice, golden results
├─ reference/                     # LOCAL ONLY, git-ignored (FAO files); scripts/ is committed
│  └─ scripts/run_fao_oracle.py   # reproduces oracle runs from a user-downloaded FAO release
├─ frontend/
│  ├─ package.json  vite.config.ts  tsconfig.json  (versions pinned exactly)
│  ├─ src/
│  │  ├─ contracts/               # TS types generated from contracts/simulation.schema.json
│  │  ├─ store/                   # simulationStore, uiStore, selectors (DaySnapshot)
│  │  ├─ api/                     # typed client
│  │  ├─ scene/                   # Canvas, Terrain, PaddyField, RiceInstances, WaterSurface, Sky, WeatherFx, Camera
│  │  ├─ scene/mapping/           # pure functions DaySnapshot → visual params (unit-tested, no three.js)
│  │  ├─ panels/                  # Controls, Timeline, Kpis, Charts, Compare, Provenance
│  │  └─ App.tsx
│  └─ tests/ unit/ (vitest)
├─ (e2e/ moved to frontend/e2e/ on Day 2 - Playwright resolves @playwright/test from frontend/node_modules; see DEVELOPMENT_LOG Day 2)
├─ scripts/                       # dev.ps1, test-all.ps1, gen-contracts.ps1
└─ .github/workflows/ci.yml       # Day 20 (optional)
```

---

## 4. Data contracts (authoritative draft)

Pydantic is the source of truth; JSON Schema is generated and committed; TypeScript types are generated from the schema. A contract test fails CI if the committed schema, the Pydantic models or the golden examples drift.

All physical quantities carry the unit in the field name. Dates are ISO-8601 `YYYY-MM-DD`. Daily arrays are **columnar** (struct of arrays) with identical length `n_days`.

### 4.1 `ScenarioConfig` (request)
```jsonc
{
  "schema_version": "1.0.0",
  "scenario_id": "baseline | drought | excess_water | custom",
  "label": "string",
  "location": { "latitude": 11.48, "longitude": 105.99, "elevation_m": 10, "is_synthetic_site": true },
  "weather": {
    "source": "nasa_power | uploaded_csv | synthetic_perturbation",
    "year": 2023,
    "perturbation": {                       // all optional; applied ON TOP of real data and reported
      "rain_multiplier": 1.0,               // 0..3
      "rain_shift_days": 0,
      "temp_offset_c": 0.0,                 // -5..+5
      "drought_window": { "start": "YYYY-MM-DD", "end": "YYYY-MM-DD", "rain_multiplier": 0.0 } 
    }
  },
  "crop": { "engine_crop": "PaddyRice", "planting_date": "2023-06-15", "establishment": "transplanted", "calendar_mode": "calendar_days" },
  "soil": { "preset_id": "paddy_heavy_clay_synthetic", "layers": [ /* optional override, see SoilLayer */ ] },
  "water_management": {
    "bund_height_m": 0.15,
    "irrigation": { "mode": "none | fixed_schedule | threshold_ponding", "schedule": [ {"date":"YYYY-MM-DD","depth_mm":50} ], "target_depth_mm": 50, "max_season_mm": 1500 },
    "drainage_events": [ { "date": "YYYY-MM-DD", "release_mm": 30 } ]   // v1.1 only if engine supports it, else omitted
  },
  "economics": { "price_usd_per_t": 0, "cost_items": [ {"id":"seed","usd_per_ha":0} ], "is_user_supplied": true }
}
```
*Open item (Day 4):* which of `threshold_ponding` / `drainage_events` OSPy can actually represent. Anything the engine cannot do will be removed from the contract, not faked.

### 4.2 `SimulationResult` (response)
```jsonc
{
  "schema_version": "1.0.0",
  "run_id": "sha256 of canonical ScenarioConfig + engine version + weather hash",
  "engine": { "name": "AquaCrop-OSPy", "version": "3.1.0", "basis": "AquaCrop v7.1-compatible; NOT the FAO AquaCrop 7.3 code", "official_fao": false },
  "provenance": {
    "weather": { "source": "NASA POWER daily", "api_version": "v2.10.3", "community": "AG", "parameters": ["T2M_MAX","..."], "fetched_utc": "…", "content_sha256": "…", "is_measured_station_data": false, "modified_by_perturbation": false },
    "eto": { "method": "FAO-56 Penman-Monteith (own implementation)", "version": "x" },
    "soil":  { "origin": "synthetic", "note": "…" },
    "field": { "origin": "synthetic" },
    "management": { "origin": "synthetic_or_user" },
    "economics": { "origin": "synthetic_or_user" },
    "observations": { "present": false }          // there is NO measured field data in this project
  },
  "calendar": { "start": "2023-06-01", "end": "2023-11-30", "planting": "2023-06-15", "harvest": "2023-09-27", "n_days": 183 },
  "daily": {                                      // all arrays length n_days
    "date": ["…"],
    "weather": { "tmax_c": [], "tmin_c": [], "rain_mm": [], "solar_mj_m2": [], "rh_pct": [], "wind_2m_ms": [], "eto_mm": [] },
    "crop": { "growth_stage": [], "canopy_cover_frac": [], "biomass_t_ha": [], "yield_t_ha": [], "harvest_index": [], "root_depth_m": [], "gdd_c_day": [],
              "stress": { "water_canopy_expansion": [], "water_stomatal": [], "water_senescence": [], "temperature": [], "aeration": [] } },
    "water": { "ponding_depth_mm": [], "root_zone_depletion_mm": [], "root_zone_water_mm": [], "irrigation_mm": [], "infiltration_mm": [], "runoff_mm": [], "deep_percolation_mm": [], "capillary_rise_mm": [], "evaporation_mm": [], "transpiration_mm": [] },
    "water_balance_residual_mm": []               // computed by us; must be ≈0, enforced by tests
  },
  "season_summary": {
    "yield_dry_t_ha": 0, "yield_fresh_t_ha": 0, "yield_potential_t_ha": 0,
    "rain_mm": 0, "irrigation_mm": 0, "et_mm": 0, "percolation_mm": 0, "runoff_mm": 0,
    "water_productivity_kg_m3_irrig_plus_rain": 0, "irrigation_water_productivity_kg_m3": 0,
    "stress_days": { "water": 0, "heat": 0, "cold": 0, "aeration": 0 }
  },
  "economics": { "revenue_usd_ha": 0, "cost_usd_ha": 0, "net_usd_ha": 0, "assumptions_ref": "…", "is_synthetic": true },
  "warnings": [ { "code": "AQUACROP_NO_WATERLOGGING_PENALTY_FOR_RICE", "message": "…" } ]
}
```
Field names marked in `daily.*` that OSPy cannot supply directly are **derived and flagged in `derived_fields`**; if neither engine output nor a defensible derivation exists, the field is removed from the contract.

### 4.3 Frontend `DaySnapshot` (selector output; the only thing the 3D scene may read)
`{ dayIndex, date, weather{…}, crop{…}, water{…}, cumulative{ rain_mm, irrigation_mm, et_mm }, stageLabel }` — pure function of `(SimulationResult, dayIndex)`. Unit-tested for identity with `result.daily[*][dayIndex]`.

### 4.4 API
| Method | Path | Purpose |
|---|---|---|
| GET | `/api/health` | liveness + engine name/version |
| GET | `/api/presets` | scenario presets, soil presets, management presets (with provenance) |
| POST | `/api/simulate` | `ScenarioConfig` → `SimulationResult` |
| POST | `/api/compare` | `[ScenarioConfig]` (≤4) → `[SimulationResult]` + pairwise deltas |
| GET | `/api/weather/{lat}/{lon}/{year}` | cached POWER daily data (QC'd) |
| GET | `/api/provenance` | model assumptions + data origin catalogue |
Errors: RFC 7807-style `{type, title, detail, field_errors[]}`. Validation failure is never silently clamped.

---

## 5. Frontend → 3D mapping (no free-running animation)

| Visual | Driven by | Rule (documented, unit-tested) |
|---|---|---|
| Plant height / leaf area | `canopy_cover_frac`, `biomass_t_ha`, `growth_stage` | monotone mapping; height ∝ f(CC); no randomness except seeded per-plant jitter |
| Plant colour | `growth_stage`, senescence stress | green → yellow-gold by stage and `water_senescence` stress |
| Panicle / grain fill | `harvest_index`, stage ≥ flowering | visible only after flowering |
| Water surface height | `ponding_depth_mm` (clamped to bund height) | mesh y = depth × exaggeration (documented) |
| Soil cracking / dryness | `root_zone_depletion_mm / TAW` | colour/roughness lerp |
| Rain, sun intensity, cloud | `rain_mm`, `solar_mj_m2` | particle rate ∝ rain_mm bin |
| Stress indicator | `stress.*` | overlay legend, same values as chart |
Any visual with no state source is removed. Camera, lighting presets and wind sway are *cosmetic* and are labelled as such in the code (`// COSMETIC`) and in the docs; wind sway amplitude uses recorded `wind_2m_ms` so it is still data-driven.

Performance plan: instanced meshes (target ≤ 30 draw calls), field represented by ≥ 5×10⁴ visible plant instances at full LOD, LOD down on low-end GPU; the real plant count (10⁶/ha in the crop file *(verified)*) is a model parameter, not a render count.

---

## 6. Testing architecture

| Layer | Tool | Scope |
|---|---|---|
| Unit | pytest, vitest | ETo equations, QC, unit conversion, economics arithmetic, mapping functions, contract validation |
| Scientific | pytest | water-balance closure; monotonicity (more rain-deficit ⇒ ≤ yield); CO₂/temperature sanity; planting-date sensitivity; reproducibility (same input ⇒ identical hash); FAO-56 worked examples; **oracle comparison vs FAO 7.3** (local) |
| Integration | pytest + httpx | API ↔ engine ↔ weather cache (network mocked with frozen real POWER slice; one opt-in live test) |
| Contract | pytest + vitest | schema ↔ models ↔ golden examples |
| E2E | Playwright | load app, change control ⇒ request fired ⇒ KPI and chart and scene-state hook change consistently; scenario compare; provenance panel visible |
| Visual/WebGL | Playwright | scene-state test hook (`window.__RICETWIN_SCENE_STATE__`) exposes what the scene is rendering so tests assert connection without pixel-diffing alone; plus screenshot sanity |
All commands and outputs are appended to `DEVELOPMENT_LOG.md` with date, exit code and counts.

---

## 7. Technology versions (npm latest observed 2026-11-08; to be pinned exactly on Day 2)
React 19.3.1 · Vite 8.3.6 · three 0.187.0 · @react-three/fiber 9.8.2 · @react-three/drei 10.7.9 · Playwright 1.65.0 · Node 24.11.1 · npm 11.6.2 · Python 3.12.5 · aquacrop 3.1.0 · **pandas pinned to 2.3.3** (see Risk R-ENV-1) · numpy 2.4.x/2.5.x · FastAPI 0.128 · pytest 9.0.3.
Compatibility of this exact combination is **not yet tested** (Day 2 task).


---

## Day 4 update (2026-11-08) - the crop-engine layer as built

Appended, not rewritten. Details: `docs/SCIENTIFIC_METHOD.md` (Day 4), `docs/DATA_DICTIONARY.md` (Engine daily output), `docs/decisions/ADR-001/002`.

### Package (replaces the `engine/` entry of section 3)
The task suggested `backend/simulation/crop_engine/`; the project's installed package is `ricetwin`, so the layer lives in **`backend/src/ricetwin/crop_engine/`** (the name `engine/` from Day 1 is superseded):

```
crop_engine/
  protocol.py      CropEngine (typing.Protocol): metadata(), validate(), run()
  models.py        Pydantic v2 contracts, all frozen: SimulationRequest, WeatherSeries/WeatherBinding, SimulationResult (daily/summary/water_balance/excess_water/provenance), EngineMetadata ...
  adapter.py       OspyAdapter - the ONLY module that imports aquacrop
  exceptions.py    InvalidConfigurationError / WeatherDataError / UnsupportedEngineVersionError / EngineExecutionError / IncompleteOutputError
  weather.py       site-correspondence check, WeatherSeries loader (frozen dataset), documented rain modifications
  water_balance.py independent accounting on contract numbers only
  derive.py        phenology milestones, excess-water indicators, parameter provenance
  scenarios.py     baseline + NORMAL / DROUGHT / EXCESS WATER
  reference_check.py  cross-check against the package's bundled Windows AquaCrop 6.1 output
```

### Flow
`load_weather_series(frozen dir)` (manifest + approved-point checks) -> `baseline_request()` -> `make_scenario()` -> `OspyAdapter.run(request, weather)`:
validate (nothing executes if invalid) -> build engine objects (weather columns in the engine's positional order) -> `run_model(till_termination=True)` **completely** -> read getters ->
cut the zero rows after harvest -> derive balance/indicators -> `SimulationResult` (immutable, `result_sha256` over everything except the run timestamp).

### Guarantees (each is a test)
No third-party object crosses the interface; every selected configuration and hash is echoed (`input_sha256`, `weather_series_sha256`, `weather_source_raw_sha256`, resolved crop parameters, soil layers,
initial state, engine name/version/`official_fao=false`); one date index for all arrays; same inputs -> same hash; unavailable outputs (stress coefficients, growth-stage index) are **absent**, not invented;
`calibration_status = NOT_CALIBRATED_NOT_LOCALLY_VALIDATED` is constant; ponded water is exposed only with its verified semantics.

### Deviations from the Day 1 design (with reasons)
* Day 1 listed `drainage_events` and `threshold_ponding` irrigation as possible contract items: the engine supports neither natively, so they are **not** in the contract (supported: none, schedule, constant depth, soil-moisture threshold, net). A ponding-threshold controller would need the private stepping API, which is not used.
* `daily.crop.growth_stage` and `daily.crop.stress.*` of the Day 1 draft are not available from the public outputs and were removed; phenology is derived from outputs instead.
* Contract version 1.0.0 of the engine layer is independent of the API contract of section 4, which still has to be built on top of it (Day 7).

---

## Day 7 - Simulation API and the connected farm (gate G6)

Full description: `docs/api/simulation_api.md`. Summary of the architecture decisions:

* **One contract, two sources.** `POST /api/simulations` returns a `SimulationEnvelope` that wraps the existing `SimulationResult`. Source `synthetic_demonstration` serves the deterministic fixture (no crop model); source `local_scientific` runs `OspyAdapter` on the frozen weather dataset with the documented baseline configuration. The envelope's `provenance` is derived from the result and **verified** server-side (`verify_provenance`) and again client-side (`provenance/checkProvenance.ts`).
* **No second simulation engine and no new infrastructure.** The browser selects an index into the returned daily arrays. The server keeps an in-process cache of immutable, deterministic results, joins identical in-flight requests, serialises engine runs on one worker and enforces a 120 s wait limit. No database, no queue.
* **Failure is an error, not other data.** Every failure has a stable code (`docs/api/simulation_api.md` section 5); the UI shows the error and no scene. Synthetic data is never substituted for a failed scientific run.
* **Local only.** The scientific source answers loopback clients only by default and can be disabled; the model dependency is not deployed publicly (licence unresolved).
* **Frontend structure.** `api/simulations.ts` (client + validation) -> `sim/useSimulationRun.ts` (run lifecycle) -> `ui/SimulationWorkspace.tsx` (source selector, status, loading, error) -> `ui/FarmView.tsx` (envelope -> farm). `fixtures/` and `test-data/` are test-only.
* **Contracts cannot drift:** the backend exports four JSON Schemas; TypeScript interfaces are checked against them by tests, and the gate re-generates and compares them (`scripts/test-all.ps1`).
* **Test infrastructure:** the gate's browser tests use API port 8765 (`RICETWIN_API_PORT`) so a developer's dev server on 8000 cannot block or fake a run.


---

## Day 8 - Scenario comparison laboratory (gate G7)

Full design: `docs/scenarios/SCENARIO_DESIGN.md`. Methodology, metrics and economics: `docs/scenarios/`.

* **Backend package `ricetwin/scenarios/`** (pure domain + one orchestration module): `models.py` (frozen contracts; the scientific payload is the EXISTING `SimulationResult`), `definitions.py` (the three scenarios, imported constants, an independent weather-transformation implementation), `metrics.py` (17 metrics from the daily arrays), `series.py` (date-aligned series), `economics.py` (separate illustrative calculator), `exports.py` (one implementation of the four downloads), `service.py` (`ComparisonService`). Router `api/comparisons.py`: `POST /api/comparisons`, `POST /api/comparisons/export/{kind}`.
* **Orchestration:** the comparison service calls the existing `SimulationService` in process, sequentially, so the timeout, one-engine-job-at-a-time worker, provenance verification and local-only guard apply unchanged. It adds an independent weather-transformation check, an input-identity check across scenarios, and a content-keyed cache (engine name and version, original and transformed weather hashes, full input hash, scenario definition).
* **Front end `frontend/src/lab/`:** `ScenarioLab` owns ONE `SimulationProvider` for the active scenario; the `ScenarioSelector` swaps its `result` in place, the selected calendar date is kept (`sim/retarget.ts`), and the charts, KPIs, the single 3D farm, the date display and the plot inspector read the same selected state. No second scene or geometry is created. Charts are small SVG components (no chart library); all geometry comes from pure, tested functions (`chartMath.ts`).
* **Contracts:** a fifth exported JSON Schema (`simulation_comparison.schema.json`) is checked against `contracts/comparisonApi.ts` by tests and by the gate.
* **Safety unchanged:** scientific execution is local-only and can be disabled; a failed scenario fails the comparison with a stable error code and no data; nothing synthetic is ever substituted.

## Day 9 - Smart Farm Decision Lab (gate G8)

```
browser /?view=decision  (frontend/src/decision/*)                      server (backend/src/ricetwin)
  DecisionLab -- controls (strategy, schedule, budget, target, challenges)
      |  POST /api/decisions/optimize  ------------------------------->  api/decisions.py (local-only) -> decision/service.py DecisionService
      |  POST /api/decisions/evaluate  (inspect one candidate in full)        |  strategies.py   strategy -> IrrigationSpec, bounded candidate grid
      |  POST /api/decisions/export/{kind}                                    |  optimizer.py    outcome/budget accounting, feasibility, selection, Pareto
      |  GET  /api/decisions/capabilities                                     |  exports.py      5 downloads;  capabilities.py  methods + 3 challenges
      v                                                                       v
  api/decisions.ts (schema + consistency + provenance checks;      SimulationService.scenario_inputs(irrigation=..., initial_ponding_mm=..., initial_water=...)
  a re-evaluated candidate must reproduce its recorded hash)        SimulationService.run_prepared (same single engine worker, 120 s limit, verify_provenance)
      v                                                                       v
  ONE SimulationProvider(active strategy's SimulationResult)        OspyAdapter (unchanged since Day 4) -> AquaCrop-OSPy 3.1.0
   |- FarmScene (existing) + IrrigationInflow marker                scenarios/definitions.py (Day 8 weather, re-checked by hash)
   |- SimulationTimeline (+ irrigation-day ticks)                   scenarios/metrics.py (deltas vs NORMAL); scenarios/economics.py (ONE calculator,
   |- StrategyInspector, ParetoChart, OptimizationResults             + optional per-mm water cost; Day 8 output unchanged)
   `- IrrigationComparison (vs NORMAL, editable shared economics), DecisionExports
```

* **Contracts:** Pydantic `decision/models.py` is the single source; JSON Schemas exported to `frontend/src/contracts/decision_{report,evaluation,capabilities}.schema.json`
  by `backend/scripts/export_contract_schema.py`; TypeScript `decisionApi.ts` is checked by `decisionContractParity.test.ts` (field names, and every shared definition
  identical in every schema). Every executed strategy carries the existing `SimulationResult`; metrics and economics reuse the Day 8 types.
* **Changes to earlier layers (backward compatible; earlier tests and recorded hashes unchanged):** `SimulationService.scenario_inputs` gained optional keyword arguments;
  new `validate_prepared` / `run_prepared`; `_compute` accepts a prepared engine request. `economics.evaluate` gained optional `irrigation_mm` and `water_cost`
  (without them the Day 8 output is identical). Scene state gained `irrigationGrossMm`, `irrigationToFieldMm`, `irrigationActive`; the farm test hook gained
  `irrigationInflowVisible`, `irrigationMm`; the timeline marks irrigation days (none for rainfed results). `crop_engine/` and `OspyAdapter` unchanged.
* **Evidence redirection:** the Day 7/8 browser performance tests now write to `docs/evidence/day09/` so the gate cannot overwrite committed Day 8 evidence.
* Gate `scripts/test-all.ps1`: 16 steps (new: the decision-lab backend step).
