# Metric definitions (Day 8, gate G7)

All metrics are computed by `backend/src/ricetwin/scenarios/metrics.py` **from the daily arrays the engine returned**, not copied from the season summary. Tests recompute every metric with a separate numpy implementation and compare, and also compare against the engine's own season summary.

## 1. Season rows and harvest-day handling
* The engine's daily output has one row per simulated day from the planting day to the **last simulated day**, which is the harvest day. The adapter removes the all-zero rows the engine writes after harvest, so the result holds only active season rows; metrics additionally use only rows flagged `growing_season`, so a stray post-harvest row can never enter a growth metric (tested by padding a result with inactive zero rows: every metric is unchanged).
* **Harvest values** (yield, biomass, duration) are the end-of-day values of the last active row. Its fluxes (rain, Tr, Es, runoff, percolation) **are included** in the totals; its end-of-day ponded depth is included in the mean and maximum.
* Active rows must be contiguous from the first day, otherwise the metrics are refused (it would not be a single season).
* **Harvest date**: reported in the manifest as the last simulated date (the engine's own harvest date is the end of that day, one day later).

## 2. Equation and units
* **ET = Tr + Es** (transpiration + soil evaporation), in mm. (Tr includes water drawn from ponded storage, as established by the Day 4 source inspection; no other evaporation term is reported by the engine.)
* **ET water productivity** = dry grain yield (kg/ha) / (ET (mm) x 10 m3/ha per mm), in **kg/m3**. Derivation: 1 mm of water over 1 ha = 10 m3, so ET in m3/ha = ET_mm x 10; yield kg/ha divided by m3/ha gives kg/m3. Defined only when ET > 0. Example from the real NORMAL run: 7322.8 kg/ha / (417.2 mm x 10) = 1.755 kg/m3.
* **Irrigation water productivity** = dry grain yield (kg/ha) / (irrigation (mm) x 10), in kg/m3. **Defined only when irrigation > 0.** The baseline is rainfed (0 mm irrigation), so this metric is **unavailable** (value null, with the reason), never infinite and never zero.

## 3. Metrics (the contract's `MetricValue`)
| id | Label | Unit | Group | Definition |
|---|---|---|---|---|
| `dry_yield_t_ha` | Dry grain yield | t/ha | crop | Dry grain yield on the harvest day (last simulated day), as returned by the engine. |
| `biomass_at_harvest_g_m2` | Biomass at harvest | g/m2 | crop | Above-ground dry biomass on the harvest day. |
| `crop_duration_days` | Crop duration | days | crop | Days after planting on the last simulated day (planting day = day 1). |
| `peak_canopy_cover_fraction` | Peak canopy cover | fraction (0-1) | canopy | Maximum daily green canopy cover over the season. |
| `peak_canopy_day_after_planting` | Day of peak canopy | days after planting | canopy | Day after planting of the first day with the maximum canopy cover. |
| `mean_canopy_cover_fraction` | Mean canopy cover | fraction (0-1) | canopy | Arithmetic mean of the daily canopy cover over the active season rows. |
| `total_rainfall_mm` | Total rainfall | mm | water | Sum of the daily rainfall given to the engine (after the scenario transformation) over the active season rows. |
| `total_irrigation_mm` | Total irrigation | mm | water | Sum of the water actually entering the field from irrigation (0 for the rainfed baseline). |
| `total_transpiration_mm` | Total transpiration (Tr) | mm | water | Sum of daily transpiration, including water drawn from ponded storage. |
| `total_soil_evaporation_mm` | Total soil evaporation (Es) | mm | water | Sum of daily soil evaporation. |
| `total_evapotranspiration_mm` | Total evapotranspiration (ET = Tr + Es) | mm | water | Total transpiration plus total soil evaporation. |
| `total_runoff_mm` | Total runoff | mm | water | Sum of daily runoff (bund overtopping). |
| `total_deep_percolation_mm` | Total deep percolation | mm | water | Sum of daily drainage below the modelled profile. |
| `mean_ponded_depth_mm` | Mean ponded depth | mm | water | Mean of the daily end-of-day ponded depth over the active season rows (days without ponding count as 0 mm). |
| `max_ponded_depth_mm` | Maximum ponded depth | mm | water | Largest daily end-of-day ponded depth. |
| `et_water_productivity_kg_m3` | ET water productivity | kg/m3 | productivity | Dry grain yield (kg/ha) divided by total ET converted to m3/ha (1 mm = 10 m3/ha). Defined only when ET > 0. |
| `irrigation_water_productivity_kg_m3` | Irrigation water productivity | kg/m3 | productivity | Dry grain yield (kg/ha) divided by irrigation applied (m3/ha). Defined only when irrigation > 0. |

## 4. Differences relative to NORMAL
For every metric the report gives `absolute` (scenario minus NORMAL) and `percent` (absolute / |NORMAL| x 100). Rules, all tested:
* percent only when the NORMAL value is **available and not zero**; otherwise `percent = null` with the reason ("the NORMAL value is zero: a percentage of zero is undefined");
* absolute only when **both** values are available; an unavailable value gives `null` with the reason, **nothing is substituted**;
* NORMAL against itself is 0 / 0 %.
Example: irrigation total is 0 mm in every scenario, so its percentage is unavailable (0 versus 0), while its absolute difference is 0.
The Day 4 helper `deltas_vs_baseline` returned 0 when the baseline was zero; the new code does not reuse it for that reason.

## 5. Values from the real run (`cmp_1cbe9f734e75a1ac817d`)
| Metric | NORMAL | DROUGHT | EXCESS WATER |
|---|---|---|---|
| Dry grain yield (t/ha) | 7.323 | 3.493 | 7.389 |
| Biomass at harvest (g/m2) | 1703.0 | 1073.2 | 1718.4 |
| Crop duration (days) | 104.0 | 104.0 | 104.0 |
| Peak canopy cover (fraction (0-1)) | 0.949 | 0.927 | 0.949 |
| Day of peak canopy (days after planting) | 73.0 | 48.0 | 73.0 |
| Mean canopy cover (fraction (0-1)) | 0.689 | 0.591 | 0.697 |
| Total rainfall (mm) | 898.0 | 503.0 | 1796.0 |
| Total irrigation (mm) | 0.0 | 0.0 | 0.0 |
| Total transpiration (Tr) (mm) | 327.0 | 207.5 | 330.0 |
| Total soil evaporation (Es) (mm) | 90.2 | 120.7 | 96.2 |
| Total evapotranspiration (ET = Tr + Es) (mm) | 417.2 | 328.2 | 426.2 |
| Total runoff (mm) | 187.5 | 0.0 | 1070.3 |
| Total deep percolation (mm) | 187.9 | 87.5 | 193.3 |
| Mean ponded depth (mm) | 79.5 | 17.7 | 114.6 |
| Maximum ponded depth (mm) | 148.6 | 130.7 | 148.6 |
| ET water productivity (kg/m3) | 1.755 | 1.064 | 1.734 |
| Irrigation water productivity (kg/m3) | unavailable | unavailable | unavailable |
