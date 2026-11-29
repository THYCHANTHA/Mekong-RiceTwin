# Day 21 - test results

| Check | Result | Evidence |
|---|---|---|
| Full gate, attempt 1 (`445c123` + docs) | **FAIL**, 18/19 steps: Playwright 125/126; `[chromium-gpu] farm.spec.ts:98` found no canvas (the page said "WebGL 2 is not available") | `gate_attempt1_raw.txt` |
| Reproduction: decision spec + farm spec, GPU project, 3 runs | 45/45 passed (not reproduced) | `gpu_repro/` |
| Full gate, attempt 2 (`ab74c2c`, after the leak fix) | **PASS, 19/19 steps** | `gate_attempt2_raw.txt` |
| - backend pytest (all) | 783 passed, 1 deselected (live NASA test, by design) | same |
| - backend sub-suites | weather 369, ETo 223, engine 72, engine science 59, API 61, scenarios 108, decisions 54, calibration 39: all passed | same |
| - generators `--check`, robustness sweep, pip check, compileall, lock | passed | same |
| - frontend typecheck, Vitest 476 (38 files), production build | passed | same |
| - Playwright, GPU and software renderers | **126/126** (13.5 min), including the new canopy-layer test and the Day 20 scenery test (harvest behaviour) | same |
| After the version change to 0.10.0 | `version.py --check` ok; backend 783 passed; Vitest 476; build ok | this session |
| Screenshots and screen recording (AquaCrop-OSPy run) | 0 browser errors; source notice read from the page: "LOCAL SCIENTIFIC SIMULATION — AquaCrop-OSPy, PROVISIONAL: NOT CALIBRATED OR VALIDATED FOR CAMBODIA" | `screens/` |
| Personal paths in the gate logs | none (searched for the user folder) | - |
| Release check | see `release_check.json` | - |

**Not run:** a second computer, a real screen reader, the workflow on GitHub (account billing), the full mutation run (no engine or API logic changed).
**Slip:** the reproduction runs cleared Playwright's `test-results/`, so attempt 1's trace and failure screenshot are lost (its error context was read first).
