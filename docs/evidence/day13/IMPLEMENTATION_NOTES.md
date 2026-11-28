# Day 13 implementation notes

## Inspection (before building)
* `POST /api/comparisons` already accepted `planting_date`, `engine_crop`, `scenarios` (NORMAL required) and `economics`, and returns per scenario the full
  `SimulationResult`, 17 metrics with definitions and availability, deltas against NORMAL, and an economics result with its formulas. The Scenario Lab UI only
  ever sent `{}` and disabled Run after the first result. So no backend work was needed: every Day 13 feature uses this endpoint.
* The endpoint has no irrigation input (all comparison scenarios are rainfed); irrigation is evaluated by `/api/decisions/*`. It is therefore shown as rainfed,
  not offered as a control.
* `FarmPanel`, `SimulationProvider`, the timeline and the Day 12 twin panels were reused.

## Decisions
1. **Minimal request**: only fields that differ from the server defaults are sent; existing tests that expect `{}` for an untouched lab still pass.
2. **Settings of a result come from the report** (`report.request`), never from the form, so the "this run" label and the re-run check cannot drift.
3. **Run comparison aligns by days after planting**, because calendar dates of runs with different planting dates do not overlap; the only derived metric is
   transpiration achieved (ratio of two engine sums). The explanation states numbers and input differences, never a cause outside the model.
4. **Overview data path**: the same comparison endpoint with `scenarios: ['normal']` (or NORMAL + the chosen scenario), because it returns the result, the metrics
   and the illustrative economics in one call. The overview loads the default season once on opening (one request); later runs only on request.
5. **Duplicate test ids**: the twin's crop charts were renamed `twin-chart-*` when they appeared next to the lab's own `chart-canopy` / `chart-biomass`.
6. `DailyChart` gained an optional `xLabel` (e.g. "DAP 30") for crop-age axes; existing calls are unchanged.

## Root cause of the "intermittent" Vitest failure (open since Day 11)
Symptom: every test file failed at setup with `Vitest failed to find the current suite` (`src/test-setup.ts:4`), seemingly at random.
Finding: it depends on the **case of the Windows drive letter in the working directory**. Reproduced with Node `spawnSync(..., { cwd })`:
`cwd = d:/Mekong-RiceTwin/frontend` -> setup failure 2 of 2; `cwd = D:/Mekong-RiceTwin/frontend` -> 30 tests passed 2 of 2. VS Code starts terminals in `d:\...`;
depending on how a command changed directory, Vitest saw one case or the other, and loaded its runtime under two differently-cased paths (two module instances).
The PowerShell gate uses an upper-case path, which is why gate runs passed.
Earlier hypotheses (Vite dev dependency cache, Vitest results cache, transformed-module cache, file filters) were tested and refuted.
Fix: `npm test` runs `frontend/scripts/vitest-run.mjs`, which spawns `vitest run [args]` from the project folder with the drive letter upper-cased. Setting Vite's
`root` was tried and did not help (Node has already loaded Vitest), so it was reverted. Verified: `npm test` from `d:/` and `D:/` 4 of 4 passed. Commit `8ab963e`.

## Files
New: `frontend/src/lab/labSettings.ts`, `LabSetup.tsx`, `runMetrics.ts`, `RunComparison.tsx`, `day13.test.tsx`; `frontend/src/overview/overviewData.ts`,
`OverviewDashboard.tsx`; `frontend/e2e/day13.spec.ts`; `frontend/scripts/vitest-run.mjs`.
Changed: `frontend/src/lab/ScenarioLab.tsx`, `frontend/src/App.tsx` (route + nav), `frontend/src/twin/DailyChart.tsx` (xLabel), `CropDevelopmentPanel.tsx`
(test ids), `twinPanels.test.tsx`, `frontend/src/styles.css`, `frontend/package.json` (test script). Backend: none.
