# User guide - 3D farm, Scenario Lab and Decision Lab

Start the API and the web app as described in the [README](../README.md#running), then open `http://127.0.0.1:5173/`. The header has a health light ("API: ok")
and links to the three views. Everything you see is either **synthetic** (labelled so on screen) or the output of the **PROVISIONAL, uncalibrated** crop model.
Nothing here is a measurement from a farm, and nothing is agricultural advice. See [LIMITATIONS.md](LIMITATIONS.md).

## 1. The 3D farm (`/`)

**Choose the data.** In "Data source":
- *Synthetic demonstration (no crop model)* is a fixed, illustrative season that opens first and is always labelled
  `SYNTHETIC DEMONSTRATION DATA - NOT MEASURED FARM OBSERVATIONS`.
- *Local scientific simulation (AquaCrop-OSPy)* runs the crop model on the frozen NASA POWER weather of the Prey Veng study point. Press **Run** to start it.

The panel then shows the provenance of the result: engine and version, model status, weather dataset and hashes, and the limitations. **Clear result** removes it.
If the server fails, the page shows the error and **no data**: synthetic data are never substituted for a failed scientific run.

**Move through the season.**
- The timeline slider, the date field and the previous/next-day buttons select one day.
- Play and pause animate the season.
- The date display and "Selected day" panel show that day's simulated values: growth stage, canopy cover, biomass, ponded water, rain, evapotranspiration and
  irrigation.

**What the 3D scene means.**

| You see | It comes from | Notes |
|---|---|---|
| Water surface in the plots | `ponded_water_mm` of the selected day | drawn **3x higher** than real (documented exaggeration) so that a few mm are visible; hidden when there is no ponding |
| Rice plant size and form | canopy cover and the growth stage derived from the phenology milestones | 4 stylised stages; plants are not botanically modelled |
| Inflow marker at the canal | irrigation on that day | Decision Lab runs only (the scientific baseline is rainfed) |
| Drainage streams at the south bund | overtopping runoff on that day | |
| Haze over the field | evapotranspiration relative to the season's maximum | |
| Palms, tree line, houses, people, mist, sunrise sky, outer fringe of rice | **decorative, not simulated** | labelled in the scene overlay |

The six plots are visual subdivisions of **one** field-average simulation; they are not separate fields.

**Daily crop and paddy-water twin (below the 3D scene; scroll down).** Two panels follow the selected day, and a click on any of their charts selects that day for
the whole page, including the 3D farm.

*Crop development:*
- days after planting and the derived growth stage, with a strip showing which stages are done, current, upcoming or not reached;
- canopy cover and above-ground biomass, each compared with what the model would grow without water stress (a gap between the lines means water stress);
- harvest index, dry grain so far (with the season result, uncalibrated), root depth and thermal time;
- charts of canopy, biomass and grain formation, with the derived stages shaded behind them.

*Paddy water balance:*
- standing water against the bund height, soil water, and water stress, shown as the share of potential transpiration the crop achieved;
- the selected day's water in (rain, irrigation entering the field) and out (transpiration, evaporation, runoff, deep percolation), and the resulting change in
  stored water;
- the engine's balance check, shown as "closes" or "DOES NOT CLOSE";
- season-to-date totals, and charts of daily fluxes, stored water and cumulative water.

Every value shows its source field as a tooltip. The engine computes no irrigation requirement: rainfed runs say so, and irrigation strategies are tried in the
Decision Lab.

**Camera.** Drag to orbit. **Overview** and **Top view** are camera presets. Click a plot to select it; the plot inspector then shows that plot (same values as the
field average). If the browser has no WebGL 2, the page says so, and the timeline and daily values still work.

## 2. Scenario Lab (`/?view=lab`)

The lab runs three **controlled stress tests** of the same season and compares them:

| Scenario | What changes | What it is not |
|---|---|---|
| NORMAL | nothing: the real NASA POWER weather of 2021, rainfed, bunds 150 mm, 40 mm initial ponding | not a forecast |
| DROUGHT | rainfall set to 0 on days 30-75 after planting | not an observed drought |
| EXCESS WATER | rainfall doubled on every day | the engine has no waterlogging response, so yield **cannot** fall; flooding indicators are shown separately |

Steps:
1. Press **Run**. The server executes the three scenarios.
2. Pick the active scenario. The one 3D farm, the timeline and the daily values switch to it, and the selected date is kept.
3. Read the agricultural indicators and charts (yield, biomass, canopy, ponding, water balance, cumulative water). Click a chart to select that day.
4. "All metrics, every scenario" is the full table, with each scenario's definition.
5. **Illustrative economics (USD):** the price and cost fields are editable placeholders, not Cambodian market data. Changing them recalculates in place.
6. **Download:** four files (summary CSV, daily CSV, report JSON, manifest JSON) carrying provenance, hashes, units and limitations.

## 3. Decision Lab (`/?view=decision`)

The lab evaluates irrigation strategies with the real engine and picks the one that uses the least simulated irrigation while keeping a chosen share of a reference
yield, within a water budget. It is labelled **SIMULATED EXPERIMENT - NOT AGRICULTURAL ADVICE**.

1. **Challenges A, B and C** load ready-made settings (save water while keeping 95 %; a 100 mm budget; yield-water-profit trade-off at 85 %). You can edit everything
   afterwards.
2. **Weather for the season:** NORMAL, DROUGHT or EXCESS WATER, as in the Scenario Lab.
3. **1. Irrigation strategy:**
   - *Optimized (candidate search)* lets the lab search a bounded grid of threshold strategies.
   - Or evaluate your own: *Rainfed*, *Soil-moisture threshold* (targets per growth stage, as % of available water, plus maximum depth per event and application
     efficiency) or *Fixed schedule* (dated events).
   - Methods the engine has but the lab does not support are listed with the reason.
4. **2. Water available this season:** the seasonal irrigation budget in mm (gross).
5. **3. Yield to keep:** the yield-retention target in % of the full-irrigation reference.
6. **Run candidate evaluation.** Every candidate is a full engine run; repeated identical requests come from the cache.

Reading the results:
- **Optimization results:** each candidate with its irrigation, yield, retention, feasibility and Pareto status.
  - `NO_FEASIBLE_STRATEGY` means no candidate met the target within the budget. Nothing is relaxed silently.
  - The selected strategy is the best **within the evaluated, bounded set**, not a global optimum.
- **Pareto chart:** the trade-off between irrigation and yield. Click a point to inspect that candidate; it is re-run in full and its hash must match.
- **Show in the 3D farm:** switch the farm between *Selected strategy*, *Your strategy*, *Full-irrigation reference*, *NORMAL (rainfed)* and an inspected candidate.
  Water, the inflow marker and the timeline's irrigation ticks follow the chosen run, and the calendar date is kept.
- **Compare strategies (vs NORMAL), Illustrative economics, Download** (five files), and **Statements and limitations**.

## 4. Things to keep in mind

- Simulated yields are potential-level values, about 2x the official Cambodian averages, and not calibrated.
- With standing water, the model's yield hardly reacts to weather; weather matters mainly through water stress ([robustness method](robustness/ROBUSTNESS_METHOD.md)).
- Fertilizer, pests, diseases, weeds, lodging and flood damage are not simulated.
- Simulated water savings are not real-world savings.
