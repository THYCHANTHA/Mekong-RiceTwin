# Day 13 test and build results (2026-11-28)

| Command (from `frontend/`) | Result |
|---|---|
| `npm run typecheck` | exit 0 |
| `npm test -- src/lab/day13` | 15 passed (planting date and crop in the request, invalid date, re-run rule, kept-run comparison, explanation incl. planting-year note, daily twin in the lab, overview values = report, overview scenario/crop request, error shows no data) |
| `npm test -- src/lab src/twin src/ui` | 9 files, 142 passed |
| `npm test` (full) | 32 files, **383 passed** |
| `npm run build` | built; one JS chunk 1.54 MB |
| `npx playwright test e2e/day13.spec.ts --project=chromium-gpu` | 2 passed (real engine; overview values and the comparison table equal independent API calls; request bodies `{}` and `{planting_date:'2020-07-01', engine_crop:'PaddyRiceGDD'}` observed) |
| `npx playwright test e2e/lab.spec.ts e2e/day13.spec.ts e2e/twin.spec.ts e2e/farm.spec.ts --project=chromium-gpu` | **22 passed** |
| `npx playwright test e2e/simulation.spec.ts e2e/decision.spec.ts e2e/webgl.spec.ts --project=chromium-gpu` (regression after the navigation change) | **13 passed** |
| Drive-letter probe (Node `spawnSync` with `cwd`), before the fix: `npx vitest run src/viz/sceneState` | `d:/` setup failure 2/2; `D:/` passed 2/2 |
| Same probe after the fix: `npm test -- src/viz/sceneState` | `d:/` passed 2/2; `D:/` passed 2/2 |

All 35 browser tests of the GPU project passed today (22 + 13). Not run: the full gate (`scripts/test-all.ps1`), the software-renderer (`chromium-swiftshader`)
project, backend tests (no backend change).
