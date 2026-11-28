# Day 18 CI results

## Status
* **The workflow has not run on GitHub.** Running it needs a push, and nothing is pushed until the owner decides. No CI run id or badge exists.
* **Local replay: PASSED, 18/18 steps** (`ci_local_replay.json`, `ci_local_replay_log.txt`), with `scripts/ci_local.py`, which reads
  `.github/workflows/ci.yml` and runs each `run:` step the way GitHub runs `shell: pwsh` steps.

## Where and how the replay ran
| Item | Value |
|---|---|
| Folder | `D:\rt-fresh`, the temporary clone from Day 17, fast-forwarded to commit `dddcdfd` (the commit that adds the workflow); `git status` clean |
| Clean-up limits | removing the clone's ignored folders (`git clean -fdX`) was refused by the permission system, so the Day 17 `backend\.venv` (built from the same `requirements.lock`) was reused: the workflow's "installed packages equal requirements.lock" step verified it. `npm ci` deleted and reinstalled `frontend\node_modules` itself |
| Tools | Python 3.12.5 and Node.js 24.11.1 of this machine (the versions the workflow pins); Windows 11, PowerShell 7 for the steps |
| Not replayable | `actions/checkout`, `setup-python`, `setup-node`, `upload-artifact`, `cache`: checked instead (git working copy; versions; artifact paths exist) |

## Steps
| Job | Step | Result |
|---|---|---|
| backend | checkout / setup-python (checked) | git working copy; Python 3.12.5 |
| backend | Create `backend\.venv` from `requirements.lock` | ok, 4.3 s (all requirements already satisfied) |
| backend | Installed packages equal the lock; `pip check` | ok, 1.5 s |
| backend | Secret scan of tracked files | ok, 1.3 s (0 findings) |
| backend | pytest (offline; live test deselected) | ok, 54.3 s (766 passed, 1 deselected) |
| backend | Generator `--check` x5 (synthetic fixture, contract schemas, recorded API data, observation template, robustness sweep) | ok, 24.6 s |
| backend | compileall | ok, 0.5 s |
| backend | upload pytest results (checked) | `backend/test-results/` present |
| frontend | checkout / setup-node (checked) | git working copy; Node.js v24.11.1 |
| frontend | `npm ci` | ok, 11.5 s |
| frontend | `npm audit --audit-level=high` | ok, 1.9 s (0 vulnerabilities) |
| frontend | Typecheck | ok, 2.3 s |
| frontend | Vitest with JUnit output | ok, 29.8 s (471 passed, 38 files) |
| frontend | Production build | ok, 2.9 s |
| frontend | upload Vitest results, upload `dist/` (checked) | both present |

Total time of the blocking jobs here: about 2.5 minutes (GitHub's Windows runners are slower and install packages from the caches or the network).

## What could still differ on GitHub (not verified)
* `windows-latest` image details (PowerShell 7 version, long-path settings, a lower-case or upper-case drive letter in the workspace path; the Vitest
  launcher handles the latter).
* Package downloads on a cold cache (first run) and `npm audit` network access.
* The `browser-checks` job (manual, non-blocking) was not replayed: it needs Playwright's Chromium download on the runner and SwiftShader.
