# Multi-year and planting-date robustness (requirements SCI-9, SCI-10) - method and findings

Status: **ROBUSTNESS SWEEP, NOT A VALIDATION.** The engine is the PROVISIONAL, uncalibrated AquaCrop-OSPy 3.1.0 baseline (ADR-002). No simulated value is compared with an
observation; no parameter is changed or fitted. Results tables: `ROBUSTNESS_RESULTS.md` (generated). Evidence: `docs/evidence/day11/robustness_report.json` (every cell,
with input, weather and result hashes) and `robustness_cells.csv`.

Code: `backend/src/ricetwin/robustness/sweep.py`; runner `backend/scripts/run_robustness.py [--check]`; tests `backend/tests/integration/test_robustness.py`.

## 1. What the sweep varies

| Dimension | Values | Source / kind |
|---|---|---|
| Weather year | 2019, 2020, 2021, 2022, 2023 (all five years of the frozen dataset) | NASA POWER daily values for the verified Prey Veng point (11.55 N, 105.47 E), as delivered; reanalysis / satellite-derived estimates for a grid cell, **not station observations and not field measurements** |
| Planting (transplanting) date | 15 May, 1 Jun, 15 Jun, 1 Jul, 15 Jul, 1 Aug of each year | sweep design for the wet season; **not** a surveyed Cambodian crop calendar |
| Rainfall pattern | NORMAL (the year's real POWER rainfall) and DROUGHT (the Day 4 **synthetic** transformation: rain x0 on days after planting 30-75) | interannual rainfall differences are real POWER data; the drought is synthetic and labelled `synthetic_transformation` in every cell |
| Crop-duration representation | PaddyRice (calendar days: fixed 104-day season) and PaddyRiceGDD (thermal time: season length follows temperature) | engine built-in crop files (ADR-001) |

Held constant (the documented baseline): rainfed, bunds 150 mm, 40 mm initial ponding, saturated puddled soil at transplanting, Paddy soil, default CO2 series.
Irrigation strategies are evaluated in the Decision Lab (baseline year only) and are **not** swept here. EXCESS WATER is not swept: the engine has no waterlogging response,
so its yield effect is zero by construction (Day 4).

## 2. How each cell is run

Every cell goes through exactly the path of `POST /api/simulations` (`SimulationService.scenario_inputs` + `run_prepared`): the same weather window rule (300 days after
planting, capped at the end of the dataset; at least 200 days required), validation, error codes and provenance check. A cell therefore equals the API result for the same
request (identical input and result hashes; tested on independent service instances). The documented 2021-06-15 NORMAL PaddyRice cell must reproduce the registered
baseline result hash `034c84e0...`, or the runner refuses to write anything.

* **NOT RUN, never extrapolated:** plantings after 15 June 2023 leave less than 200 days of weather before the dataset ends (2023-12-31); these 12 cells are recorded
  `NOT_RUN_INSUFFICIENT_WEATHER` with the reason. Statistics use executed cells only and state how many were not run.
* **QA flags:** a cell whose season contains a weather-QA warning day of the frozen dataset is flagged. The only warnings are 2020-06-14 and 2020-06-15 (286 and 391 mm/day,
  unexplained two-day event): the 12 seasons planted 15 May - 15 June 2020 are flagged `(QA)` in the tables.
* **Statistics:** mean, sample standard deviation (n-1), coefficient of variation, min, max; by planting date across years, by year across planting dates, and over all
  cells; paired DROUGHT - NORMAL change for the same crop, year and planting date.
* **Reproducibility:** the report hash covers every cell; `run_robustness.py --check` re-runs all 108 engine runs (about 20 s) and compares the committed files byte for byte.

## 3. Findings (model behaviour, not field evidence)

1. **Without water stress, weather does not change the simulated yield.** Within a year, NORMAL PaddyRice seasons that stayed ponded every day have the same yield to
   1e-9 t/ha (for example 7.32868 t/ha for all four fully ponded 2019 plantings) although their seasonal transpiration differs by up to 17 mm and their rainfall by
   hundreds of mm. Reason: AquaCrop normalises water productivity by ETo (biomass = WP* x sum(Tr/ETo)), so radiation, humidity and ETo cancel out when transpiration is
   not limited by water. Temperature had no measurable effect in these seasons either (identical yields across years once CO2 is held constant, finding 2); whether the
   crop file's temperature-stress responses could matter elsewhere was not examined.
2. **The year-to-year rise of NORMAL yields (7.33 -> 7.47 t/ha, 2019 -> 2023) is the engine's CO2 adjustment, not weather.** The engine takes the CO2 concentration of the
   planting year from its Mauna Loa table (415.0 ppm for 2019, 423.8 ppm for 2022). Verified on the raw engine: with CO2 held at 415 ppm, the 2019 and 2022 seasons
   planted on 15 June give the identical yield (7.32868 t/ha); with the default series 2022 gives 7.43831 (test
   `test_unstressed_yield_differences_between_years_are_the_co2_adjustment_only`).
3. **Weather matters through water stress.** Seasons that lose their ponding yield slightly less (2021-06-15: 91 of 104 days ponded, 7.32 instead of 7.40 t/ha; dry
   2023 seasons), and the synthetic DROUGHT window produces large, strongly year- and date-dependent losses (PaddyRice: mean -29 %, range -2 % to -99 %; two seasons
   end early when the canopy dies, 74-75 days). The drought response therefore depends on the real rainfall before and after the synthetic dry window.
4. **Crop duration:** PaddyRice always runs 104 days; under NORMAL weather PaddyRiceGDD runs 97-102 days depending on the temperatures of the year and date, and yields about
   0.4 t/ha less.
5. **Spread (SCI-10):** NORMAL PaddyRice over all 27 executed cells: mean 7.39 t/ha, CV 0.7 %; PaddyRiceGDD: 7.01 t/ha, CV 1.1 %. DROUGHT: CV 40-49 %.

## 4. What this does NOT show

* It does not show that real Cambodian yields are insensitive to weather. Finding 1 is a property of this engine configuration (ponded rainfed paddy, no nutrient, pest,
  disease, lodging, waterlogging or radiation-use response beyond normalised WP); real farms vary for many reasons the model does not represent.
* It is not a forecast, a validation or a calibration; yields stay potential-level and uncalibrated (about 2x the CAS national means).
* One grid point, one soil, one field configuration, five years; NASA POWER estimates are not station observations; the 2020 heavy-rain days are unexplained.
* The 2023 plantings after 15 June are missing (not enough weather in the frozen dataset).

## 5. Next steps that would add value

Extend the frozen dataset (more years, through the official POWER client and QA), sweep irrigation strategies across years with the Decision Lab service, and compare
with field observations once they exist (`docs/calibration/`).
