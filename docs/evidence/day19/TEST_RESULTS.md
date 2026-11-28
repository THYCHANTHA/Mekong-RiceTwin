# Day 19 test results (2026-11-28)

Targeted checks. Every result was produced on this machine on this date; what was not run is listed.

| Check | Result |
|---|---|
| Backend `pytest -q` | **782 passed, 1 deselected** (live NASA test, by design); Day 18: 766 (+16 release-tooling tests) |
| One failure on the way | `test_health_is_unchanged` (Day 7) compared the health answer exactly; the Day 19 `version` field is a deliberate contract extension, so the test now compares exactly against the new shape |
| `tests/unit/test_release_tooling.py` | 16 passed (versions agree, API reports the version, secret patterns found / placeholders ignored, manifest verification finds changed and missing files, blockers parsed and resolved rows dropped) |
| Frontend typecheck, Vitest | pass; **474 passed, 38 files** (also after the timeout change) |
| Presenter speaking-time check | failed first for the 5-minute script (introduction 36 s / 30 planned, 3D step 34 / 30); passes after rebalancing (`presenter_speaking_time.txt`) |
| Production build | pass; entry chunk 227.06 kB |
| `chart-text-contrast.spec.ts` (GPU) | **9 passed**: 4 pages x 2 themes, 0 failures in 702 measurements, lowest 5.75:1 / 6.82:1; control case fails as intended |
| `tablet`, `webgl`, `axe`, `a11y` specs (GPU) after the header gained the version | **15 passed** (axe still 0 violations) |
| `presenter`, `tour`, `bundle` specs (GPU) after the timing change | **4 passed** |
| `scripts/version.py --check` | ok (0.9.0 in 6 places, CHANGELOG section present) |
| `scripts/generate_notices.py --check` | up to date |
| `scripts/release_check.py` | see `release_check.json`: all 7 machine checks PASS at the documentation commit; 8 owner blockers; verdict NOT READY FOR RELEASE |
| CI replay attempt 1 (`scripts/ci_local.py`, temporary clone at `8199f21`) | **FAILED, 17/18**: Vitest 473/474, `day13.test.tsx` "two kept runs are compared side by side" timed out at the 5 s default while a browser test run shared the CPU (`ci_local_replay_attempt1_failed*.{json,txt}`). The slowest test takes 1.97 s idle; fix: `testTimeout: 15_000` (commit `ceb1d9c`), no assertion changed |
| CI replay attempt 2 (temporary clone at `ceb1d9c`, nothing else running) | **PASSED, 18/18** (release checks incl. notices on a fresh checkout, pytest 782, generator checks, npm audit, typecheck, Vitest 474, build) |

## Not run
* The workflow on GitHub (nothing pushed), the full gate `scripts/test-all.ps1` and the SwiftShader suites (G9 open).
* Mutation checks: no engine, API or access logic changed today (only the health response gained a field).
* The other browser specs (farm, realism, lab, decision, twin, day13); no code they exercise changed except the header text.
* A second computer; a real screen reader; a spoken rehearsal (the speaking-time check estimates it from word counts).
