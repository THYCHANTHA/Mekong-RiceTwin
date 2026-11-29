# Final report: Mekong RiceTwin after the 21-day plan (Day 21, 2026-11-29)

For a reviewer who wants the result in one page: what was built, what was verified, and what is still open. Details are linked; the raw evidence is in
`docs/evidence/dayNN/` with SHA-256 manifests.

## 1. What was built
A local web application, run on one Windows computer, that simulates a rice paddy near Prey Veng, Cambodia, day by day and shows it as an interactive
3D farm:
* **Science backbone:** frozen NASA POWER weather 2019-2023 (hashed), quality checks, FAO-56 Penman-Monteith reference evapotranspiration (within 0.05 mm/day
  of the FAO worked examples), and the crop model AquaCrop-OSPy 3.1.0 behind a tested adapter (the water balance closes to < 1e-9 mm per day).
* **API:** FastAPI endpoints for simulations, scenario comparisons and irrigation decisions; content-addressed results with provenance; engine runs only for
  local, unforwarded requests through the web app (per-run token).
* **Product:** 3D farm driven by the selected simulated day (water depth, soil wetness and cracks, plant stage and size, canopy closure, stress tint),
  daily crop and water twin, Scenario Lab (normal, drought, excess water), Decision Lab (irrigation strategies with budget, yield target, Pareto frontier
  and an explained summary), agricultural overview, guided tour, presenter mode, keyboard and screen-reader support.
* **Day 20 realism upgrade (owner's request):** CC0 midday sky, soil and grass textures, paddies to the horizon, animated workers whose activity follows
  the season, a hand tractor; the decorative parts are labelled.

## 2. Gates
| Gate | Result |
|---|---|
| G1 toolchain, G2 weather + ETo, G3 engine adapter | passed (Days 2-4) |
| G4 FAO AquaCrop 7.3 cross-check | **blocked**: written FAO permission is missing; nothing was downloaded or run without it |
| G5 3D farm, G6 API connected to the farm, G7 Scenario Lab, G8 Decision Lab | passed (Days 6-9) |
| G9 calibration foundation | passed on Day 20 (after the owner chose the remedy for a software-renderer browser stall) |
| Release gate (full test run on a fresh clone and a second computer) | fresh clone verified on this computer (Day 17); **no second computer was available** |

## 3. Verification at the end
Full gate (`scripts\test-all.ps1`, 19 steps) on the final code (commit `ab74c2c`, Day 21, attempt 2): **PASS**. Backend 783 passed (1 live NASA test
deselected by design) plus the sub-suites (weather 369, ETo 223, engine 72, engine science 59, API 61, scenarios 108, decisions 54, calibration 39);
generator `--check` steps, robustness sweep, pip check, lock; frontend typecheck, Vitest 476, production build; Playwright **126/126** on both renderers
(GPU and software). Attempt 1 failed one GPU browser test once (a page was refused a WebGL 2 context after about 90 tests in the same browser); it did
not reproduce in 3 isolated runs, and a WebGL context leak found on the way was fixed (`docs/evidence/day21/IMPLEMENTATION_NOTES.md`). After the gate
only version strings changed (0.9.0 -> 0.10.0); backend, Vitest and the build were re-run on them.

Earlier evidence that still applies: mutation checks (the tests catch deliberately injected bugs: Day 7 38/39 + fix, Day 9 81/81, Day 10 105/105, Day 18
access policy 8/8), axe accessibility audit (0 serious or critical violations in both themes), chart-text contrast (0 failures in 702 measurements),
secret scan, release check (all machine checks pass).

## 4. What the results mean, and what they do not
* The crop model is **PROVISIONAL - NOT LOCALLY CALIBRATED**: default paddy-rice parameters, no Cambodian field measurements exist in this project, and
  simulated yields are potential-level values, about twice the official national averages ([LIMITATIONS](LIMITATIONS.md)).
* Scenario and decision results are **model experiments**, not forecasts, not measured water savings and not farming advice.
* The calibration framework (observation schema, comparability screening, validation split, metrics, sensitivity) is ready for field data; no calibration
  was done, because there are no field data.
* The people, palms, houses, sky and distant fields in the 3D view are decorative; the synthetic demonstration season is always labelled as such.

## 5. Open items (owner decisions; the authoritative list is `docs/release/RELEASE_CHECKLIST.md`)
1. AquaCrop-OSPy licence question (metadata MIT, bundled licence file Apache-2.0): ask the maintainers.
2. G4: FAO's written permission, or accept G4 as out of scope.
3. CI on GitHub: the job did not start because of the account's billing or spending limit.
4. A second, clean Windows computer for the release gate.
5. Personal paths in committed gate logs, before the repository is made public.
6. `main` branch, push, public repository and a `v1.0.0` tag: only with the owner's approval, after the items above.

## 6. How to check it yourself
`docs/HANDOVER.md` (run, test, change), `scripts\test-all.ps1` (the full gate), `scripts\release_check.py` (release readiness).
