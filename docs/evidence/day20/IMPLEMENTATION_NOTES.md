# Day 20 implementation notes

## Owner decisions (asked at the start of the day)
| Question | Answer |
|---|---|
| G9 remedy for the SwiftShader GPU-process stall | own browser per test (the recommended option) |
| Push the WIP branch to GitHub | yes (no `main`, no tag, no force-push) |
| Licence of the project's own code | MIT |

## G9 remedy: a fresh browser per software-renderer test
* Playwright's `browser` fixture is worker-scoped, so it cannot simply be replaced per test. `frontend/e2e/fixtures.ts` overrides it (same scope) with a
  thin wrapper around the worker's browser: only `newContext()` changes; it launches a fresh browser with the worker's default launch options (SwiftShader
  flags, headless, trace directories) and creates the context there. Everything else (context options such as baseURL, viewport and colour scheme,
  tracing, screenshots) still goes through Playwright's normal context factory, which calls that `newContext()`.
* **First version failed**: it closed the per-test browser without waiting. In the reproduction the farm test after the performance test still failed:
  the heavy browser was still shutting down and, on the CPU-bound software renderer, starved the next test's browser. The context's `close()` now awaits
  the browser's exit, and Playwright awaits the context's close at the end of every test.
* Enabled only for `chromium-swiftshader`; `chromium-gpu` keeps one browser per worker. `RICETWIN_SHARED_SWIFTSHADER_BROWSER=1` restores the shared browser,
  for diagnosis only.
* Every spec now imports `test` and `expect` from `./fixtures` (which re-exports everything else from `@playwright/test`).
* Nothing about the tests themselves changed: same assertions, timeouts, retries (0) and browser version.

## Reproduction used (Day 10 mechanism B): decision spec, then farm spec, `chromium-swiftshader`
| Run | Browser | Result | File |
|---|---|---|---|
| A1 | shared (old behaviour) | **2 failed**: the farm test after the performance test (no canvas within 15 s); a decision test whose context could not be created within 60 s | `g9/A_shared_browser_run1.txt` |
| B1 | own browser, close not awaited | **1 failed**: the farm test after the performance test | `g9/B_own_browser_run1.txt` |
| C1 | own browser, close awaited | **14/14 passed** (2.8 min) | `g9/C_own_browser_awaited_close_run1.txt` |
| C2 | same | **14/14 passed** (3.0 min) | `g9/C_own_browser_awaited_close_run2.txt` |

## Push and CI
* `git push origin wip/day10-g9-calibration-foundation`: `5839ac0..3ddce90`, a normal fast-forward push. Repository: private.
* GitHub Actions reported `startup_failure` for the push run (46168293637) and for a manual run (46168353490); no job started. Repository settings allow
  Actions and all actions; the API returns no logs and no annotations for a startup failure. **Reason, read by the owner on the run page:**
  "The job was not started because recent account payments have failed or your spending limit needs to be increased. Please check the 'Billing & plans' section in your settings."
  The workflow was never evaluated; resolving it is an account billing decision for the owner. Not retried with more pushes.
* The push also created queued check suites for other GitHub apps installed on the account (Vercel, Render, Cursor, Claude). **No deployment, commit status
  or environment was created** (checked through the API).

## Licence
* `LICENSE` (MIT, "Copyright (c) 2026 THYCHANTHA", the git user name); `license` fields in `pyproject.toml` and `package.json` (+ lock). Scope stated in the
  README and notices: the project's own code and documentation only.

## Gate after the remedy
* `scripts\test-all.ps1` ran once, unchanged, after commit `3ddce90`: **PASS (all 19 steps)**, Playwright 124/124 (16.1 min). G9 is passed.

## Owner request: realism of the 3D farm (end of Day 20)
* The owner supplied reference photos (golden harvest fields with workers in hats and checked shirts, a two-wheel tractor in a flooded field, palms on the
  bunds) and a video of a demonstration field. They are used **as visual reference only**: they are third-party material (one carries a watermark) and are
  not copied into the project. A personal portrait in the same folder was not used.
* Decisions (asked): **CC0 assets** may be added (sources and licences recorded in the notices); **midday sky** like the references; the work starts
  **after** this gate, as a separate commit followed by a new gate run.
* Candidate assets checked (CC0, Poly Haven): sky `kloofendal_48d_partly_cloudy_puresky`; textures `brown_mud`, `mud_cracked_dry_03`, `aerial_grass_rock`.
  People: Quaternius Universal Animation Library 2 (CC0, includes farming animations) is a candidate; to be evaluated for size and software-renderer cost.
  Expected outcome: a clear step towards realism; photographic realism is not reachable in a real-time browser scene (stated in the Day 20 report).
