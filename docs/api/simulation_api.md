# Simulation API (Day 7, gate G6)

Connects the Python crop engine to the interactive 3D farm. **Model status: PROVISIONAL, not calibrated, not validated for Cambodia.**
Backend: `backend/src/ricetwin/api/` (`simulations.py` routes, `simulation_service.py` logic, `simulation_models.py` Pydantic models). Frontend client: `frontend/src/api/simulations.ts`.

## 1. Data-flow architecture
```
                         POST /api/simulations   {source, scenario?, engine_crop?, planting_date?}
  browser (React) ─────────────────────────────────────────────────────────────────────────────►  FastAPI route (validates the body, local-only guard)
     ▲                                                                                              │
     │  SimulationEnvelope { simulation_id, provenance, request, result: SimulationResult }         ▼
     │                                                                              SimulationService  (cache · one run per configuration · 1 worker · timeout)
     │                                                                                   │                              │
     │                                                                  source = synthetic_demonstration    source = local_scientific
     │                                                                  demo_season.build()  (NO crop model) OspyAdapter.run() on the frozen NASA POWER weather
     │                                                                                   └──────────────┬───────────────┘
     │                                                                     verify_provenance()  → refuse + 500 PROVENANCE_MISMATCH if the label does not match the numbers
     ▼
  api client: schema check → result contract check → provenance cross-check   (any failure = an error, never other data)
     ▼
  SimulationProvider (immutable result + timeline index) → buildSceneState(result, day) → 3D scene · date · panels · plot inspector · provenance panel
```
* **One contract.** The payload is the existing `SimulationResult` (crop-engine contract 1.0.0). The envelope adds only the request echo, an id and a provenance summary. TypeScript types mirror the exported JSON Schemas; backend and frontend tests fail on drift (`backend/scripts/export_contract_schema.py --check`, `frontend/src/contracts/*Parity.test.ts`).
* **The full season is calculated before anything is returned.** The front end computes no agricultural quantity (no yield, no water balance); it selects an index into the returned daily arrays.
* **No database, no worker system.** Results are immutable and deterministic, so an in-process cache (16 entries) is sufficient.

## 2. Endpoints
| Method / path | Purpose |
|---|---|
| `GET /api/simulations/sources` | The two data sources with `available` (+ reason) |
| `POST /api/simulations` | Run one full season and return the envelope |
| `GET /api/health` | unchanged (Day 2) |

### Request body (`SimulationRunRequest`, unknown fields rejected)
| Field | Values | Notes |
|---|---|---|
| `source` | `synthetic_demonstration` \| `local_scientific` | required |
| `scenario` | `normal` (default) \| `drought` \| `excess_water` | scientific only |
| `engine_crop` | `PaddyRice` (default) \| `PaddyRiceGDD` | scientific only |
| `planting_date` | ISO date, default 2021-06-15 | scientific only; must leave at least 200 days of weather inside the frozen dataset: **2019-01-01 .. 2023-06-15** |

Everything else (soil, bunds 150 mm, initial ponding 40 mm, rainfed, initial saturation) is the documented baseline configuration (`crop_engine/scenarios.py`). The synthetic source is one fixed season: choosing a scenario, crop or date for it is rejected.

### Response (`SimulationEnvelope`)
`api_version`, `simulation_id` (`sim_` + first 20 hex of the result hash), `status`, `cached` (run-specific, not part of any hash), `source`, `request` (echo), `provenance`, `result`.

`provenance`: source and label, `is_synthetic`, `is_crop_model_output`, engine name/version/basis, `official_fao` (always false), `model_status` (`PROVISIONAL` | `NOT_APPLICABLE_SYNTHETIC`), `calibration_status`, scenario, weather dataset id and SHA-256 hashes (series, raw source), weather window start/end, `input_sha256`, `result_sha256`, `executed_utc`, `license_note`, and a `limitations` list.
`result` (the existing contract): complete daily series, season summary (yield, water use, phenology), water-balance check, excess-water indicators, parameter provenance, warnings, `result_sha256`.

## 3. Data-source modes
| | A. Synthetic demonstration | B. Local scientific simulation |
|---|---|---|
| Produced by | deterministic generator (`synthetic/demo_season.py`) | `OspyAdapter` (AquaCrop-OSPy 3.1.0) |
| Crop model executed | **no** | yes |
| Weather | synthetic | frozen NASA POWER (SHA-256 checked) for Prey Veng / Angkor Tret, 2019-2023 |
| Label | `SYNTHETIC DEMONSTRATION` + the fixed notice | `LOCAL SCIENTIFIC SIMULATION ... provisional, not calibrated` |
| Yield shown in the UI | no (no agronomic meaning) | yes, with "potential-level, uncalibrated; not a forecast" |
| Availability | always | only on a machine with the pinned `aquacrop`, the frozen dataset, and not disabled |

The front end opens on the synthetic source (so there is something to explore, and no model is needed). The scientific source runs only when the visitor presses **Run**.

## 4. Provenance behaviour
* The server derives `provenance` from the result and **verifies** it before returning or caching (`verify_provenance`): a synthetic result can never be labelled engine output and the reverse; the hash must match the content; the engine must not claim to be the official FAO software; scenario and crop must match the request. A mismatch is `500 PROVENANCE_MISMATCH` with the problems listed and **no result**.
* The client repeats an independent cross-check on arrival (`provenance/checkProvenance.ts`): requested source vs received source, synthetic flag vs the result's own warnings, `PROVISIONAL` for scientific results, id derived from the hash, hashes equal, start date equal. A failure is shown as an error; the envelope is discarded.
* The banner and badge follow what the result says about itself (`SYNTHETIC_FIXTURE` warning), never only what was asked for.

## 5. Error handling (no silent substitution)
Every error body is `{"error": {"code", "message", "details": [...]}}`.
| HTTP | code | When |
|---|---|---|
| 422 | `INVALID_REQUEST` | body not valid (unknown source/scenario/crop, bad date, extra field, non-JSON, synthetic with options) |
| 422 | `INVALID_CONFIGURATION` | adapter validation failed, or `planting_date` outside what the dataset supports |
| 422 | `SIMULATION_INCOMPLETE` | the crop did not complete a season under this configuration |
| 403 | `LOCAL_ONLY` / `LOCAL_SCIENTIFIC_DISABLED` | scientific source from a non-loopback client / disabled on this server |
| 503 | `WEATHER_DATA_UNAVAILABLE` | dataset missing, unreadable or **tampered** (hash/site checks fail); nothing is executed |
| 503 | `ENGINE_UNAVAILABLE` | `aquacrop` missing or not the verified version |
| 504 | `SIMULATION_TIMEOUT` | no result within 120 s; the run continues and an identical request returns it when ready |
| 500 | `ENGINE_ERROR` | engine failure (no internals or traceback in the message) |
| 500 | `EMPTY_RESULT` | the engine returned no daily records |
| 500 | `PROVENANCE_MISMATCH` | see section 4 |

Client-side codes: `NETWORK`, `CLIENT_TIMEOUT` (150 s), `BAD_RESPONSE`, `INVALID_RESULT`, `PROVENANCE_MISMATCH`, `ABORTED`, `UNEXPECTED`, `HTTP_<status>`.
**When the scientific API fails the page shows the error and no data. It never falls back to synthetic data** (E2E test `a failing scientific API shows an error and NO data`).
Repeated clicks: the Run button is disabled while running, the hook refuses a second start synchronously, and the server joins identical in-flight requests (one engine execution). Failed runs are not cached.

Note: out-of-season planting dates are accepted if the weather window is long enough, and the engine returns whatever it computes, which can be a failed crop (for example a 55-day season with 0.0 t/ha for planting on 2019-01-01). That is engine output, not an API error.

## 6. Running it locally
Requirements: Python 3.12 venv from `backend/requirements.lock` (includes `aquacrop==3.1.0`), the frozen dataset `data/weather/prey_veng_angkor_tret_2019_2023/` unmodified, Node for the front end.
```
backend\.venv\Scripts\python.exe -m uvicorn ricetwin.api.app:app --app-dir backend/src --host 127.0.0.1 --port 8000
cd frontend && npm run dev        # http://127.0.0.1:5173 ; /api is proxied to port 8000
```
Environment variables: `RICETWIN_DISABLE_LOCAL_SCIENTIFIC=1` (turn the scientific source off), `RICETWIN_ALLOW_REMOTE_SCIENTIFIC=1` (allow non-loopback clients; do not use on a shared server), `RICETWIN_API_PORT` (port used by the Vite proxy and Playwright; `scripts/test-all.ps1` sets 8765 so the test run cannot collide with a dev server on 8000).

## 7. Licensing restrictions (unchanged)
* AquaCrop-OSPy licensing is **unresolved** (MIT classifier vs Apache-2.0 file). It is used as an unmodified pip dependency, executed **locally only**. No AquaCrop-OSPy or FAO source is bundled or copied.
* The scientific source answers only loopback clients by default and can be disabled; **do not deploy the model dependency publicly**.
* FAO AquaCrop 7.3 is not downloaded or used (G4 BLOCKED BY PERMISSION).
* `frontend/src/test-data/*.json` are recorded API responses used only by tests (not in the production bundle). The scientific one contains numbers produced by running the package; it carries no source code. If the upstream licence clarification says output values may not be committed, delete it and regenerate locally with `backend/scripts/generate_recorded_result.py`.


## 8. Scenario comparison endpoints (Day 8)
| Method / path | Purpose |
|---|---|
| `POST /api/comparisons` | run NORMAL, DROUGHT and EXCESS WATER sequentially (any subset that includes NORMAL) and return a `ComparisonReport` |
| `POST /api/comparisons/export/{kind}` | `summary_csv`, `daily_csv`, `manifest_json` or `report_json` for the same request body (attachment; results come from the cache) |

Request body (all optional): `planting_date`, `engine_crop`, `scenarios`, `economics`. Guards and error codes are those of section 5 (local-only, disable switch, timeout per run, provenance verification), plus `WEATHER_TRANSFORMATION_MISMATCH` and `SCENARIO_INPUT_MISMATCH` (500) when the independent checks fail. A failed scenario fails the whole request; no partial report is returned. Details: `docs/scenarios/SCENARIO_DESIGN.md`.

## Day 9 - Decision lab endpoints (gate G8)

| Method | Path | Body -> response | Notes |
|---|---|---|---|
| GET | `/api/decisions/capabilities` | - -> `DecisionCapabilities` | supported / unsupported irrigation methods with reasons, units, defaults, limits, default planting date, the three challenge configurations (no results) |
| POST | `/api/decisions/optimize` | `OptimizationRequest` -> `OptimizationReport` | local-only; runs the NORMAL reference, the full-irrigation baseline and every candidate (<= 100) sequentially on the single engine worker; content-keyed run cache |
| POST | `/api/decisions/evaluate` | `StrategyRequest` -> `StrategyEvaluation` | local-only; one strategy in full (the browser uses it to show any candidate in 3D and refuses a result whose hash differs from the search) |
| POST | `/api/decisions/export/{kind}` | `OptimizationRequest` -> file | `strategy_json`, `candidates_csv`, `optimization_json`, `pareto_csv`, `comparison_report` (Markdown); served from the cache when the request was run before |

Error codes are those of the simulation API plus `BUDGET_ACCOUNTING_MISMATCH` (500: daily irrigation does not add up or exceeds the engine cap) and `SCENARIO_INPUT_MISMATCH` (500: a candidate differs from the baseline in more than irrigation). An invalid strategy or search returns 422 before anything is executed. Methods: `docs/irrigation/`.
