# Case study: Mekong RiceTwin

**A digital twin of a Cambodian rice paddy: a real crop model on real weather, shown as an interactive 3D farm.**
Built in 21 days (November 2026). Local web application; version 0.10.0; not deployed.

![The farm at harvest time, from the real AquaCrop-OSPy run](evidence/day21/screens/01_harvest_overview.jpg)

## The question
Rice is Cambodia's main crop, and most of it depends on rain. How much does a dry spell cost a farmer? Does irrigation pay off, and how much water does
it need? Crop models can answer "what if" questions like these, but their output is tables of numbers that few people read. RiceTwin connects a crop
model to a 3D farm, so each simulated day can be seen as well as read.

## What it does
* **Simulates one rice season day by day** near Prey Veng, Cambodia: AquaCrop-OSPy 3.1.0 (the Python version of FAO's AquaCrop) on frozen NASA POWER
  weather from 2019 to 2023, with FAO-56 reference evapotranspiration.
* **Shows it as a 3D farm:** the water depth, soil wetness and cracks, plant stage, plant size, canopy closure and water-stress colour come from the
  simulated day. The people, palms, houses and sky are decorative and labelled as such.
* **Scenario Lab:** normal weather against controlled drought and excess-water versions of the same year. In the 2021 example the drought scenario cuts
  the simulated yield from 7.32 to 3.49 t/ha (-52 %).
* **Decision Lab:** irrigation strategies (rainfed, soil-moisture threshold, fixed schedule) run through the crop model under a water budget and a yield
  target, with a Pareto frontier and a plain-language summary.
* **Guided tour and presenter mode**, keyboard and screen-reader support, light and dark themes.

![Workers harvesting; a carrier brings sheaves along the bund](evidence/day21/screens/02_harvest_workers_closeup.jpg)

## How it is built
| Layer | Technology |
|---|---|
| Science | Python, AquaCrop-OSPy, pandas; NASA POWER client with cache and quality checks; FAO-56 Penman-Monteith |
| API | FastAPI, Pydantic contracts exported as JSON Schema, content-addressed results with SHA-256 provenance |
| Frontend | React 19, TypeScript, Vite, three.js with React Three Fiber, hand-built SVG charts |
| 3D assets | rice plants, water, canals, tractor, hats and tools drawn in code; CC0 sky, textures and animated people (Poly Haven, Quaternius) |
| Quality | pytest, Vitest, Playwright on two graphics renderers (GPU and software), axe accessibility audit, mutation checks, secret scan, release check |

## How it was checked
* **About 1,400 automated tests** run in one command, including browser tests that read values back from the real three.js objects (for example, the
  water mesh height must equal the simulated ponding).
* **Mutation checks:** deliberately injected bugs must make tests fail (for example 105 of 105 caught for the calibration framework).
* **Reproducibility:** frozen, hashed weather; deterministic results with a recorded result hash; fresh-clone install verified.
* **Evidence:** every day's raw test logs and screenshots are kept in `docs/evidence/` with SHA-256 manifests.

![Flowering: the canopy closes as the simulation says it does](evidence/day21/screens/07_flowering_green_canopy.jpg)

## What it is not
* **Not calibrated for Cambodia.** No Cambodian field measurements were available, so the crop model uses its default paddy-rice parameters. Simulated
  yields are potential-level values, about twice the national average. The calibration framework is ready for field data.
* **Not a forecast or farming advice.** Scenarios and strategies are model experiments.
* **Not validated against FAO's official AquaCrop 7.3.** That cross-check waits for written permission from FAO.
* **Not deployed.** It runs on one computer; public deployment stays off until licence and security questions are settled.

## Next steps
1. Calibrate and validate with field observations from Cambodian rice plots (the observation template and validation split are ready).
2. Settle the AquaCrop-OSPy licence question and run the FAO 7.3 cross-check once permission is given.
3. A safe online demo: precomputed results only, no model execution on a public server.

More: [README](../README.md) · [Final report](FINAL_REPORT.md) · [Limitations](LIMITATIONS.md) · [User guide](USER_GUIDE.md)
