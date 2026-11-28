# Day 12 test and build results (2026-11-28)

Only commands that were actually run are listed, with their real outcome.

| Command (from `frontend/`) | Result |
|---|---|
| `npm run typecheck` | exit 0 |
| `npm test -- src/twin` (new tests) | 17 passed (3 consecutive runs, and 3 more with the Vite dev cache moved aside) |
| `npm test -- src/twin src/ui src/lab` | 8 files, 127 passed |
| `npx vitest run` / `npx vitest run src` (full suite, 3 rounds each) | 31 files, **368 passed** every round (351 earlier + 17 new) |
| `npm run build` | built; one JS chunk 1.52 MB (was 1.50 MB), CSS 16.8 kB |
| `npx playwright test e2e/farm.spec.ts e2e/simulation.spec.ts e2e/webgl.spec.ts --project=chromium-gpu` (before the twin test existed) | 19 passed |
| `npx playwright test e2e/twin.spec.ts e2e/farm.spec.ts e2e/simulation.spec.ts --project=chromium-gpu` (after the final changes) | **18 passed** |
| `RICETWIN_SCREENSHOT_DIR=docs/evidence/day12/screenshots npx playwright test e2e/twin.spec.ts --project=chromium-gpu` | 1 passed; 3 screenshots written |

**Not run today:** the full gate `scripts/test-all.ps1`, the software-renderer (`chromium-swiftshader`) project, the Scenario/Decision Lab browser specs (their pages are unchanged), the backend tests (no backend change).

**Known intermittent issue (open, not caused by today's code):** several full `npm test` runs failed with *every* file failing at setup
(`Vitest failed to find the current suite`, at `src/test-setup.ts:4`), with no test executed. The same files passed on re-run, and the failure also occurred
before the Day 12 files existed (end of Day 11). Things tried, all inconclusive: moving the Vite dev-dependency cache (`node_modules/.vite/deps`), Vitest's results
cache, and its transformed-module cache (`node_modules/.vitest-cache`) aside; filtered vs unfiltered runs. Workaround: re-run. It is never an assertion failure.
