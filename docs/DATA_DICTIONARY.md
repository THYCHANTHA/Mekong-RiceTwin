# DATA_DICTIONARY - NASA POWER AG daily weather (Day 3)

Verified 2026-11-08 against the official machine-readable dictionary
`GET https://power.larc.nasa.gov/api/system/manager/parameters?community=ag&temporal=daily`
(full-response SHA-256 `f4928676bfd19982eea63dcbc93c5652dac333dc450ea51c0372310606c28bab`; the seven entries used are stored in
`data/weather/prey_veng_angkor_tret_2019_2023/parameter_metadata.json`) and the POWER documentation pages named in section 4.

## 1. Request

| Setting | Value | Why |
|---|---|---|
| Endpoint | `https://power.larc.nasa.gov/api/temporal/daily/point` (Daily API v2.10.3) | OpenAPI spec `/api/temporal/daily/openapi.json` |
| community | `AG` | Agroclimatology |
| time-standard | `LST` (explicit) | decision D3-1; verified against response header |
| format | `JSON` | |
| latitude / longitude | `11.55` / `105.47` | candidate site, WGS84 |
| start / end | `20190101` / `20231231` | 1,826 days incl. 2020-02-29 |
| parameters | `ALLSKY_SFC_SW_DWN,PRECTOTCORR,RH2M,T2MDEW,T2M_MAX,T2M_MIN,WS2M` (sorted) | the seven candidates all exist for AG/DAILY |
| not sent | `site-elevation`, `wind-elevation`, `wind-surface`, `units` (metric is the default) | defaults accepted and recorded |

## 2. Parameters (as returned by the AG daily API)

| Code | Official name | Unit | Official definition (POWER dictionary) | Dictionary `source` tag | Native resolution (POWER methodology pages) | Daily convention |
|---|---|---|---|---|---|---|
| `T2M_MAX` | Temperature at 2 Meters Maximum | C | maximum hourly air (dry bulb) temperature at 2 m in the period | POWER | 0.5 deg lat x 0.625 deg lon (MERRA-2) | maximum of 24 hourly values (local solar time day) |
| `T2M_MIN` | Temperature at 2 Meters Minimum | C | minimum hourly air temperature at 2 m in the period | POWER | same | minimum of 24 hourly values |
| `T2MDEW` | Dew/Frost Point at 2 Meters | C | dew/frost point temperature at 2 m | SOURCE | same | average of hourly values (POWER FAQ: daily values are averages/sums of hourly) |
| `RH2M` | Relative Humidity at 2 Meters | % | ratio of vapor pressure to saturation vapor pressure over a plane surface of pure water | POWER | derived by POWER from MERRA-2 pressure, temperature, specific humidity | average of hourly values |
| `WS2M` | Wind Speed at 2 Meters | m/s | the average of wind speed at 2 m above the surface | POWER | **not stated** for this derived parameter | daily average; **already 2 m, no height conversion** |
| `ALLSKY_SFC_SW_DWN` | All Sky Surface Shortwave Downward Irradiance | MJ/m^2/day | total (direct + diffuse) irradiance on a horizontal plane at the surface, all-sky ("GHI") | SOURCE | **1 deg x 1 deg** (CERES SYN1deg Ed4.2 from 2001-01-01; GEWEX SRB R4-IP 1984-2000; FLASHFlux for the latest ~3-4 months) | daily total from 3-hourly/hourly fluxes |
| `PRECTOTCORR` | Precipitation Corrected | mm/day | the average MERRA-2 bias corrected total precipitation at the surface | SOURCE | 0.5 deg x 0.625 deg (MERRA-2) | daily value of the corrected product |

Parameters therefore do **not** share a spatial resolution: the radiation grid (1 degree) is about twice as coarse in latitude and 1.6 times
in longitude as the meteorological grid. Fill value: `-999.0` (response header `fill_value`); none occurs in the frozen data.
A "SOURCE" tag in the dictionary means the value is taken from the source product, "POWER" means POWER computes it.

## 3. Frozen dataset `data/weather/prey_veng_angkor_tret_2019_2023/`

| File | Content | SHA-256 |
|---|---|---|
| `power_raw_response.json` | bytes exactly as received (213,253 B) | `71d9db898c8bc5a22bd0867395c4d41ae8d6b7eb9e284c5e103668b047ba7cc0` |
| `request.json` | endpoint, canonical query, cache key `85c6ab40...357b` | `ec3d8fd0a7beb727736c026d2d0295021b4e4ab7a67313c6acccc38af5dde811` |
| `retrieval_metadata.json` | request URL, HTTP 200, retrieved 2026-11-08T08:14:42Z, 1 attempt, API v2.10.3, sources, units, POWER grid elevation | `7d9f889d4e7e3ac3ff592355129fd13a246c7a36774b0ce08fdcf8ed8e950c74` |
| `weather_daily.csv` | processed daily table (below) | `22ee20e62a30df6afef692b20ac08820206064b7054c1c8c60f3cbb2f9730e67` |
| `quality_report.json` | QA report: PASS with warnings (2 flagged rain days, 0 hard errors) | `f207b2505d9f7b399a37a7ed7231318ae775a67729a5f645818f1cb7e2f67a1e` |
| `parameter_metadata.json` | official dictionary entries + project notes | `d3bbf84da6f0b418ef2a15dea9d8dcb1fd5924e9a2d58d34957d427fbb7b8515` |
| `location_verification.json` | province/district/commune point-in-polygon, dataset hashes | `6b593c949542940805692ba9162e87d534abc5199a6011b967c21537b77c8839` |
| `location_matched_features.geojson` | the three matched polygons | `95d7341ae8e791c996d1a408ba26331a6e3a658c9ebfa2edea5b9caddd48d355` |
| `elevation_verification.json` | Copernicus DEM sampling | `519580f6b929949c02932bd4bf7a6762b0ffa65e103fdf1f49de178559062398` |
| `site.json` | site record, candidate status, Day 1 failure reference | `e6033a977f6ad94d97eed3afd0a38ca5c69a53e772bc37bebe17de713d011015` |
| `MANIFEST.sha256` | `sha256sum`-style list of the files above | (self) |

Verify: `sha256sum -c MANIFEST.sha256` inside the folder, or `ricetwin.weather.dataset.verify_manifest()` (tested).

### `weather_daily.csv` columns (1,826 rows, ascending, one per calendar day)

| Column | Unit | Meaning |
|---|---|---|
| `date` | ISO date | LST calendar day as delivered by POWER |
| `doy` | 1-366 | day of year (2020-02-29 = 60) |
| `T2M_MAX`, `T2M_MIN`, `T2MDEW` | C | as delivered (see section 2) |
| `RH2M` | % | as delivered |
| `WS2M` | m/s | as delivered |
| `ALLSKY_SFC_SW_DWN` | MJ m-2 day-1 | as delivered; used as `Rs` |
| `PRECTOTCORR` | mm/day | as delivered |
| `t_mean_c` | C | (Tmax+Tmin)/2 |
| `es_kpa`, `ea_kpa`, `vpd_kpa` | kPa | Eq. 12; Eq. 14 with `T2MDEW`; `es-ea` |
| `ra_mj_m2_day`, `rso_mj_m2_day` | MJ m-2 day-1 | extraterrestrial and clear-sky radiation |
| `rs_rso_raw` | - | `Rs/Rso` before the FAO <= 1 limit |
| `rn_mj_m2_day` | MJ m-2 day-1 | net radiation |
| `u2_used_m_s` | m/s | wind used (equals `WS2M`; floor 0.5 m/s if needed) |
| `u2_floor_applied`, `rs_rso_limited_to_1` | 0/1 | flags (all 0 in this dataset) |
| `eto_mm_day` | mm/day | **primary** FAO-56 PM ETo (Eq. 14, `T2MDEW`) |
| `eto_rhmean_eq19_mm_day` | mm/day | sensitivity: Eq. 19 with `RH2M` |
| `eto_tdew_eq48_mm_day` | mm/day | sensitivity: Eq. 48, Tdew = Tmin |

Floats are written with Python `repr` (shortest round-trip). Tests compare recomputed values at relative tolerance 1e-9, not byte equality.

## 4. Documentation pages read (2026-11-08)

* POWER OpenAPI spec (daily): https://power.larc.nasa.gov/api/temporal/daily/openapi.json - request parameters, `time-standard` LST (default) | UTC, status codes 200/422/429/500/503.
* Parameter dictionary endpoint (above).
* FAQ Data / Solar / Meteorology / Other: https://power.larc.nasa.gov/docs/faqs/ - latency "2-3 days for meteorological parameters and 5-7 days for solar"; hourly -> daily averaging; "MERRA-2 ... 0.5 x 0.625"; "SRB/FLASHFlux ... 1/2 x 1/2"; time standards (LST/UTC, LST default for hourly and daily).
* Methodology / Data sources (meteorology; energy fluxes): https://power.larc.nasa.gov/docs/methodology/ - MERRA-2 on a 1/2 x 5/8 degree grid; GEOS-IT appended near real time and overwritten by MERRA-2 later; PRECTOTCORR is the observationally corrected precipitation; solar from CERES SYN1deg Ed4.2 (from 2001-01-01) on a 1 x 1 degree grid, daily SW all-sky RMSE 13.5 % vs BSRN (SYN1deg Ed4.1, 2000-2020).
* Communities (AG): "All parameters are provided on the original resolution grid, which is dependent on the parameter."
* Referencing: https://power.larc.nasa.gov/docs/referencing/.
* Not found/read: a dedicated page for the WS2M derivation; a numeric uncertainty for PRECTOTCORR; the `/docs/methodology/meteorology/` and `/docs/methodology/data-sources/` URLs listed in `llms.txt` return 404.

## 5. Attribution and reference text

POWER asks that publications include both a "POWER's Reference" and a "POWER's Data Reference" and that references include service name, version and access date.

> **POWER's Reference (quoted from the referencing page):** "The data was obtained from National Aeronautics and Space Administration (NASA) Langley Research Center's Prediction Of Worldwide Energy Resources (POWER) project funded through the NASA Earth Science Division."
>
> **POWER's Data Reference (template on the page: "The data was obtained from the POWER Project's Hourly 2.x.x version on YYYY/MM/DD."), adapted to this dataset:** "The data was obtained from the POWER Project's Daily 2.10.3 version on 2026/11/08."

(The words "Daily 2.10.3" replace the template's "Hourly 2.x.x"; the page was read through an automated summariser, so the exact current wording should be re-checked against https://power.larc.nasa.gov/docs/referencing/ before publication.)

Other data used for **site verification only** (not in the crop model):
* Administrative boundaries: Open Development Cambodia, "Basemap of Cambodia (2014)"; originally OCHA via HDX, from the Department of Geography, MLMUPC; licence CC BY (HDX CC BY 4.0).
* Elevation: Copernicus DEM GLO-30 (Public) via AWS Open Data (2021 release). The licence's required acknowledgement wording has **not** been verified yet (Day 19 task).

These weather data are **not measurements from any farm**. They are gridded estimates for the cell containing the site.


---

# Day 4 - Engine daily output (AquaCrop-OSPy 3.1.0 -> RiceTwin contract)

Source of every row: the installed engine (`timestep/outputs_when_model_is_finished.py`, `run_single_timestep.py`, solution modules). The contract is `ricetwin.crop_engine.models`
(`SimulationResult.daily`); arrays are columnar, one value per simulated day, all sharing `daily.dates`.

## Water fluxes (engine `water_flux` -> `daily.water`)

| Contract field | Engine column | Unit | Meaning |
|---|---|---|---|
| `ponded_water_mm` | `surface_storage` | mm | free water above the soil retained by bunds, end of day (0 .. bund height) |
| `root_zone_water_mm` | `Wr` | mm | water in the current root zone (sum of theta x dz x 1000 over the rooted compartments) |
| `irrigation_reported_mm` | `IrrDay` | mm | gross irrigation of the day (method `net`: net amount) |
| `irrigation_to_field_mm` | derived | mm | `IrrDay x efficiency` (method `net`: `IrrDay`) |
| `infiltration_mm` | `Infl` | mm | infiltration reported by the engine (rain + effective irrigation - runoff); **internal transfer, not a balance term** |
| `runoff_mm` | `Runoff` | mm | surface runoff: curve-number runoff (no bunds) and bund overtopping |
| `deep_percolation_mm` | `DeepPerc` | mm | drainage leaving the bottom of the modelled profile (1.2 m) |
| `tile_drainage_mm` | `TileDrain` | mm | lateral tile outflow (0 unless enabled) |
| `capillary_rise_mm` | `CR` | mm | 0 without a water table |
| `groundwater_inflow_mm` | `GwIn` | mm | 0 without a water table |
| `soil_evaporation_mm` / `_potential_mm` | `Es` / `EsPot` | mm | actual / potential evaporation (ponded water evaporates first) |
| `transpiration_mm` / `_potential_mm` | `Tr` / `TrPot` | mm | actual / potential transpiration (includes the part drawn from ponded water) |
| (not exposed) | `z_gw`, `time_step_counter`, `season_counter`, `dap` | - | NaN without water table / indices |

## Soil water (engine `water_storage`)

| Contract field | Engine columns | Unit | Meaning |
|---|---|---|---|
| `soil_water_content_m3_m3[day][k]` | `th1 .. th12` | m3 m-3 | volumetric water content of compartment k (0.1 m each), end of day |
| `soil_water_mm` | derived | mm | `sum(theta x thickness x 1000)` |
| `total_storage_mm` | derived | mm | `soil_water_mm + ponded_water_mm` |
| `storage_change_mm`, `external_input_mm`, `external_output_mm`, `water_balance_residual_mm` | derived | mm | balance terms of `ricetwin.crop_engine.water_balance` |

## Crop growth (engine `crop_growth` -> `daily.crop`)

| Contract field | Engine column | Unit | Meaning |
|---|---|---|---|
| `days_after_planting` | `dap` | day | 1 on the planting day |
| `growing_season` | `growing_season` (water_storage) | bool | true on every day of a single-season run |
| `gdd_c_day`, `gdd_cumulative_c_day` | `gdd`, `gdd_cum` | degC day | daily and cumulative growing degree days (method 3, Tbase 8, Tupp 30) |
| `root_depth_m` | `z_root` | m | effective rooting depth (0.3 -> 0.5 m) |
| `canopy_cover_fraction` | `canopy_cover` | 0-1 | green canopy cover of the ground |
| `canopy_cover_no_stress_fraction` | `canopy_cover_ns` | 0-1 | canopy cover without water stress |
| `biomass_g_m2`, `biomass_no_stress_g_m2` | `biomass`, `biomass_ns` | g m-2 | above-ground dry biomass (t ha-1 = /100) |
| `harvest_index`, `harvest_index_adjusted` | `harvest_index`, `harvest_index_adj` | 0-1 | reference and stress-adjusted harvest index |
| `dry_yield_t_ha`, `fresh_yield_t_ha`, `yield_potential_t_ha` | `DryYield`, `FreshYield`, `YieldPot` | t ha-1 | `biomass/100 x HI_adj`; fresh = dry / (YldWC/100) with YldWC = 90 %; potential = `biomass_ns/100 x HI` |

## Season summary (engine `final_stats` + sums)

`Dry yield (tonne/ha)`, `Fresh yield (tonne/ha)`, `Yield potential (tonne/ha)`, `Seasonal irrigation (mm)` -> `summary.*`; the final statistic equals the last daily value (checked at run time).
Derived: `evapotranspiration_mm = Es + Tr`; water productivity (kg m-3) = `yield_t_ha x 100 / (rain + gross irrigation in mm)` (and per ET). **Not available from the engine** (so not in the contract):
stress coefficients (Ksw, Kst), growth-stage index, soil salinity/fertility, groundwater level.

## Engine input -> weather dataset column

`MinTemp <- T2M_MIN`, `MaxTemp <- T2M_MAX`, `Precipitation <- PRECTOTCORR`, `ReferenceET <- eto_mm_day` (FAO-56 PM computed on Day 3). Order is positional (see SCIENTIFIC_METHOD).


---

## Day 8 - Scenario comparison contract

Source of truth: `backend/src/ricetwin/scenarios/models.py` and `economics.py` (JSON Schema exported to `frontend/src/contracts/simulation_comparison.schema.json`).

| Object | Fields (units in the names or in `MetricValue.unit`) |
|---|---|
| `ComparisonRequest` | `planting_date` (ISO date, optional), `engine_crop`, `scenarios` (NORMAL mandatory), `economics` (optional `EconomicsInputs`) |
| `ScenarioDefinition` | `scenario_id`, `name`, `description`, `kind` (`BASELINE_REFERENCE` / `CONTROLLED_STRESS_TEST`), `rainfall` = `RainfallTransformation` {`kind`, `factor`, `first_day_after_planting`, `last_day_after_planting`, `description`} |
| `ScenarioManifestEntry` | engine name/version/basis, `model_status`, `calibration_status`, weather dataset id/source/raw hash, `original_weather_sha256`, `transformed_weather_sha256`, crop, soil, field (bunds), irrigation, initial water, CO2, planting date, simulation start/end, the rainfall transformation and its resolved calendar dates, `input_sha256`, `result_sha256`, `cache_key`, limitations |
| `ScenarioManifest` | dataset id, raw hash, engine, `entries`, `manifest_sha256` |
| `MetricValue` | `id`, `label`, `group`, `unit`, `value` (null if unavailable), `available`, `unavailable_reason`, `definition` |
| `MetricDelta` | `id`, `absolute`, `percent` (each null with a reason when undefined) |
| `ComparisonSeries` | `dates`, `day_after_planting`, `channels` [{`id`, `label`, `unit`, `transformation`, `by_scenario` [{`scenario_id`, `values` (null = no record)}]}] |
| `EconomicsInputs` / `EconomicsResult` | USD; `price_per_kg_usd`, per-hectare costs (seed, fertilizer, labor, irrigation, other), `area_ha`, `yield_basis`; result: harvest quantity (kg), gross revenue, cost lines, total cost, profit, profit per ha, break-even price, formulas, `status` = `ILLUSTRATIVE_ESTIMATE` |
| `ScenarioOutcome` | definition, manifest entry, `simulation_id`, provenance (Day 7), the complete `SimulationResult`, metrics, `deltas_vs_normal`, economics |
| `ComparisonReport` | `comparison_id` (= `cmp_` + first 20 hex of `report_sha256`), request echo, economics inputs and whether they are defaults, manifest, outcomes (NORMAL first), series, `statements`, `limitations`, `report_sha256` |

Hashes cover content only: run-specific timestamps and wall time are excluded, so identical inputs give identical `report_sha256`.

Metric ids and units: see `docs/scenarios/METRIC_DEFINITIONS.md`. Series channels: biomass (g/m2), canopy cover (fraction), ponded depth (mm), daily rainfall / Tr / Es / runoff / deep percolation (mm/day), dry yield to date (t/ha), and cumulative rainfall, ET, runoff, deep percolation (mm).

Exports (all generated by `scenarios/exports.py`, all begin with / contain the provenance header): `summary_csv` (one row per scenario and metric, with delta columns), `daily_csv` (date, day after planting, one column per channel and scenario, units in the header), `manifest_json`, `report_json`.

## Day 9 - Decision lab contract (`backend/src/ricetwin/decision/models.py`)

| Object | Field | Unit | Meaning |
|---|---|---|---|
| `IrrigationStrategy` | `method` | - | `rainfed` / `fixed_schedule` / `threshold` |
| | `schedule[].date`, `.depth_mm` | ISO date, mm | gross depth applied that day (engine `Schedule`) |
| | `threshold.soil_moisture_targets_pct[4]` | % TAW | engine `SMT` per growth stage |
| | `max_depth_per_event_mm` | mm/day | engine `MaxIrr` |
| | `season_water_budget_mm` | mm/season | engine `MaxIrrSeason` (gross); null = no cap |
| | `application_efficiency_pct` | % | engine `AppEff` |
| | `initial_conditions.soil_water_per_layer`, `.initial_ponding_mm` | SAT/FC/WP, mm | initial state of both soil layers; standing water on the planting day |
| `OptimizationRequest` | `yield_retention_target` | fraction (0, 1] | alpha |
| | `season_water_budget_mm` | mm | I_budget (gross) |
| | `context.weather_scenario` | - | Day 8 weather definition |
| | `search` | - | grid ranges (see OPTIMIZATION_METHOD) |
| | `water_cost.cost_per_mm_per_ha_usd` | USD/(mm.ha) | illustrative variable irrigation cost |
| `StrategyOutcome` | `irrigation_gross_mm` | mm | sum of daily `irrigation_reported_mm` (the decision variable) |
| | `irrigation_to_field_mm` | mm | gross x efficiency |
| | `planned_irrigation_mm` | mm | schedule total as written (may exceed the applied amount) |
| | `season_cap_reached` | bool | applied >= cap - 1e-6 mm |
| | `water_productivity_kg_m3` | kg/m3 | yield x 1000 / ((rain + gross irrigation) x 10) |
| | `mean_ponded_depth_mm`, `max_ponded_depth_mm` | mm | over the simulated days |
| `CandidateEvaluation` | `yield_ratio_vs_baseline` | fraction | Y / Y_baseline (null when Y_baseline = 0) |
| | `feasible`, `meets_yield_target`, `within_budget`, `infeasibility_reasons` | - | constraint evaluation |
| | `pareto_optimal`, `dominated_by` | - | Pareto analysis |
| | `input_sha256`, `result_sha256`, `weather_series_sha256` | hex | provenance of the executed run |
| `EconomicsSummary` | `estimated_revenue_usd`, `irrigation_cost_usd`, `other_farming_costs_usd`, `estimated_total_cost_usd`, `estimated_net_profit_usd` | USD | ILLUSTRATIVE ESTIMATES from the shared calculator |
| `AppliedIrrigationEvent` | `date`, `day_after_planting`, `gross_mm`, `to_field_mm` | | a day on which the engine irrigated (field average) |
| `OptimizationReport` | `status` | - | `FEASIBLE_STRATEGY_FOUND` / `NO_FEASIBLE_STRATEGY` / `BASELINE_YIELD_ZERO` |
| | `performance` | count, s | engine executions, cache hits and misses, wall time (excluded from `report_sha256`) |
| | `optimization_id` | - | `opt_` + the first 20 hex characters of `report_sha256` |

Exports (`POST /api/decisions/export/{kind}`): `strategy_json`, `candidates_csv` (one row per candidate, 41 columns including hashes), `optimization_json` (the whole
report), `pareto_csv` (frontier rows in order), `comparison_report` (Markdown: selected / yours / baseline / NORMAL, full hashes, applied events, assumptions, units, limitations).

## Day 10 - Reference statistics, observations and sensitivity (`backend/src/ricetwin/calibration/`)

| Object / file | Field | Unit | Meaning |
|---|---|---|---|
| `data/reference/cambodia_agriculture/SOURCES.json` (`DataSource`) | publisher, dataset_name, dataset_version, publication_date, reference_period_*, geographic_coverage, sampling_design, unit_of_analysis, rice/season classification, yield_definition, measurement_units, moisture_basis, access_conditions, attribution, files[] (url, sha256, size_bytes, retrieved_utc) | | the source register |
| `cas_rice_reference_statistics.csv/json` (`ReferenceStatistic`) | `area_planted_ha`, `area_harvested_ha` | ha | as published |
| | `quantity_paddy_t` | t | self-reported paddy harvested, moisture unknown |
| | `yield_published_t_ha` | t/ha | published "kg per ha harvested" / 1000 |
| | `yield_from_quantity_t_ha` | t/ha | quantity / area harvested (consistency check only) |
| | `rice_type`, `season`, `yield_basis`, `moisture_basis`, `geography_level`, `cell_reference`, `source_file_sha256` | | classification and traceability |
| `quality_report.json` (`QualityIssue`) | severity, code (MISSING_VALUE, DUPLICATE, UNKNOWN_GEOGRAPHY, HARVESTED_EXCEEDS_PLANTED, YIELD_INCONSISTENT, PROVINCE_ABSENT, REFERENCE_PERIOD_LABEL_*), where, message | | ingestion quality |
| `comparability_assessment.json` (`Assessment`) | label, dimensions[] (name, status match/partial/blocking, reason), `model_at_reference_basis_t_ha`, `ratio_model_to_reference`, `usable_for_calibration` (always false) | t/ha | comparison with the baseline |
| `FieldSeasonObservation` | see `docs/calibration/OBSERVATION_SCHEMA.md` (all units in field names) | | future Level 3 data |
| `sensitivity_report.json` (`Experiment`) | `parameter_changes`, `configuration_sha256`, `input_sha256`, `weather_series_sha256`, `engine_version`, `result_sha256`, `outputs`, `relative_change_vs_baseline`, `normalized_sensitivity` ((dY/Y)/(dP/P)), `status` | | one experiment |
