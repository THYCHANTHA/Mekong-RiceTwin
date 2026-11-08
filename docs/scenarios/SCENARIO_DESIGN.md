# Scenario comparison laboratory: design (Day 8, gate G7)

Status: **IMPLEMENTED (Day 8).** This design was written before any code, while the Day 7 mutation suite was still running (no tested file was touched). What changed during the build is listed in section 12; the sections below otherwise describe what was built.

**Scientific status unchanged: AquaCrop-OSPy 3.1.0, PROVISIONAL, not calibrated, not validated for Cambodia. FAO 7.3 cross-check: BLOCKED BY PERMISSION. OSPy licensing: unresolved, so execution stays local.**

## 1. What already exists and is reused (nothing is rebuilt)
| Need | Existing piece | Reuse |
|---|---|---|
| The three scenarios | `crop_engine/scenarios.py`: `make_scenario` (NORMAL; DROUGHT = rain x0 on days after planting 30-75 inclusive; EXCESS_WATER = rain x2 on every day of the window), constants `DROUGHT_DAP_FIRST/LAST`, `EXCESS_FACTOR` | imported, not copied |
| Running the engine, cache, timeout, one worker, provenance verification, local-only guard | `api/simulation_service.py` (`SimulationService.run`), `api/simulations.py` (`require_local_client`) | called in-process, sequentially (no HTTP between backend components) |
| Result contract, hashes, weather binding, modifications | `crop_engine/models.py` (`SimulationResult`, `WeatherBinding`, `WeatherModification`, `input_sha256`, `result_sha256`) | wrapped, never duplicated |
| 3D scene, timeline, plot inspector | `FarmView`, `SimulationProvider`, `buildSceneState` | one scene; only the active `SimulationResult` is swapped |
| Client, validation, provenance cross-check | `frontend/src/api/simulations.ts`, `provenance/checkProvenance.ts` | same patterns for the comparison client |

New backend package `ricetwin/scenarios/`: `models.py` (contracts), `definitions.py`, `metrics.py`, `series.py`, `economics.py`, `exports.py`, `service.py`. New router `api/comparisons.py`.

## 2. Contracts (Pydantic v2, frozen, `extra="forbid"`)
* **ScenarioDefinition** (what is asked): `scenario_id` (`normal|drought|excess_water`), `name`, `description`, `rainfall_transformation {kind: none|multiplier, factor, first_day_after_planting, last_day_after_planting}`, `label` ("controlled stress-test scenario").
* **ScenarioManifestEntry** (what was executed; immutable once built): scenario id/name/description, engine name + version, weather dataset id + source description, **original weather hash** (hash of the untransformed slice), **transformed weather hash** (what the engine received), crop configuration, soil configuration, planting date, irrigation configuration, the rainfall transformation with its resolved calendar dates, simulation start/end, `input_sha256`, `result_sha256`, limitations, calibration status.
* **ScenarioManifest**: entries + dataset hashes + `manifest_sha256` (hash of the canonical JSON). Preserved inside the report and as its own download.
* **ScenarioMetrics**: the 12 required metrics, each a `MetricValue {value|null, unit, available, unavailable_reason}`; `MetricDelta` vs NORMAL (absolute and percent, percent only when the NORMAL value is a valid non-zero denominator).
* **ScenarioOutcome**: definition, manifest entry, full `SimulationResult` (complete daily outputs), provenance, metrics, deltas, economics.
* **ComparisonSeries**: date-aligned daily arrays (section 6).
* **ComparisonReport**: request echo, manifest, outcomes (always NORMAL first), series, economics inputs, `comparison_id` and `report_sha256`, scientific limitations, and the stress-test statement.
* **ComparisonRequest**: `planting_date?`, `engine_crop`, `scenarios` (default all three; NORMAL is always required as the reference), `economics?` (EconomicsInputs).

Immutability: frozen models (assignment raises), tuples not lists, the manifest and report carry hashes, and tests assert that executing never mutates the definition and that the report hash is stable.

## 3. API
| Route | Purpose |
|---|---|
| `POST /api/comparisons` | validate, run the three scenarios sequentially through `SimulationService`, build the report |
| `POST /api/comparisons/export/{kind}` | `summary_csv` \| `daily_csv` \| `manifest_json` \| `report_json`: same request body; results come from the service cache (an identical request is not re-executed); the file is built server-side by one implementation |

Same guards as Day 7: loopback clients only (unless explicitly opted in), disable switch, per-run timeout, stable error codes (`INVALID_REQUEST`, `INVALID_CONFIGURATION`, `LOCAL_ONLY`, `LOCAL_SCIENTIFIC_DISABLED`, `WEATHER_DATA_UNAVAILABLE`, `ENGINE_UNAVAILABLE`, `SIMULATION_TIMEOUT`, ...). **A failed scenario fails the comparison: nothing is substituted, partial reports are not returned.**

## 4. Execution order (per request)
1. Validate the request and each definition. 2. Weather: `SimulationService` loads and verifies the frozen dataset (hash + site checks). 3. Transformed weather is produced by `make_scenario`; the comparison service **independently recomputes** the transformation from the original slice and requires its hash to equal the one the engine received. 4. Weather hashes recorded. 5. Engine run (sequential, cached). 6. Metrics computed from the returned daily arrays (not from `summary`; tests compare the two). 7. Provenance verified (`verify_provenance` already ran in the service; the comparison re-checks scenario/crop/start-date agreement). 8. Complete daily outputs preserved. 9. Hashes computed. 10. Report assembled and hashed.

## 5. Metrics
Twelve required metrics from the actual daily values, harvest-day handling, percent differences only with a valid denominator, unavailable reasons explicit. Exact definitions: `METRIC_DEFINITIONS.md`.

## 6. Time-series alignment
Comparison is **by calendar date and by day after planting, never by raw array position**. Series are joined on date; where a scenario has no record for a date (its season ended earlier) the value is `null`, never zero-filled, and never interpolated. Transformations applied: date join, cumulative sums (water use), nothing else (no smoothing, resampling or extrapolation). See `SCENARIO_METHODOLOGY.md`.

## 7. Economics
A separate calculator (`economics.py`) with explicit inputs; USD; every output flagged `ILLUSTRATIVE_ESTIMATE`. Details and the status of the default numbers: `ECONOMIC_ASSUMPTIONS.md`.

## 8. Front end
New `Scenario laboratory` view next to the existing farm view. Components: `ScenarioSelector`, `ScenarioComparison` (page), `AgriculturalKPIs`, `YieldComparison`, `BiomassChart`, `WaterBalanceChart`, `CanopyComparison`, `PondingComparison`, `EconomicsComparison`, export buttons. Charts are small SVG components (no chart library is added). Chart scales/series are computed by pure, tested functions from the report; no value is typed into a component.
**One active 3D scene:** `FarmView` receives the active scenario's result; switching scenario swaps the result inside the existing provider, keeps the selected date where the new result has it (else the nearest valid day), keeps plot selection and playback state, and the scene, date display, day summary and plot inspector all read the same selected day. No second scene or duplicated crop geometry is created.

## 9. Exports
Summary CSV (one row per scenario x metric with units, delta vs NORMAL), daily CSV (date, day after planting, per-scenario values, units in the header), manifest JSON, complete report JSON. Every file starts with / contains: purpose, `SYNTHETIC STRESS-TEST SCENARIOS` statement, engine name + version, calibration status, weather hashes, scenario definitions, simulation dates, units, and the scientific limitations. No source code is exported.

## 10. Scientific limitations kept visible
* DROUGHT and EXCESS_WATER are **controlled synthetic perturbations of real 2021 weather**, not forecasts and not observed weather.
* The engine has **no validated waterlogging response**: excess water cannot reduce yield; flood damage is neither simulated nor claimed. Surplus water is reported through runoff, percolation and ponding metrics only.
* Yields are potential-level and uncalibrated; the dry-grain yield is not a forecast. Economics are illustrative.
* AquaCrop-OSPy 3.1.0 mirrors FAO v7.1, not the official 7.3; cross-check blocked by permission.

## 11. Test plan
Backend: scenario schema, input identity (NORMAL equals the Day 4 baseline hash), weather transformation (independent recomputation), hash verification, three executions, independent metric calculation (from raw arrays and against `summary`), economics (hand-checked arithmetic), zero denominators, invalid inputs, cache correctness (engine called once per scenario across repeated and economics-only requests), determinism (fresh service, same hashes), local-only restrictions, exports (content, units, provenance, limitations).
Frontend: selection/switching, KPI updates, chart scale calculations, date synchronisation, provider retargeting, export download, provenance labels. Playwright: select each scenario, returned values shown, 3D state follows, timeline behaviour, downloads, warnings visible, no console errors.
Performance: measure scenario switching and chart rendering before changing anything; one active scene only.

## 12. Differences between the design and what was built
* **Metrics: 17, not 12** (the 12 required plus canopy development, mean ponded depth, ET itself and the two productivities).
* **Component files:** `BiomassComparison.tsx` (the second brief's name; no duplicate `BiomassChart.tsx` was created), plus `ReportLine.tsx`, `LineChart.tsx`, `GroupedBarChart.tsx`, `chartMath.ts`, `labData.ts`, `useComparisonRun.ts`, `useLabSelection.ts`, `ExportButtons.tsx`, `LabNotices.tsx`. `CumulativeWaterUse` and `CumulativeRainfall` live in `WaterBalanceChart.tsx`.
* **`SimulationService` gained two small public methods** (`scenario_inputs()` returns the engine request, the transformed weather and the original slice without running anything; `engine_metadata()`); `_compute_scientific` now uses `scenario_inputs`. Behaviour and the Day 7 tests are unchanged.
* **Economics re-calculation** is a re-request of the same comparison with other economics (results come from the cache, no engine run) rather than a separate endpoint; the UI keeps the report and the 3D scene on screen while it recalculates.
* **Two cache layers:** the existing request-keyed cache in `SimulationService` and the new content-keyed cache in `ComparisonService`.
* **A bug found only by the real-browser test:** a fast click on a chart read React hover state that had not re-rendered yet. The click now computes the date from its own position.
* **Dashboard colours** use the first three slots of the validated reference palette (validator: all pairs pass in light and dark; one contrast warning, aqua on the light surface, handled by direct labels, a legend, dash patterns and a table view).
