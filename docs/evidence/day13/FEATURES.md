# Day 13 features

## Interactive Scenario Lab (`/?view=lab`)
| Control | API field | Notes |
|---|---|---|
| Planting date | `planting_date` | 2019-01-01 to 2023-06-15 (frozen weather; 200 days needed after planting); invalid dates block the run with the reason |
| Crop representation | `engine_crop` | PaddyRice (calendar, 104 days) or PaddyRiceGDD (thermal time); default parameters, uncalibrated |
| Weather scenarios | `scenarios` | NORMAL always included; DROUGHT and EXCESS WATER optional; synthetic ones labelled |
| Irrigation | (not a field of this endpoint) | stated as rainfed; link to the Decision Lab |
| Economics assumptions | `economics` | existing editor; carried into a re-run with new settings |

* Only non-default fields are sent (untouched lab: `{}`). The settings of a loaded result are read from the server report, and Run is enabled only when the form
  differs. Loading, error ("no data is shown") and invalid-input states exist. The run's settings are shown with the result.

## Run comparison
* "Keep this run for comparison" (up to 4; labels Run A, B... never reused); remove per run; one weather scenario at a time.
* Rows (source shown as tooltip): dry yield, biomass at harvest, crop duration, peak canopy, season rainfall, season irrigation, evapotranspiration, ET water
  productivity, illustrative profit (all server metrics / economics), and transpiration achieved = sum(Tr) / sum(potential Tr) (derived). Differences against the
  first kept run.
* Charts aligned by **days after planting**: canopy cover, biomass, cumulative evapotranspiration.
* Explanation built from the numbers: yield difference, rainfall difference, transpiration achieved, duration, and (when the planting years differ) the engine's
  CO2 adjustment; always ends with "responses of the PROVISIONAL model ..., not field-validated or guaranteed outcomes".

## Daily twin in the Lab
* The Day 12 crop-development and paddy-water panels for the **active scenario**, inside the same `SimulationProvider` as the Lab's 3D farm: switching scenario or
  day updates the farm, the timeline and the panels together (tested).

## Agricultural overview (`/?view=overview`, new navigation entry "Overview")
| Card | Figures (source) |
|---|---|
| Crop | planting date, day after planting of the season length, progress bar, derived stage + stage strip |
| Weather | selected-day Tmax, Tmin, rain, ETo; season mean Tmax/Tmin, rainfall, ETo (NASA POWER, not station data) |
| Water | standing water, soil water, water input to date and season (rain + irrigation entering the field), transpiration achieved today and season |
| Production | server dry yield (uncalibrated), biomass at harvest and on the day, ET water productivity (server metric), rain+irrigation water productivity (engine summary) |
| Economics | server revenue, costs, profit, break-even price; price, area and cost lines listed; "ILLUSTRATIVE" label and the server's statement |
* Settings: planting date, crop, weather scenario (requested as NORMAL + that scenario). The default season loads once on opening; later runs on request.
* Charts: temperature, rainfall + reference ET, canopy cover with stages; clicking selects the day.

## Limitations
* The Scenario Lab compares rainfed runs only (the endpoint has no irrigation input); irrigation strategies remain in the Decision Lab.
* No crop parameter can be changed in the interface (only the two engine crop files): parameters are default and uncalibrated (ADR-002).
* Kept runs live in the browser page only (lost on reload); exports remain per run.
* Economics are placeholders; the overview uses the defaults unless edited in the Scenario Lab (the overview has no editor).
* The overview's water-stress figures are model ratios, not measured stress.
* Browser verification on the GPU project only; the software-renderer project was not run (G9 open issue).
