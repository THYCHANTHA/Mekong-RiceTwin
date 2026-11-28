# Presenter script: 5-minute demonstration and 10-minute presentation

> Living copy (Day 19). The Day 18 original stays in `docs/evidence/day18/PRESENTER_SCRIPT.md`. Day 19 changed the 5-minute timings after a
> speaking-time check (130 words per minute, `frontend/src/tour/presentation.test.tsx`): the introduction needed 36 s and the 3D step 34 s.
> In the 10-minute version the notes are cues: each step leaves time for live clicking and for the audience.

**Before the audience arrives** (2 minutes):
```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\start-demo.ps1 -Present 10     # or -Present 5
```
This opens presenter mode: the guided-tour card with the section of the talk, a timer, the planned time at each step and **speaker notes** (button "Hide
speaker notes" if the screen is shared and the notes should not be visible). Next / Previous, or a presentation clicker (Page Down / Page Up), move through
the steps; the card highlights the real panel and offers the real actions ("Run the crop model for me", "Load Challenge A and run it").
Addresses: `/?view=overview&tour=0&script=demo5`, `/?view=overview&tour=0&script=demo10`.

**Numbers.** Every number below is a result of the **default settings** (planting 15 June 2021, PaddyRice, NASA POWER weather of 2021, Prey Veng) as
recorded through the real API in `frontend/src/test-data/comparison_report.json` and `decision_report.json`; the Day 17 fresh clone reproduced the same
result hashes. `frontend/src/tour/presentation.test.tsx` recomputes each of them from those files. If you change a setting live, the screen shows other values.
Say "simulated" and "not calibrated for Cambodia" at least once.

---

## 5-minute demonstration (10 steps, 291 s planned)

| # | Section | Time | Browser action | Say (everyone) | Technical audience |
|---|---|---|---|---|---|
| 1 | 1 Project introduction | 0:42 | Overview opens with the tour card | A digital twin is a computer copy of a farm we can run through a season and change at will. This one is a rice farm near Prey Veng, computed live on this laptop. **The model is not yet calibrated for Cambodia: what-if experiments, not forecasts.** | FastAPI + AquaCrop-OSPy 3.1.0, React + three.js; results carry input and result SHA-256 hashes |
| 2 | 2 A Cambodian rice-farm digital twin | 0:15 | Point at the provenance line | Every page names where its numbers come from: site, weather data, model, version | NASA POWER daily 2019-2023, frozen and hash-checked; FAO-56 reference ET |
| 3 | 3 Interactive 3D exploration | 0:16 | **"Run the crop model for me"** | The farm opens with an invented season labelled SYNTHETIC; one click switches to the real model | one 104-day season runs in well under a second |
| 4 | 3/4 3D and daily growth | 0:35 | Drag to rotate; press Play | Rice height and colour follow the simulated crop; water follows the simulated depth; palms and people are decoration. Grain builds up after flowering | instanced plants by derived growth stage |
| 5 | 5 Paddy-water balance | 0:30 | Point at the paddy-water panel | A paddy is a pond with plants. In the default 2021 season **898 mm** of rain fell; the crop used **417 mm** through evaporation and transpiration | the daily balance closes (tested to < 1e-9 mm/day) |
| 6 | 6 Weather and crop scenarios | 0:20 | Next opens the Scenario Lab; **"Run the scenarios for me"** | Same farm, three weathers: real 2021, drought (no rain day 30-75), double rain. Stress tests, not forecasts | weather transformations only; engine identical |
| 7 | 7 Scenario comparison | 0:30 | Point at the indicator tiles | **7.32 t/ha** normal, **3.49** in the drought, **7.39** with double rain: in this model drought halves the harvest, extra rain barely matters | yield responds through water stress only; flood damage not simulated (stated in the lab) |
| 8 | 8 Irrigation decision support | 0:30 | Next opens the Decision Lab; **"Load Challenge A and run it"** | In a drought, how little irrigation keeps 95 % of the fully irrigated harvest, within 500 mm? | 37 engine-evaluated candidates; least water among those meeting both constraints |
| 9 | 9 Yield and economic estimates | 0:38 | Point at the decision summary | Full irrigation: **7.40 t/ha with 198 mm**. Selected: **7.28 t/ha with 100 mm in 4 irrigations**. No irrigation: **3.49 t/ha**. About half the water for about 98 % of the harvest. Money figures use placeholder prices | threshold at 30 % of available water, max 25 mm per event; 26 of 37 candidates feasible |
| 10 | 10 Limitations and future | 0:35 | Point at "Statements and limitations" | Not checked against Cambodian field measurements; weather is one satellite-based grid cell; prices illustrative. Next: measure fields and calibrate, cross-check with FAO's AquaCrop, settle licences | threshold irrigation follows root-zone depletion, so it cannot hold a ponding depth; finite grid |

## 10-minute presentation (16 steps, 600 s planned)

| # | Section | Time | Browser action | Say (everyone) | Technical audience |
|---|---|---|---|---|---|
| 1 | 1 Project introduction | 0:45 | Overview, tour card | What a digital twin is; the farm; computed live; **not calibrated: what-if, not forecast** | stack and hashing; gates G1-G3, G5-G8 passed, G4 waits for FAO permission, G9 open |
| 2 | 2 A Cambodian rice-farm digital twin | 0:35 | Provenance line | Every number is traceable | NASA POWER 2019-2023 frozen; FAO-56 ETo checked against worked examples |
| 3 | 3 Interactive 3D exploration | 0:30 | "Run the crop model for me" | Synthetic first, clearly labelled; then the real model | engine run < 1 s |
| 4 | 3 Interactive 3D exploration | 0:45 | Rotate, zoom, click a plot | What follows the model (rice, water, cracked dry soil) and what is decoration | water and bunds drawn 3x taller, stated on screen |
| 5 | 4 Daily crop growth | 0:25 | Drag the timeline, Play | Everything shows the same day | single selected-day state drives 3D, panels and charts |
| 6 | 4 Daily crop growth | 0:45 | Crop development panel; click a chart day | Canopy cover, biomass, grain after flowering | engine outputs; stage labels derived for display |
| 7 | 5 Paddy-water balance | 0:55 | Paddy-water panel | Rain in; evaporation, plants and drainage out; 898 mm rain, 417 mm used (2021 default) | balance identity and its test |
| 8 | 6 Weather and crop scenarios | 0:35 | Scenario Lab settings | Three weathers; planting date 2019-2023; calendar-day or heat-sum crop | identical engine configuration |
| 9 | 6 Weather and crop scenarios | 0:20 | "Run the scenarios for me" | Three seasons computed on the server | - |
| 10 | 7 Scenario comparison | 0:50 | Indicator tiles; switch scenario buttons | 7.32 / 3.49 / 7.39 t/ha; drought halves, extra rain barely matters | water-stress-only response; no flood damage |
| 11 | 7 Scenario comparison | 0:35 | "Compare with a later planting date" | Keep a run, change one thing, compare in words | kept runs aligned by crop age |
| 12 | 8 Irrigation decision support | 0:35 | Decision Lab; "Load Challenge A" | The question: least water for 95 % of the harvest in a drought, budget 500 mm | bounded grid of threshold and schedule strategies |
| 13 | 8 Irrigation decision support | 0:25 | "Run the evaluation for me" | Every candidate is a full simulated season | 37 candidates; Pareto frontier |
| 14 | 9 Yield and economic estimates | 1:00 | Decision summary | 7.40 t/ha with 198 mm vs 7.28 t/ha with 100 mm in 4 irrigations vs 3.49 t/ha rainfed; illustrative profit | 30 % threshold, 25 mm max; 26 of 37 feasible |
| 15 | 10 Limitations | 0:40 | Statements and limitations | What the results cannot tell you; explore and learn, not decide a real farm's irrigation | ponding-depth limitation; field-average irrigation; finite grid |
| 16 | 10 Future development | 0:20 | Future development card | Calibrate with field data; FAO cross-check; licences; then more users and sites | observation template, calibration protocol and validation split exist; no data yet |

## Questions you may get, and honest answers

| Question | Answer |
|---|---|
| "Is 7.3 t/ha realistic for Cambodia?" | No: without calibration the model behaves close to its potential, about twice the official provincial averages. Compare scenarios with each other, not with real harvests. |
| "Can a farmer use this to decide irrigation?" | Not yet. It is a learning tool until it is calibrated and validated with field measurements. |
| "Where does the weather come from?" | NASA POWER daily estimates for one grid cell at the site (satellite and model based), 2019-2023, not farm measurements. |
| "Why does double rain not raise the yield?" | In this model yield responds to weather through water stress; with standing water there is no stress, and the surplus drains. Flood damage is not simulated. |
| "Is it online?" | No. It runs on this computer; public deployment is disabled until the licence and security questions are resolved. |
