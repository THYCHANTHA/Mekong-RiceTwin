# Day 20 - test results

| Check | Result | Evidence |
|---|---|---|
| G9 reproduction A1: shared browser (old behaviour) | 2 failed (as on Day 10) | `g9/A_shared_browser_run1.txt` |
| G9 reproduction B1: own browser, close not awaited | 1 failed | `g9/B_own_browser_run1.txt` |
| G9 reproduction C1, C2: own browser, close awaited | 14/14 passed, twice | `g9/C_own_browser_awaited_close_run1.txt`, `..._run2.txt` |
| **Full gate** `scripts\test-all.ps1` (19 steps) | **PASS at the first attempt** | `gate_attempt1_raw.txt` |
| - backend pytest (all) | 783 passed, 1 deselected (live NASA test, by design) | same |
| - backend sub-suites (weather 369, ETo 223, engine 72, engine scientific 59, API 61, scenarios 108, decision 54, calibration 39) | all passed | same |
| - generator `--check` steps, robustness sweep, pip check, compileall, lock | passed | same |
| - frontend typecheck, Vitest (474 in 38 files), production build | passed | same |
| - Playwright, both renderers | 124/124 passed (16.1 min), including the farm test right after the performance test on the software renderer (8.5 s) | same |
| Release check | see the commit message of the documentation commit and `scripts\release_check.py` output in the DEVELOPMENT_LOG | - |
| GitHub Actions | not run: GitHub refused to start the job (account billing) | run 46168293637 |

**Not run today:** the full mutation run (no engine or API logic changed), a second computer, a real screen reader, the workflow on GitHub.
The gate log contains no personal paths (checked with a search for the user folder).
