# Independent validation design (Day 10, gate G9)

Code: `backend/src/ricetwin/calibration/split.py`, `metrics.py`. No data exist to split yet.

## 1. Unit and independence

The unit is a **field-season** (`FieldSeasonObservation`). Daily rows of one season are NEVER split between calibration and validation: they are autocorrelated
and share the same field, weather and management, so a row-level split would leak information and inflate skill. The splitter refuses more than one record per
field and season.

| Design | Independent axes | Use |
|---|---|---|
| `field` | fields (all seasons of a field together) | spatial transfer to new fields |
| `farm` | farms and fields | transfer to new farms/management |
| `season` | seasons (weather years) | temporal transfer; **fields repeat** (weaker, stated in the split note) |
| `field_and_season` | fields AND seasons; mixed units excluded and listed | the strictest test; preferred once enough data exist |

Assignment is deterministic (SHA-256 of the group key and a recorded salt), independent of input order, and made before any model run. `check_isolation` proves that
no promised axis appears on both sides and that no record is lost or duplicated.

## 2. Comparisons planned (simulated vs observed, per field-season)

| Variable | Observation | Model output | Pairing | Metrics |
|---|---|---|---|---|
| Final dry grain yield | harvest weight at measured moisture, converted to 0 % | `summary.dry_yield_t_ha` | one value per field-season | MAE, RMSE, Bias, RE (R2 only with many fields) |
| Crop duration | transplanting/sowing to harvest dates | `summary.season_length_days` | one value | MAE, Bias |
| Canopy development | canopy cover series | `daily.crop.canopy_cover_fraction` | by date | RMSE, Bias, NSE (time series) |
| Biomass | dry biomass samples | `daily.crop.biomass_g_m2` | by date | RMSE, RE |
| Soil water | soil moisture at depth | `daily.water.soil_water_content_m3_m3` (layer at that depth) | by date | RMSE, Bias, NSE |
| Ponded depth | ponding gauge | `daily.water.ponded_water_mm` | by date | MAE, Bias, NSE |
| Water consumption | irrigation records (+ rain) | `daily.water.irrigation_reported_mm`, ET | season totals | Bias, RE |

## 3. Metrics and their limitations

| Metric | Limitation |
|---|---|
| MAE | no direction; scale-dependent |
| RMSE | dominated by large errors; scale-dependent; >= MAE |
| Bias | positive and negative errors cancel |
| Relative error | undefined for zero observations; unstable for small values |
| R2 | measures association, not agreement: a model that is 2 t/ha too high everywhere can have R2 = 1 (tested); needs >= 3 pairs and variation |
| NSE | undefined when observations do not vary; sensitive to outliers; suited to time series of one variable, not to a handful of yields |

Every metric returns `None` with a reason when undefined (never 0 or infinity) and reports the number of pairs used.

## 4. Acceptance thresholds

**None are defined.** Thresholds require the measurement uncertainty of the observations (crop-cut sampling error, moisture-meter accuracy, canopy-cover method error),
which does not exist yet. They will be set from that uncertainty and recorded BEFORE the validation run. The Day 1 placeholders for the FAO oracle comparison are a
different exercise (model-vs-model) and are not reused here.
