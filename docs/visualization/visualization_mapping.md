# Visualization mapping (contract field → scene)

Three vocabularies are kept apart: **scientific** (contract units, never modified), **scene** (metres, drawing quantities), **display** (strings). The adapter is `frontend/src/viz/sceneState.ts`; every constant is in `viz/units.ts`.
All inputs below are fields of the existing `SimulationResult` (contract 1.0.0). **No scientific variable is invented.**

| Contract field (`daily.…`) | Scientific value | Scene / visual quantity | Rule | Kind |
|---|---|---|---|---|
| `water.ponded_water_mm` | mm, copied unchanged | water plane height (m) | `mm / 1000 × 3` (×3 = documented vertical exaggeration). Hidden when ≤ 1e-6 mm or the request has no bunds. Never above the bund (`mm ≤ bund_height_mm` is guaranteed by the data; a test asserts it) | display transformation |
| `request.field.bund_height_mm` | 150 mm | bund height (m) | same `×3` | display transformation |
| `crop.canopy_cover_fraction` | 0–1, copied | plant scale 0.7–1.0 | `0.7 + 0.3 × clamp(cc / peak_canopy, 0, 1)`, `peak_canopy = summary.phenology.peak_canopy_cover_fraction` | visual proxy (the contract has **no plant height**) |
| `crop.biomass_g_m2` | g/m², copied | development indicator 0–1; plant tint | `biomass / summary.peak_biomass_g_m2`; leaves drawn up to 18 % darker at 1.0; shown as g/m² in the panel | visual indicator |
| `crop.days_after_planting` + `summary.phenology.*` + canopy | DAP (days) | visual stage (4 classes) | see below | **visual classification** |
| `water.transpiration_mm` (Tr) + `water.soil_evaporation_mm` (Es) | mm, copied | haze opacity | `0.04 + 0.5 × (Es+Tr)/max_season(Es+Tr)` | indicator |
| `water.runoff_mm` | mm, copied | spill streams at the southern bund | visible only if runoff > 0; width `0.4 + 2.2 × runoff/max_season(runoff)` m | indicator |
| `dates[i]`, `crop.days_after_planting[i]` | ISO date, DAP | date display, crop age | copied; date shown in UTC | display |
| `weather.rain_mm`, `weather.eto_mm`, `water.deep_percolation_mm` | mm, copied | shown in the day panel only | – | display |

**Not mapped (and not drawn):** soil water content, root depth, harvest index, yield, GDD, temperature, irrigation. Canal water level is decorative and fixed (labelled in code); it is **not** a simulated quantity.

## Visual stage classification (there is no `crop_stage` in the contract)
Boundaries, from the selected result (`viz/stage.ts`):

| Stage | Begins at | Basis |
|---|---|---|
| Seedling | planting | until canopy cover first reaches **25 % of the season peak** (a drawing convention) |
| Tillering | that DAP | until `phenology.harvest_index_build_start_dap` |
| Reproductive development | harvest-index build start | until `phenology.senescence_start_dap` |
| Ripening | senescence start | last simulated day |

* The phenology milestones are themselves **derived from the engine's daily outputs** (docs/SCIENTIFIC_METHOD.md), not engine fields.
* Missing milestone (`null`) → the stages after it are never entered (tested). Stages never go backwards (tested).
* For the synthetic fixture (HI build from DAP 65, senescence from DAP 73, seedling→tillering at DAP 22) this gives seedling 1–21, tillering 22–64, reproductive 65–72, ripening 73–104.
* **This classification is a drawing convention.** It does not assert real cultivar morphology, and the growth curve it reads is uncalibrated.

## Geometry per stage (`scene/farm/riceGeometry.ts`)
| Stage | Blades | Leaf length (m, ×plant scale) | Panicles |
|---|---|---|---|
| Seedling | 5 | 0.30 | none |
| Tillering | 9 | 0.55 | none |
| Reproductive | 11 | 0.85 | 5, erect, green-yellow |
| Ripening | 10 (yellowing, drooping) | 0.80 | 6, hanging, golden |

Invented shapes, deterministic, no assets.

## Zero and extreme values
* Zero ponding → water mesh `visible = false`, HUD reads `0.0 mm - no standing water`.
* Water at bund capacity → water plane top equals the bund top (ratio true).
* Zero runoff → no spill streams. No bunds → no water, no bunds.

## What is verified automatically
`viz/sceneState.test.ts` (40 mm → exactly 40 mm scientific / `0.04×3` m scene, inverse round-trip, bund ratio, no flooding above the bund, zero ponding, canopy monotone, stage order and boundaries, null milestones, index errors), and `e2e/farm.spec.ts` which reads the **real water mesh y-position** and the **real instanced-plant geometry** from the running scene and compares them with the fixture values.


## Day 14 realism pass: additional display mappings (`viz/sceneState.ts`, `viz/units.ts` VISUAL)

| Scene element | Contract fields | Mapping (display only) |
|---|---|---|
| Soil colour of the plot beds | `daily.water.soil_water_mm`, `ponded_water_mm` | `soilWetness` = (soil water - season minimum) / (season maximum - season minimum); 1 while water stands on the field (> 1e-6 mm); 1 throughout when the season's range is below `SOIL_RANGE_MIN_MM` = 10 mm. Colour runs linearly from dry clay `#a58a63` (0) to wet mud `#3e2d1c` (1); roughness 0.95 (dry) to 0.60 (wet). |
| Dry-soil cracks | same | `soilCracks` = 0 with standing water, otherwise (`CRACK_WETNESS` 0.5 - wetness) / 0.5, clamped to 0..1; crack overlay opacity = 0.9 x soilCracks, hidden below 0.01. The crack pattern itself is decorative (procedural Voronoi edges). |
| Leaf colour shift | `transpiration_mm`, `transpiration_potential_mm` | `waterStress` = 1 - Tr / Tr,potential (0 when the potential is zero); plant colour multiplier = biomass darkening d = 1 - 0.18 x biomass share, times (1, 1 - 0.12 s, 1 - 0.55 s): stressed leaves look yellow-grey. |
| Rice hill shapes | derived visual stage, canopy cover (unchanged) | richer procedural hills: leaf colour gradient base to tip, culms and panicles with grain clusters from heading; <= 150 triangles per hill. Natural variation between hills (brightness, green) is decorative. |
| Water ripples | none | decorative drifting normal map; the plane height is still `ponded_water_mm` x 3 / 1000. |
| Shadows | none | low-sun shadow maps on hardware renderers only; software renderers (SwiftShader, llvmpipe) keep them off. |

Verified by `viz/realismMapping.test.ts` (real engine run and controlled variants) and `e2e/realism.spec.ts` (the REAL material values equal the mapping of
independent API data on a ponded day, the season's driest day and a ripening day).

## Day 20 display mappings and drawing conventions

| Scene element | Rule | Source |
|---|---|---|
| Canopy layer opacity (`scene/farm/CanopyFill.tsx`) | `min(0.92, 1.1 x canopy_cover_fraction)` of the selected day; height 45 % of the stage's hill height x plant scale, never below the water | `daily.crop.canopy_cover_fraction` |
| Canopy layer colour | stage leaf colour (`HILL_SPECS`) with the same biomass/stress tint as the hills | as Day 14 |
| Worker activity (`viz/scenery.ts activityFor`) | seedling: transplanting; tillering: weeding; reproductive and ripening: inspecting; last 10 days: harvesting with sheaves and carrier | visual stage, `daysToSeasonEnd` |
| Hand tractor | shown at the seedling stage only, in a decorative field outside the farm | visual stage |
Hand-tractor and buffalo-plough operators appear with the seedling-stage equipment. Worker activity and equipment are **drawing conventions**: not model outputs,
not a labour estimate and not a recommended calendar. The photographic background is decorative, not a simulated or georeferenced site. The landscape is
Cambodia-inspired but is **not georeferenced** to the broad Google Maps country view;
the six selectable zones share one field-average simulation and are not separate measured plots. The soil colour and
crack opacity mappings of Day 14 are unchanged; only their textures changed (CC0 detail).
