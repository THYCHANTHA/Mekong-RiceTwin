# Day 18 test results (2026-11-28)

Targeted checks, as planned. Every result was produced on this machine on this date. Anything not run is listed.

## Backend
| Check | Result | File |
|---|---|---|
| `pytest -q` (all, offline) | **766 passed, 1 deselected** (live NASA test, by design); Day 17: 741 | `backend_pytest_summary.txt` |
| New `tests/integration/test_access_policy.py` | part of the 766 (the suite grew by 25 test cases since Day 17, counting parametrised cases) | - |
| Mutation checks `--only access` | **8/8 caught**, sources byte-identical afterwards | `mutation_checks_access.txt` |
| Mutation checks `--only "api:"` | **11/11 caught** | `mutation_checks_api.txt` |
| Mutation checks `--only "app:"` (unexpected errors must not leak) | **1/1 caught** | `mutation_checks_app.txt` |
| Mutation checks `--only local-only` (simulation, comparison, decision guards) | **3/3 caught** | `mutation_checks_local_only.txt` |
| Secret scan `scripts/check_secrets.py` | 0 possible secrets in 372 tracked text files | - |

## Frontend
| Check | Result |
|---|---|
| Typecheck | pass |
| Vitest (full) | **471 passed, 38 files** (Day 17: 452 / 37), on an idle machine |
| Vitest under load | one run while a mutation check was using the CPU had **1 failure** in `decisionLab.test.tsx` ("a candidate is executed in full on request...": expected date 2021-06-28, got 2021-06-15). The file passed alone (18/18) and the full suite passed afterwards (471/471). Recorded as a load-sensitive intermittent test (a conditional, timing-dependent assertion written on Day 9); not investigated further today |
| Production build | pass; entry chunk unchanged in size class (about 227 kB); three.js chunk 934 kB as before |
| Presenter and tour unit tests | 21 passed (12 tour + 9 presenter; the presenter test recomputes every quoted number from the recorded API data) |

## Browser (Playwright, GPU Chromium, real API with a per-run access token)
| Spec | Result |
|---|---|
| `axe.spec.ts` (5 pages x 2 themes) | **10 passed**: 0 violations of any impact; 1 "incomplete" rule per page (colour contrast axe could not compute, mostly SVG chart text; reasons in `axe/*.json`) |
| `presenter.spec.ts` | **1 passed**: 5-minute script with Page Down only, three engine-backed actions, notes and the screen agree on 7.32 t/ha and the Challenge A strategy |
| `tour.spec.ts` | 2 passed |
| `a11y.spec.ts` (keyboard), `tablet.spec.ts` (2 viewports), `bundle.spec.ts` | 4 passed |
| Total | **17 passed** in 1.9 min |

## Demo and setup
| Check | Result |
|---|---|
| `start-demo.ps1` end to end with the per-run token | through the web app 200; straight to the API 403 `TOKEN_REQUIRED`; with `X-Forwarded-For` 403; foreign Origin 403 `CROSS_ORIGIN`; stop OK |
| `check-setup.ps1 -Online` (Windows PowerShell 5.1) | READY, 19 checks, 1 warning (Smart App Control is on) (`check_setup_this_machine.json`) |
| `start-demo.ps1`, `stop-demo.ps1`, `check-setup.ps1` parse | 0 errors each |

## CI
See `CI_RESULTS.md`.

## Not run
* The workflow on GitHub (nothing pushed); the manual `browser-checks` job.
* The full gate `scripts/test-all.ps1` and the browser suites on SwiftShader (G9 still open).
* The other browser specs (farm, webgl, realism, lab, decision, twin, day13); their code paths changed only through the access token in the proxy, which the
  specs above exercise.
* The full mutation run (111 + 9 new); only the four subsets above.
* A second Windows computer; a real screen reader; a real presentation clicker (simulated with Page Down).
