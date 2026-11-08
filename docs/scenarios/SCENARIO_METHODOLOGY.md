# Scenario methodology (Day 8, gate G7)

**Scientific status unchanged: AquaCrop-OSPy 3.1.0, PROVISIONAL, not calibrated, not validated for Cambodia. FAO 7.3 cross-check BLOCKED (written permission not in the repository). OSPy licensing unresolved: execution stays local.**

## 1. What a scenario is
A scenario is the **same simulated season** (same engine, crop, soil, planting date, initial water, initial ponding, bunds, irrigation strategy and CO2 table) run on a **documented transformation of the rainfall column** of the frozen weather. Nothing else differs. The three scenarios are *controlled synthetic stress tests of the real 2021 weather*: they are **not weather forecasts and not observed weather**.

## 2. Exact parameter changes
| | NORMAL | DROUGHT | EXCESS WATER |
|---|---|---|---|
| Rainfall transformation | none | rain x **0.0** on days after planting **30 to 75 inclusive** (planting day = day 1) | rain x **2.0** on **every** day from planting to the end of the simulated window |
| Calendar dates (planting 2021-06-15) | n/a | **2021-07-14 to 2021-08-28** (46 days) | 2021-06-15 to 2021-12-31 (the engine stops at maturity; last simulated day 2021-09-26) |
| Season rainfall given to the engine | 898.0 mm | 503.0 mm (-395.0 mm) | 1796.0 mm (exactly x2) |
| Tmin, Tmax, reference ET, dates | unchanged | unchanged | unchanged |

Identical in all three (verified by the service on every run and by tests): engine AquaCrop-OSPy 3.1.0; crop `PaddyRice` (calendar variant); soil preset `Paddy` (12 compartments of 0.1 m, 1.2 m modelled); bunds on, bund height 150 mm; initial ponding 40 mm; both soil layers initially saturated; rainfed (no irrigation); CO2 = the package's default table; planting date 2021-06-15; simulation window 2021-06-15 to 2021-12-31; weather dataset `prey_veng_angkor_tret_2019_2023` (hash-checked). The definitions are not invented here: the constants (`DROUGHT_DAP_FIRST/LAST`, `DROUGHT_FACTOR`, `EXCESS_FACTOR`) were fixed on Day 4 before any scenario was run and are imported from `crop_engine/scenarios.py`.

## 3. Execution order (per request)
1. **Validate** the request (Pydantic: NORMAL mandatory, no duplicates, valid dates and economics) and the planting-date rule (the frozen dataset must leave at least 200 days after planting).
2. **Verify the frozen weather dataset** (SHA-256 manifest and site checks, via `SimulationService`).
3. **Generate the transformed weather** (`make_scenario`) **and independently re-compute it** from the original series and the *definition* (`scenarios/definitions.py`, a separate implementation); the hashes must be identical or the comparison is refused (`WEATHER_TRANSFORMATION_MISMATCH`).
4. **Weather hashes**: the original (untransformed slice) and the transformed series hashes are recorded.
5. **Run the engine**, scenario by scenario, **sequentially** (NORMAL, DROUGHT, EXCESS WATER) through the existing `SimulationService` (one engine job at a time, 120 s wait limit, provenance verification, loopback-only guard). Parallel execution was not used: three runs take about 1.1 s in total on this machine, so there is nothing to gain.
6. The **complete daily result** is kept (nothing is summarised away).
7. **Check** that the result belongs to the scenario that was prepared (input hash, weather hash, engine and version, scenario id) and that **only the weather differs** between scenarios.
8. **Metrics** are computed from the returned daily arrays (see `METRIC_DEFINITIONS.md`), differences relative to NORMAL, economics (see `ECONOMIC_ASSUMPTIONS.md`), the date-aligned series, the manifest and the report with their hashes.
A failed scenario fails the whole comparison. Nothing is substituted and no partial report is returned.

## 4. Cache
The comparison service caches results by a **content key**: SHA-256 of {engine name, exact engine version, original weather hash, transformed weather hash, the full input hash (crop, soil, management, irrigation, initial water, CO2, planting date, window, weather binding), the scenario definition}. Changing any of them gives a different key (tested one by one), so a result is never reused for another dataset, model version, configuration or scenario. Economics inputs are not part of the key (they do not affect the engine): changing them recomputes only the economics and runs no engine (tested). The underlying `SimulationService` keeps its own request-keyed cache and joins identical in-flight requests.

## 5. Time-series transformations (everything applied to the daily series)
* **Join on calendar date**: the aligned axis is the ascending union of all scenarios' dates. Arrays are never compared by raw position. The day number after planting is carried for every date and must agree across scenarios on a shared date, otherwise the series is refused (tested with a calendar shifted by 5 days).
* **Missing record = null**: a scenario with no record for a date (its season ended earlier) has `null` there. It is never zero-filled, carried forward or interpolated. A line is broken at a gap.
* **Cumulative channels** (rainfall, ET = Tr + Es, runoff, deep percolation) are running sums over each scenario's own active season rows.
* No smoothing, resampling, extrapolation or unit change is applied. In the real run all three seasons have 104 days, so the three series cover exactly the same dates.
Channels: biomass_g_m2, canopy_cover_fraction, ponded_water_mm, rainfall_mm, transpiration_mm, soil_evaporation_mm, runoff_mm, deep_percolation_mm, dry_yield_t_ha, cumulative_rainfall_mm, cumulative_evapotranspiration_mm, cumulative_runoff_mm, cumulative_deep_percolation_mm.

## 6. Scenario configuration hashes (from the real run `cmp_1cbe9f734e75a1ac817d`)
Report hash `1cbe9f734e75a1ac817d3c3d27b8135e096101801d5595a7b27a99ce42560e87`; manifest hash `699ed0e0e2bc6d8331e29539078feb60b5ecdc21f651397211df9443a71d0930`.

| Scenario | Simulation id | Original weather SHA-256 | Transformed weather SHA-256 | Input SHA-256 | Result SHA-256 |
|---|---|---|---|---|---|
| NORMAL | `sim_034c84e04ac006ab8c20` | `9bfdee450f2fa61a7d2239cd7ffcb4f83a724df10bf632543eccc9eb71fa1b04` | `9bfdee450f2fa61a7d2239cd7ffcb4f83a724df10bf632543eccc9eb71fa1b04` | `83caa0de2c3b4320edf2aaccdcc58ca26b89ceef30861f3a3b42f9e1df6fc61b` | `034c84e04ac006ab8c20277345b681591e85cf2411dffb1fcc07f292180bf67a` |
| DROUGHT | `sim_b096bcfed4c52e119c5f` | `9bfdee450f2fa61a7d2239cd7ffcb4f83a724df10bf632543eccc9eb71fa1b04` | `d7fac7e6d74791f74c43ea2b2d5f440e87a70756cb37527a72882addc83d7641` | `180edc1e6d7d1425b0df5244a3a6649bd826fe1da53483f84441c9590417c6ff` | `b096bcfed4c52e119c5f2ef49618b62293b01615901870e8425041d4d4736dcd` |
| EXCESS WATER | `sim_b4b449c1efcf35c7f9e2` | `9bfdee450f2fa61a7d2239cd7ffcb4f83a724df10bf632543eccc9eb71fa1b04` | `723bce69dad181ec9c1104cd01530c9fc55a70ec8ba2a9b2a4b0299f06135f47` | `3d1721dfdf330e421bb8109121c27e131fe031ff7af8e202335350c6ffd8e7d9` | `b4b449c1efcf35c7f9e22d6fe2aff92a66bfc742023bf86fc1a1124fc3f8358b` |

For NORMAL the original and transformed weather hashes are identical (input identity). The NORMAL input hash equals the Day 4 baseline request hash, and all three result hashes equal the ones recorded in `docs/evidence/day04/engine_experiments.json` (checked by a test). Raw evidence: `docs/evidence/day08/scenario_summary.json` and `exports/`.

## 7. What the results do and do not mean (model behaviour, not findings about Cambodia)
* DROUGHT lowers dry yield by 52.3 % relative to NORMAL because the engine's water-stress response reduces canopy and biomass during the dry window.
* EXCESS WATER changes yield by +0.9 %. The rice crop file has **no validated waterlogging response** (aeration stress is numerically disabled), so excess water cannot reduce yield. **Flood damage is not simulated and is not claimed.** The surplus appears only as runoff (1070 mm vs 188 mm), deep percolation and ponding.
* Yields are potential-level (about twice the national paddy average, secondary source) and are not forecasts.
* One field-average result per scenario; no spatial detail. The 40 mm initial ponding and 150 mm bund height are synthetic project assumptions.
* The engine mirrors FAO AquaCrop 7.1, not the official 7.3; the cross-check is blocked pending written permission.
