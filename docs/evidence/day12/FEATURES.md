# Day 12 features and limitations

## Completed
| Feature | Where | Data |
|---|---|---|
| Days after planting, of the season length | Crop panel | `daily.crop.days_after_planting`, `summary.season_length_days` |
| Growth stage with a stage strip (done / current / upcoming / not reached) | Crop panel | derived from engine phenology (display convention) |
| Canopy cover and % of the no-stress canopy; chart with both series | Crop panel | `canopy_cover_fraction`, `canopy_cover_no_stress_fraction` |
| Biomass (g/m² and t/ha) and % of no-stress; chart | Crop panel | `biomass_g_m2`, `biomass_no_stress_g_m2` |
| Harvest index, dry grain so far, grain-formation chart | Crop panel | `harvest_index_adjusted`, `dry_yield_t_ha` |
| Root depth, thermal time | Crop panel | `root_depth_m`, `gdd_cumulative_c_day` |
| Standing water vs bund height; soil and root-zone water | Water panel | `ponded_water_mm`, `request.field`, `soil_water_mm`, `root_zone_water_mm` |
| Water stress (share of potential transpiration achieved) | Water panel | `transpiration_mm` / `transpiration_potential_mm` |
| Selected-day water balance: inputs, outputs, storage change, engine residual | Water panel | contract water terms, `storage_change_mm`, `water_balance_residual_mm` |
| Season-to-date rainfall, irrigation, evapotranspiration, runoff + percolation | Water panel | running sums of contract terms (end equals the season summary; tested) |
| Charts: daily flux (bars + ET line), storage, cumulative water | Water panel | contract arrays |
| Chart click selects the day for the 3D farm, timeline and panels | both | `dispatch({type:'select'})` |
| Help texts ("What do these indicators mean?", "How is the water balance calculated?") | both | - |
| Screenshots of the working interface (real engine run, day 53, 2021-08-06) | `screenshots/` | captured by `e2e/twin.spec.ts` |

## Limitations (also in `docs/LIMITATIONS.md`)
* The engine does not compute an irrigation requirement; rainfed runs say so. Irrigation strategies are evaluated in the Decision Lab.
* Growth stages are derived from model milestones for display; the engine has no stage variable.
* All values are PROVISIONAL, uncalibrated model outputs (yields potential-level, about 2x CAS means); not measurements, not forecasts.
* Not represented: fertilizer (nutrient) effects, waterlogging, pests, diseases, weeds, lodging; groundwater is not modelled.
* The daily twin is on the farm page only; the Scenario and Decision Labs do not show it yet.
* The 3D plant appearance follows canopy cover and the derived stage only (unchanged today).
* Browser verification today: GPU project only; the software-renderer project was not run.
