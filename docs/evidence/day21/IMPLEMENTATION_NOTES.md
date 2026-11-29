# Day 21 implementation notes

## Owner's request
"Build the next day and complete it; then I will include it in my profile portfolio." Day 21 is the last day of the plan: final verification, final
report, portfolio-ready documentation. No `main`, no tag, no deployment (they still need the owner's approval and the open items in the release checklist).

## Full gate on the Day 20 realism code
* **Attempt 0 (Day 20 evening, `445c123`)**: interrupted when the Claude Code session ended, during the browser step (41 browser tests passed, none failed).
  Kept as `docs/evidence/day20_realism/gate_attempt1_interrupted_by_session_end.txt`; not a result.
* **Attempt 1 (`445c123` + docs)**: **FAIL, 18 of 19 steps passed.** Backend 783 (+ sub-suites), Vitest 476, build, Playwright **125 of 126**. The failure:
  `[chromium-gpu] farm.spec.ts:98` (the first farm test of the GPU project, after the Decision Lab performance test and about 90 earlier tests in the
  same browser) did not find the canvas within 15 s; the page showed the app's own message "WebGL 2 is not available in this browser", i.e. the browser
  refused a WebGL 2 context for that page. The next farm test in the same browser passed. Log: `gate_attempt1_raw.txt`.
* **Reproduction**: decision spec, then farm spec, GPU project, 3 runs: **45/45 passed** (`gpu_repro/run1-3.txt`). Not reproduced in isolation.
* **Slip**: those reproduction runs cleared Playwright's `test-results/`, so the failure's trace and screenshot of attempt 1 are lost. The error context
  had been read before (the "WebGL 2 is not available" message quoted above).
* **Defect found on the way and fixed** (commit `ab74c2c`): `webgl2Available()` created a WebGL 2 context on every mount of a 3D view and never released
  it (`softwareRenderer()` already released its own). In a long session (guided tour, view switches, the gate's ~60 tests per browser) these contexts
  stayed alive until garbage collection. Whether this caused the attempt-1 failure is **not proven** (the failure did not reproduce); it is a real leak
  either way. No test, assertion, timeout or retry was changed.
* **Attempt 2 (`ab74c2c`)**: see `TEST_RESULTS.md`.
