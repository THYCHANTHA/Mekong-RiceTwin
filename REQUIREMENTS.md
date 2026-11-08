# REQUIREMENTS — Mekong RiceTwin

Priority: **P0** must work for the project to count as done · **P1** should · **P2** nice.
Each requirement has an ID, an acceptance criterion (AC) and the test layer that proves it (U unit, S scientific, I integration, E end-to-end, M manual with recorded evidence).

## 1. Product goals
G1 Explore a 3D Cambodian rice farm · G2 control farming and weather inputs · G3 run a complete daily rice-growing simulation · G4 observe crop and water state · G5 compare baseline, drought, excessive-water · G6 analyse yield, water use, economics. Priority: a working scientific simulation over visual polish.

## 2. Scientific integrity (SCI)
| ID | P | Requirement | Acceptance criterion | Test |
|---|---|---|---|---|
| SCI-1 | P0 | The engine is named accurately everywhere. | `engine.name/version/official_fao=false` present in every result; UI shows the engine disclosure; grep of UI/docs finds "FAO AquaCrop 7.3" only in validation docs. | I, E |
| SCI-2 | P0 | FAO AquaCrop 7.3 and OSPy feasibility documented. | MODEL_ASSUMPTIONS §1–2, ARCHITECTURE §1 (done Day 1). | M |
| SCI-3 | P0 | Oracle comparison against FAO 7.3 on identical inputs. | `docs/validation/oracle_report.md` with inputs, commands, per-metric differences vs. the pre-registered tolerances (MODEL_ASSUMPTIONS §7), including failures. | S |
| SCI-4 | P0 | Water balance closes. | Per-day and per-season residual within limits in MODEL_ASSUMPTIONS §7 for all three scenarios. | S |
| SCI-5 | P0 | Physical monotonicity. **(Revised Day 4, see below.)** | In a rainfall-multiplier sweep, biomass and transpiration never decrease as supply increases (rel. tolerance 1e-6) and yield must equal biomass x adjusted harvest index; any non-monotonicity of yield must stay below 2 % of baseline and be explained by the bounded harvest-index adjustment; test fails if violated. | S |

> **SCI-5 revision (2026-11-08, Day 4).** The original wording ("less supply never yields more dry yield") is false for AquaCrop: its documented harvest-index adjustment lets a mild water deficit raise HI by up to 1.5 % (x0.5 rain: identical biomass, yield +0.66 %), while severe deficit lowers it. The requirement was changed because the original statement contradicts the model's documented physics, not to make a failing test pass; the measured values are in docs/VALIDATION_REPORT.md. "Higher heat stress never raises yield" was not tested on Day 4 (no heat-stress response was triggered in any tested window).

| SCI-6 | P0 | Determinism. | Same `ScenarioConfig` + same weather hash ⇒ byte-identical `daily` arrays and `run_id`. | S |
| SCI-7 | P0 | FAO-56 ETo is correct. | Matches FAO-56 worked examples within 0.05 mm/day; handles extreme/degenerate inputs without NaN. | U |
| SCI-8 | P0 | Known limitations are surfaced, not hidden. | `warnings[]` includes S-1 (no waterlogging penalty for rice) when excess-water scenario runs; UI "Not modelled" list present. | I, E |
| SCI-9 | P1 | Sensitivity analysis. | Planting date × rainfall, ±20 % key parameters; tabulated in docs. | S |
| SCI-10 | P1 | Multi-year robustness. | Baseline across ≥5 POWER years; yield spread reported. | S |

## 3. Data (DATA)
| ID | P | Requirement | AC | Test |
|---|---|---|---|---|
| DATA-1 | P0 | Real weather from NASA POWER daily API. | Client fetches by lat/lon/year, validates fill values (-999), date continuity, physical ranges; raw response cached with SHA-256. | U, I |
| DATA-2 | P0 | Offline reproducibility. | A frozen real POWER slice is committed (with attribution) and all non-live tests run without network. | I |
| DATA-3 | P0 | Every non-measured input is labelled. | `provenance` block lists origin = `nasa_power_gridded | synthetic | user_input | derived` for weather, soil, field, management, economics; UI Provenance panel renders it. | I, E |
| DATA-4 | P0 | No fabricated observations. | No file in repo claims to be field measurements; `provenance.observations.present=false`; CI grep check for forbidden words ("measured", "observed") outside docs of POWER/validation. | U |
| DATA-5 | P0 | Weather modification transparent. | Any perturbation sets `modified_by_perturbation=true`, shows a badge in UI, and exports the original and modified series. | I, E |
| DATA-6 | P1 | Graceful NASA POWER failure. | Network error ⇒ cached data used with warning or clear error; never silent fallback to made-up numbers. | I |
| DATA-7 | P1 | Required attributions shown (NASA POWER, AquaCrop-OSPy, FAO AquaCrop reference). | UI footer/Provenance panel. | E |

## 4. Simulation (SIM)
| ID | P | Requirement | AC | Test |
|---|---|---|---|---|
| SIM-1 | P0 | Complete daily season simulation. | `n_days` daily records from start date to end date, no gaps, covers transplanting → harvest. | I |
| SIM-2 | P0 | Controls: planting date, bund height, irrigation mode/amount, soil preset; weather year, rain multiplier, temperature offset, dry-spell window. | Each control changes the request payload and changes at least one output in a test; out-of-range input returns 422 with field error. | I, E |
| SIM-3 | P0 | Three scenarios: baseline (real weather, managed water), drought (real weather + dry-spell window / reduced rain + no irrigation), excessive water (increased rain + high bunds/continuous irrigation). | Scenarios defined in `scenarios/`, differ in documented ways, results shown side-by-side. | I, E |
| SIM-4 | P0 | Outputs: canopy cover, biomass, yield, stage, root depth, stress coefficients, ponding depth, root-zone water, irrigation, rain, ET, percolation, runoff. | Fields present in schema or documented as removed with reason. | I |
| SIM-5 | P0 | Season summary: yield (dry & fresh), water inputs/outputs, water productivity. | Equals reductions of daily arrays (unit-tested identity). | U |
| SIM-6 | P1 | Compare up to 4 scenarios with deltas. | `/api/compare` returns deltas; UI table/charts. | I, E |
| SIM-7 | P1 | Run time budget. | Backend ≤ 2 s per scenario on dev machine (measured ≈ 0.2 s engine core). | I |

## 5. Connected state (CON) — "one simulation state"
| ID | P | Requirement | AC | Test |
|---|---|---|---|---|
| CON-1 | P0 | One immutable `SimulationResult` is the only source for scene, charts and KPIs. | Code review rule + test: `DaySnapshot(dayIndex)` equals `result.daily[*][dayIndex]` for all fields. | U |
| CON-2 | P0 | Every visual element in the scene maps to a state field (table in ARCHITECTURE §5). | Mapping module is pure and unit-tested; scene exposes `window.__RICETWIN_SCENE_STATE__`; no scene-local random/time-based growth. | U, E |
| CON-3 | P0 | Timeline scrub changes scene and charts together. | E2E: set day N ⇒ chart cursor, KPI, and scene state all report day N and identical canopy cover. | E |
| CON-4 | P0 | Changing a control re-runs the engine, never rewrites cached numbers. | E2E: intercept request, verify payload, verify new result id and values differ from before. | E |
| CON-5 | P0 | No hardcoded results. | grep/lint check: no numeric arrays of yield/biomass in frontend source or test fixtures other than labelled golden files; code review. | U, M |

## 6. 3D experience (3D)
| ID | P | Requirement | AC | Test |
|---|---|---|---|---|
| 3D-1 | P0 | Explorable farm scene (orbit/pan/zoom, preset views) with terrain, paddy plots, bunds/canals, trees/sky. | Loads without console errors; camera controls work. | E |
| 3D-2 | P0 | Rice growth visibly follows CC/biomass/stage. | Mapping unit tests; E2E reads scene-state at day 10 / 60 / 110. | U, E |
| 3D-3 | P0 | Water surface reflects ponding depth; dry soil appearance reflects depletion. | Mapping tests; screenshots. | U, E |
| 3D-4 | P1 | Weather effects (rain particles, sun/cloud) follow daily weather. | Scene-state asserts rain rate ∝ rain_mm bin. | U, E |
| 3D-5 | P1 | Performance: ≥ 45 fps on the dev laptop (RTX 3050), ≤ 50 draw calls, load < 5 s. | Measured and logged. | M |
| 3D-6 | P2 | Cosmetic details (wind sway, birds, water shaders) allowed but labelled cosmetic and never conveying data. | Code comment convention. | M |

## 7. Dashboard and economics (DASH, ECO)
| ID | P | Requirement | AC | Test |
|---|---|---|---|---|
| DASH-1 | P0 | Time-series charts (CC, biomass, water, stress, weather) plotted from `daily` arrays with a day cursor. | Chart data equals array contents (unit test). | U, E |
| DASH-2 | P0 | KPI cards: yield, water input, ET, water productivity, net return. | Values equal `season_summary` / `economics`. | E |
| DASH-3 | P0 | Provenance + limitations panel. | See DATA-3, SCI-8. | E |
| DASH-4 | P1 | Export results (CSV/JSON) with provenance. | File contains engine, weather hash, scenario config. | I |
| ECO-1 | P0 | Economics = f(yield, user price, user costs), inputs editable, defaults flagged illustrative. | Unit tests with hand-computed cases; moisture basis explicit. | U |
| ECO-2 | P1 | Break-even yield and irrigation-cost sensitivity. | Closed-form checks. | U |

## 8. Non-functional (NFR)
| ID | P | Requirement | AC |
|---|---|---|---|
| NFR-1 | P0 | Reproducible setup on Windows 11: documented commands from clean checkout to running app. | A fresh-clone dry run recorded in DEVELOPMENT_LOG (Day 20). |
| NFR-2 | P0 | Pinned dependencies (lockfiles + exact versions). | `package-lock.json`, `requirements.lock` or `uv.lock`. |
| NFR-3 | P0 | Typed contracts, validated at both ends. | Contract test (ARCHITECTURE §4). |
| NFR-4 | P1 | Responsive (≥1280 px desktop primary; tablet usable). | Playwright viewport checks. |
| NFR-5 | P1 | Accessibility basics: keyboard-operable controls, labelled inputs, colour-contrast for charts, text alternative for 3D state ("Day 60: canopy cover 0.71, ponding 42 mm"). | axe check in E2E. |
| NFR-6 | P1 | Graceful degradation without WebGL. | Fallback message + dashboard still works. |
| NFR-7 | P0 | Licenses respected. | `docs/licenses/`; no FAO files in repo (R-LIC-1). |
| NFR-8 | P0 | Evidence preserved. | DEVELOPMENT_LOG entry per day with commands, exit codes, counts; raw outputs in `docs/evidence/`. |

## 9. Testing requirements (TEST)
- TEST-1 (P0): Backend unit + scientific + integration + API tests with pytest; frontend unit with vitest; E2E with Playwright.
- TEST-2 (P0): Every P0 requirement maps to at least one automated test, except those marked M, which require recorded manual evidence.
- TEST-3 (P0): A single command per layer, recorded: `scripts/test-all.ps1` runs all (Day 2 creates; Day 20 final).
- TEST-4 (P0): Tests must be able to fail: each scientific test is accompanied by one mutation check (deliberately break the formula and show the test fails), recorded once in the validation report.
- TEST-5 (P1): Coverage reported (pytest-cov / vitest coverage); target ≥ 80 % for `weather/`, `derive/`, `economics/`, `scene/mapping/`. Coverage is a signal, not a goal.

## 10. Out of scope (explicitly)
Real farmer data, remote-sensing, multi-season/rotation, nutrient/pest/disease/salinity modelling, user accounts, mobile apps, any claim of field-level predictive accuracy, commercial use of FAO AquaCrop.

## 11. Definition of Done per milestone
A milestone is done only if: code merged, its tests pass (command + counts logged), requirements it touches are updated with status, DEVELOPMENT_LOG has the entry, and any deviation is recorded as an ADR. A failing P0 scientific test **blocks** moving to the next milestone (see PROJECT_PLAN gates).
