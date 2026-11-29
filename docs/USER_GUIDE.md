# User guide - 3D farm, Scenario Lab and Decision Lab

Start the demo with one command (`powershell -NoProfile -ExecutionPolicy Bypass -File scripts\start-demo.ps1`, see the [README](../README.md#quick-start-one-command-windows-powershell)),
or start the API and the web app by hand as described under [Running](../README.md#running), then open `http://127.0.0.1:5173/`. The header has a health light
("API: ok", with the service name and, from Day 19, the version, e.g. `v0.9.0`), links to the four views and the **Guided tour**. Everything you see is either **synthetic** (labelled so on screen) or the output of the **PROVISIONAL, uncalibrated** crop model.
Nothing here is a measurement from a farm, and nothing is agricultural advice. See [LIMITATIONS.md](LIMITATIONS.md).

## 0. Guided tour (Day 17)

Press **Guided tour** in the header (or open `/?view=overview&tour=0`). A card in a corner of the screen walks through 21 steps: the Overview (7), the 3D farm
(5), the Scenario Lab (5) and the Decision Lab (4). Each step outlines the real panel or control it explains and scrolls it into view.

- **Next / Previous** move one step; when the next step is on another page the button says so ("Next: Scenario Lab") and opens that page. The step is part of
  the address (`&tour=7`), so a page reload or a shared link keeps your place.
- **Exit tour**, **Finish the tour** or the **Escape** key leave the tour; the page stays where you are.
- Some steps offer a button such as **Run the crop model for me** or **Compare with a later planting date**. It uses the page's own controls, exactly as you
  could (choose an option, type a date, press Run), and the results come from the server as usual. If a control is unavailable, the card says so.
- Tags on each step say what kind of information it is about: SYNTHETIC (invented demonstration data), PROVISIONAL (uncalibrated crop model), ILLUSTRATIVE
  (assumed prices), REAL WEATHER (NASA POWER estimates, not farm measurements), DECORATIVE (scenery that is not simulated).
- The tour never shows numbers of its own: every value you read is on the page itself.
- Keyboard: focus moves to the step title on every step (a screen reader reads it); Tab reaches the card's buttons; Escape leaves.

### Presenter mode (Day 18)

For a talk, start with `scripts\start-demo.ps1 -Present 5` or `-Present 10`, or use the links on the tour's first card (`/?view=overview&tour=0&script=demo5`
or `script=demo10`). The card then also shows:
- the **section of the talk** (1-10: introduction, the digital twin, 3D exploration, daily growth, paddy water, scenarios, comparison, irrigation decisions,
  yield and economics, limitations and future development);
- a **timer** (it starts on the first step and continues across pages), the time planned at this step and "behind" when you are more than 30 s late;
- **speaker notes** for everyone and for a technical audience. "Hide speaker notes" hides them when the screen is shared (remembered for the session).

A presentation clicker works: Page Down = Next, Page Up = Previous, while the focus is on the card (it moves there on every step) or on nothing in
particular; a focused chart or form field keeps its own keys. The numbers in the notes are the recorded results of the default settings; if you change a
setting live, read the values on the screen instead. Full scripts with browser actions: `docs/PRESENTER_SCRIPT.md`.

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
| Water surface in the plots | `ponded_water_mm` of the selected day | drawn **3x higher** than real (documented exaggeration) so that a few mm are visible; hidden when there is no ponding; the ripples are decorative |
| Soil colour of the plots | simulated soil water (`soil_water_mm`) relative to the season's driest and wettest days | dark wet mud while flooded or wet, lighter dry clay as the field drains (Day 14) |
| Cracks in the soil | the same, only when no water stands on the field | appear and strengthen as the soil approaches the season's driest state; the crack pattern is decorative |
| Leaf colour turning yellow-grey | water stress: transpiration below its potential (1 - Tr / Tr,potential) | usually none while water stands on the field |
| Shadows | none (lighting) | on computers with a hardware GPU only |
| Rice plant size and form | canopy cover and the growth stage derived from the phenology milestones | 4 stylised stages; plants are not botanically modelled |
| Inflow marker at the canal | irrigation on that day | Decision Lab runs only (the scientific baseline is rainfed) |
| Drainage streams at the south bund | overtopping runoff on that day | |
| Haze over the field | evapotranspiration relative to the season's maximum | |
| Leafy layer between the plants (Day 20) | canopy cover of the selected day: its opacity is the canopy cover (`min(0.92, 1.1 x cover)`) | almost invisible with a young crop; hides the water as the canopy closes |
| What the people do (Day 20) | the growth stage and the days left in the season | transplanting (seedling), weeding (tillering), inspecting (flowering, grain filling), harvesting with sickles in the last 10 days (sheaves on the bunds, a worker carrying sheaves); a drawing convention, **not** a labour or calendar output |
| Hand tractor in the field north of the farm (Day 20) | the seedling stage | puddling a neighbouring field; decorative |
| Palms, tree line, houses, people, haze, midday sky, other paddies to the horizon, outer fringe of rice | **decorative, not simulated** | labelled in the scene overlay; the distant paddies show the same growth stage as the farm. Sky, textures and people are CC0 assets (`frontend/public/assets/cc0/SOURCES.md`); the scene falls back to code-drawn versions if a file cannot be loaded |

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

**Settings (Day 13).** Before running, choose:
- the planting (transplanting) date, between 2019-01-01 and 2023-06-15 (the weather of that year is used);
- the crop representation: *PaddyRice*, a fixed 104-day season, or *PaddyRiceGDD*, whose season length follows temperature;
- which weather scenarios to run. NORMAL is always included.

Irrigation is not a setting here: every Scenario Lab run is rainfed, and irrigation strategies are compared in the Decision Lab. After a run, **Run with these
settings** becomes available again only when you change something. The settings of the shown result are printed above it.

**Compare runs.** **Keep this run for comparison** stores the current result (up to four runs). Change the settings, run again, and keep the new run. The
"Compare runs" section then shows, for one weather scenario at a time:
- yield, biomass, crop duration, peak canopy, rainfall, irrigation, evapotranspiration, transpiration achieved, water productivity and illustrative profit, with
  the differences from the first run;
- canopy, biomass and cumulative evapotranspiration charts aligned by days after planting;
- a short explanation that quotes the numbers. It is a model response, not a field result.

Below the 3D farm, the **daily twin** shows the active scenario's crop development and paddy water, exactly as on the farm page.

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

## 2b. Agricultural overview (`/?view=overview`)

One season on one page. Choose a planting date, a crop and a weather scenario, then press **Show this season**; the default season loads when the page opens.
The timeline selects the day.

| Card | What it shows |
|---|---|
| Crop | day after planting, season progress, derived growth stage |
| Weather | the selected day's temperatures, rain and reference ET; season means and totals (NASA POWER grid-cell estimates) |
| Water | standing water, soil water, water received to date and over the season, transpiration achieved (the water-stress indicator) |
| Production | simulated dry yield (uncalibrated), biomass, water productivity |
| Economics | illustrative revenue, costs, profit and break-even price, with the placeholder prices listed |

Hover over a figure to see where it comes from. Economics use the placeholder assumptions; change them in the Scenario Lab.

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
- **Decision summary (Day 15)** comes first:
  - what was chosen, or a plain statement that nothing met both constraints (nothing is relaxed);
  - the trade-offs: water saved compared with full irrigation (mm, % and m³/ha), the share of the reference yield kept, the yield gain over a **rainfed crop
    under the same weather**, the extra grain per m³ of irrigation water, and the difference in illustrative profit;
  - the engine-applied irrigation calendar, with the crop's day after planting and its derived stage on each irrigation day;
  - the server's reasoning ("Why this result").
  The NORMAL reference is a different weather scenario, so it is never used for these differences.
- **Daily twin** (below the 3D farm): the crop-development and paddy-water panels of the strategy shown in the farm. Irrigation days appear in the water
  balance.
- **Optimization results:** each candidate with its irrigation, yield, retention, feasibility and Pareto status.
  - `NO_FEASIBLE_STRATEGY` means no candidate met the target within the budget. Nothing is relaxed silently.
  - The selected strategy is the best **within the evaluated, bounded set**, not a global optimum.
- **Pareto chart:** the trade-off between irrigation and yield. Click a point to inspect that candidate; it is re-run in full and its hash must match.
- **Show in the 3D farm:** switch the farm between *Selected strategy*, *Your strategy*, *Full-irrigation reference*, *NORMAL (rainfed)* and an inspected candidate.
  Water, the inflow marker and the timeline's irrigation ticks follow the chosen run, and the calendar date is kept.
- **Compare strategies (vs NORMAL), Illustrative economics, Download** (five files), and **Statements and limitations**.

## 3b. Keyboard and accessibility (Day 16)

- **Skip link:** the first Tab on any page offers "Skip to main content".
- **Timeline:** the slider works with the arrow keys and announces the date, the crop age and the growth stage.
- **Charts:** every chart that can select a day is a Tab stop. Arrow keys move one day, Page Up / Page Down one week, and Home / End jump to the first or last
  day. The 3D farm, the timeline and the panels follow, exactly as with a mouse click.
- **3D farm:** screen readers get a text description of the scene for the selected day (date, stage, canopy cover, standing water or drying soil, irrigation).
  Plots are selected with the P1-P6 buttons.
- **Reduced motion:** if your system asks for reduced motion, the decorative movement in the 3D scene is held still: wind in the rice, water ripples, drifting
  mist and the farmers' idle movement.
- **Contrast:** text and chart lines meet the WCAG 2.2 contrast minimums in both the light and the dark theme (checked by an automated test).
- **Automated audit (Day 18):** axe-core checks the four views and the tour in both themes against WCAG 2.2 A/AA; the Day 18 findings (link colour in the
  dark theme, a status tag in selected table rows, the "Previous day" button's name, chart bars without a role) were fixed.

## 4. Things to keep in mind

- Simulated yields are potential-level values, about 2x the official Cambodian averages, and not calibrated.
- With standing water, the model's yield hardly reacts to weather; weather matters mainly through water stress ([robustness method](robustness/ROBUSTNESS_METHOD.md)).
- Fertilizer, pests, diseases, weeds, lodging and flood damage are not simulated.
- Simulated water savings are not real-world savings.
