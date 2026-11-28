# Day 17 evidence - reproducible demo, guided product tour, fresh-clone verification

Branch `wip/day10-g9-calibration-foundation`. Commits: `0b4b653` (start/stop scripts, guided tour, tests), `081e1c4` (tour loaded only on demand), and the
documentation commit that adds this folder. Nothing was pushed, tagged or deployed.

| File | Content |
|---|---|
| `FEATURES.md` | what was built |
| `IMPLEMENTATION_NOTES.md` | how, and the problems met (the start script's handle inheritance; the tour's bundle cost) |
| `STARTUP.md` | the one-command start and stop, options, error messages |
| `TEST_RESULTS.md` | every check run today, and what was not run |
| `FRESH_CLONE.md` | the fresh-clone verification record |
| `screenshots/01-12_*.png` | the guided tour in the real application (GPU Chromium, 1280x720), taken by `e2e/tour.spec.ts` with `RICETWIN_SCREENSHOT_DIR` |
| `fresh_clone/` | fresh-clone check output (`fresh_clone_checks.json`), the check script (`fresh_check.mjs`), start transcripts, backend test summary, 4 screenshots |
| `evidence_hashes.txt` | SHA-256 of every file in this folder |

## Summary
* **One command**: `powershell -NoProfile -ExecutionPolicy Bypass -File scripts\start-demo.ps1` (add `-Install` the first time). It checks the tools, starts the
  API and the web app, waits until they really answer (including the crop model's availability) and opens the guided tour. `scripts\stop-demo.ps1` stops it.
* **Guided tour**: 21 steps over the Overview, the 3D farm, the Scenario Lab and the Decision Lab, on the real pages; it highlights the real controls, can
  operate them (engine runs happen on the server as usual), labels synthetic, provisional, illustrative, real-weather and decorative information, and works
  with the keyboard. It shows no numbers of its own.
* **Fresh clone**: installed from the lock files with empty caches, built and started with one command in 135 s; one engine simulation reproduced the
  committed recorded result exactly (same `simulation_id` and `result_sha256`); every view and the tour worked with no console errors; backend 741 passed.
* **Deployment** prepared on paper only: `docs/deployment/DEPLOYMENT_READINESS.md`, `.env.example`. Public deployment stays blocked (licences, no access
  control; a same-machine reverse proxy would bypass the loopback guard).

## Screenshots (guided tour)
| File | Step |
|---|---|
| `01_overview_welcome.png` | step 1, welcome, PROVISIONAL tag |
| `02_overview_crop.png` | crop card highlighted |
| `03_overview_economics.png` | illustrative economics, ILLUSTRATIVE tag |
| `04_farm_synthetic_first.png` | the farm opens with the SYNTHETIC demonstration; "Run the crop model for me" |
| `05_farm_scene_scientific.png` | the 3D farm after the tour ran the engine (LOCAL SCIENTIFIC) |
| `06_farm_paddy_water.png` | paddy-water panel, scrolled to its top |
| `07_lab_setup.png` | Scenario Lab settings |
| `08_lab_indicators.png` | key indicators after the tour ran the scenarios |
| `09_lab_run_comparison.png` | run A (2021-06-15) vs run B (2021-07-15), created by the tour action |
| `10_decision_setup.png` | irrigation strategy selector |
| `11_decision_summary.png` | decision summary after the tour ran the evaluation |
| `12_decision_limitations.png` | statements and limitations, last step |
