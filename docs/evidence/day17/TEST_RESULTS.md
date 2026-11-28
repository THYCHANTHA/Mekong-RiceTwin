# Day 17 test results (2026-11-28)

Targeted checks only, as planned (80 % building, 20 % verification). Every result below was produced on this machine on this date; anything not run is
listed as such.

## Run
| Check | Command | Result |
|---|---|---|
| Tour unit tests | `npm test -- src/tour` | **12 passed** (targets and action controls are rendered by the app; four views in order; badges; no result numbers in the text; addresses; next/previous/page change/Escape; highlight on and off; wait note; actions operate a React form; action errors) |
| Tour + accessibility unit tests after lazy loading | `npm test -- src/tour src/a11y` | 56 passed (3 files) |
| Full Vitest | `npm test` | **452 passed, 37 files** (Day 16: 440 / 36) |
| Typecheck | `npx tsc --noEmit` | pass (after each change) |
| Production build | `npm run build` | pass; entry chunk 226.55 kB, tour chunk 17.69 kB; Vite's usual warning for the three.js chunk (934 kB) |
| Tour in the browser, GPU | `npx playwright test e2e/tour.spec.ts --project=chromium-gpu` | **2 passed** (34.5 s + 1.4 s): all 21 steps walked with Tab and Enter only; the tour's actions ran the engine on the farm, in the Scenario Lab (3 scenarios, then a second planting date and a two-run comparison) and in the Decision Lab; every highlighted element was in view; focus on the step title at every step; Finish removes the card and the highlight; no page or console errors. Escape and Previous across pages |
| Tour in the browser, SwiftShader | same, `--project=chromium-swiftshader` | **2 passed** (1.1 min + 9.6 s), run once |
| Existing browser tests affected by the new header link | `npx playwright test e2e/tablet.spec.ts e2e/a11y.spec.ts e2e/bundle.spec.ts --project=chromium-gpu` | 4 passed; `bundle.spec` passed again after the lazy-loading change |
| One-command start, working copy, dev server | `scripts\start-demo.ps1 -NoBrowser` (Windows PowerShell 5.1) | exit 0; all four readiness checks; returned 4.7 s after start (after the handle fix) |
| Start refuses a running demo | second `start-demo.ps1` | exit 1, "a demo started at ... is still running", nothing started |
| Start refuses a busy port | `start-demo.ps1` with port 8000 taken | exit 1, "port 8000 is already in use by process N (python)", nothing started |
| Stop | `scripts\stop-demo.ps1` | both processes stopped, ports free (run 4 times) |
| Fresh clone: install from lock files, production build, start, simulation, pages, backend tests | see `FRESH_CLONE.md` | **passed**: 135.4 s install+start; simulation identical to the committed recorded result; 12/12 page checks; backend **741 passed, 1 deselected** |

## Not run
* The full gate `scripts\test-all.ps1` (deliberately: the known software-renderer stall, G9, is still open and needs an owner decision).
* The other browser specs (farm, webgl, realism, lab, decision, twin, day13, tablet portrait on SwiftShader, ...) beyond those listed; no code they exercise
  changed, except the header link (covered by `tablet`, `a11y`, `bundle`).
* Backend tests in the working copy (no backend change; they ran in the fresh clone).
* Mutation checks.
* `start-demo.ps1` opening the default browser, `-Wait` with Ctrl+C, and `-Install` on a machine without Python 3.12 or Node.js (error messages only reviewed).
* A real screen reader with the tour (NVDA / VoiceOver).
