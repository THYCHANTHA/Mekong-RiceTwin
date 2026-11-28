# Day 15 evidence - Decision Lab summary and tablet layouts

Built (frontend only, commit `908e8a1`):
1. **Decision summary** at the top of the Decision Lab results (`decision/DecisionSummary.tsx`, `decisionTradeoffs.ts`). Every value is a report field or a named
   difference or ratio: water saved vs the full-irrigation reference (mm, %, m³/ha with 1 mm = 10 m³/ha); yield kept vs the reference; gain over the
   **rainfed candidate of the same weather** (the NORMAL reference is another scenario and is never used); extra grain per m³ of irrigation; illustrative
   profit differences; the engine-applied irrigation calendar with day after planting and derived crop stage; the server's explanation (moved here).
   Recorded example (Challenge A, DROUGHT weather): 98 mm (49 %) saved for 98.3 % of the reference yield; +3.79 t/ha over rainfed with 100 mm = 3.79 kg/m³.
2. **Daily twin in the Decision Lab** for the strategy shown in the 3D farm.
3. **Tablet layouts:** below 820 px the farm layouts grow with their content (the stacked side panel was clipped before), compact scene overlays.

| Screenshot (`screenshots/`, real engine, Intel Iris Xe) | View |
|---|---|
| `farm_tablet-{landscape,portrait}_chromium-gpu.png` | 3D farm at 1024x768 / 768x1024 (portrait: scrolled to the stacked side panel) |
| `overview_tablet-*_chromium-gpu.png` | agricultural overview |
| `lab_tablet-*_chromium-gpu.png` | Scenario Lab after a run |
| `decision_summary_tablet-*_chromium-gpu.png` | Decision Lab summary after Challenge A |

## Tests run
| Command | Result |
|---|---|
| `npm test -- src/decision` | 2 files, 23 passed (5 new in `day15.test.tsx`) |
| `npm test` (full) | 34 files, **396 passed** |
| `npm run typecheck`, `npm run build` | pass |
| `npx playwright test e2e/tablet.spec.ts --project=chromium-gpu` | 2 passed (2 viewports x 4 views: no horizontal overflow, controls visible, no clipped side panel in portrait) |
| same, portrait, with the Day 15 CSS fix removed (check validation) | **failed** as intended: `aside.side hides 808 px` |
| `npx playwright test --project=chromium-gpu` (all specs) | **38 passed** |
Not run: the full gate, the software-renderer project, backend tests (no backend change).

## Limits
Tablet layouts were tested in desktop Chromium with tablet-sized viewports, not on a touch device or Safari/iPadOS. Trade-offs are differences of the
PROVISIONAL model under one weather scenario, not measured savings or advice.
