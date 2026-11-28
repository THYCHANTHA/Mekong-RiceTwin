# Day 17 features

## 1. One-command demo start and stop
* `scripts\start-demo.ps1`: tool and dependency checks, optional installation from the lock files (`-Install`), port checks, background start of the API and the
  web app (development or `-Production` build), readiness checks (API health, web page, `/api` forwarding, data sources incl. crop-model availability),
  clear failure messages with the log tail, automatic clean-up of a failed start, and the guided tour opened in the browser. Options: `-ApiPort`, `-WebPort`,
  `-NoBrowser`, `-NoTour`, `-Wait`, `-TimeoutSeconds`.
* `scripts\stop-demo.ps1`: stops only the processes it recorded (checked by start time), with their child processes.
* Instructions: `STARTUP.md`; README "Quick start".

## 2. Guided product tour
* 21 steps over the four real views: Overview (7), 3D farm (5), Scenario Lab (5), Decision Lab (4). Started from the header link **Guided tour**, from the
  start script, or with `/?view=overview&tour=0`.
* Each step outlines and scrolls to a **real** element of the page (by `data-testid`); results that appear only after a run are waited for, with a note on
  the card ("Run the scenarios first...").
* Optional step actions use the page's own controls, as a visitor could: **Run the crop model for me** (3D farm: data source -> local scientific, Run),
  **Run the scenarios for me**, **Compare with a later planting date** (keep run A, planting date 2021-07-15, run, keep run B), **Run the evaluation for me**
  (Decision Lab). A control that is missing or disabled stops the action with a message.
* Plain-language explanations of the metrics: days after planting, derived growth stage, canopy cover, biomass, yield and grain filling, ponded and soil water,
  water stress, evapotranspiration, runoff and percolation, water productivity, irrigation in mm and m3/ha, yield retention, illustrative economics, provenance.
* Tags on every step say what the information is: SYNTHETIC, PROVISIONAL (not calibrated for Cambodia), ILLUSTRATIVE (assumed prices), REAL WEATHER (NASA
  POWER estimates, not farm measurements), DECORATIVE (not simulated). The tour text contains no simulation results; every number is read on the page.
* Navigation: Next, Previous (across pages, with the target page named on the button), Exit tour, Finish the tour, Escape. The step is part of the address,
  so a reload or a shared link keeps the place.
* Keyboard and screen readers: the card is a labelled, non-modal dialog; focus moves to the step title on every step; the buttons are ordinary Tab stops;
  Escape leaves the tour and returns focus to the main content. Smooth scrolling is turned off when the system asks for reduced motion.

## 3. Fresh-clone verification
* A clean clone in a separate folder, packages downloaded from the lock files with empty caches, production build, start, one engine simulation compared
  with the committed recorded result, the four views and the tour in a real browser, backend tests. Record: `FRESH_CLONE.md`.

## 4. Deployment preparation (nothing deployed)
* `docs/deployment/DEPLOYMENT_READINESS.md`: deployment shape (same-origin static files + API behind a proxy), environment variables, production build and
  static files, API start-up, data and model files, security review (including the loopback guard that a same-machine proxy would bypass), licences, an
  untested example proxy configuration, and the remaining blockers.
* `.env.example`: every environment variable the project reads, with its effect (none is required; no secrets exist).
