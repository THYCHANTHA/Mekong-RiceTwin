# Continuous integration (Day 18)

Workflow: `.github/workflows/ci.yml`. **Day 20: the branch was pushed (owner's approval) and GitHub reported `startup_failure` for the push run and for a
manual run: no job started.** Repository settings allow Actions and all actions. The run page (read by the owner; the API shows no annotations) gives the reason:
"The job was not started because recent account payments have failed or your spending limit needs to be increased. Please check the 'Billing & plans' section in your settings."
So the workflow itself was never evaluated; it is an account billing matter for the owner (run: https://github.com/THYCHANTHA/Mekong-RiceTwin/actions/runs/46168293637). Private repositories use the account's Actions minutes (Windows runners count double); public repositories do not.
Once billing is resolved, re-run the workflow from the run page or push again. The blocking jobs pass when replayed locally from the workflow file with
`scripts/ci_local.py` (`docs/evidence/day18/CI_RESULTS.md`, `docs/evidence/day19/`).

## Jobs

| Job | When | Blocking | Steps |
|---|---|---|---|
| `backend` | every push, pull request, manual run | yes | Python 3.12 (pip cache keyed on `backend/requirements.lock`); `backend\.venv` from the lock; installed packages must equal the lock; `pip check`; release checks in machine-only mode (`scripts/release_check.py --machine-only`, Day 19: one project version, `THIRD_PARTY_NOTICES.md` up to date, every evidence manifest verifies, secret scan, no restricted files tracked, release documents present, clean tree without tags); pytest with JUnit output; generator `--check` steps (synthetic fixture, contract schemas, recorded API data, observation template, robustness sweep); `compileall`; upload of the pytest results |
| `frontend` | every push, pull request, manual run | yes | Node.js 24.11.1 (npm cache keyed on `frontend/package-lock.json`); `npm ci`; `npm audit --audit-level=high`; typecheck; Vitest with JUnit output; production build; upload of the Vitest results and of `dist/` |
| `browser-checks` | manual run with "browser_checks" ticked | **no** (`continue-on-error`) | Chromium for Playwright (cached); axe accessibility audit, guided tour and keyboard tests on SwiftShader; upload of the Playwright report and the axe results |

All jobs run on `windows-latest`: the project is only tested on Windows, and the scripts and the Playwright configuration use Windows paths.
`permissions: contents: read`; no secrets are used; a newer push to the same branch cancels the older run.

## What CI does not run, and why

| Not run | Why | Where it is checked instead |
|---|---|---|
| The live NASA POWER test (`-m live`) | needs the internet; every other test blocks network access (`backend/tests/conftest.py`) | by hand: `pytest -m live` |
| NIS source-register and ingestion checks (`register_cambodia_sources.py --check`, `ingest_cambodia_agriculture.py --check`) | they read the NIS originals, which are not in the repository because NIS states no licence; CI must not download them without terms | locally, after restoring the originals (README > Installation) |
| The browser suites as a blocker | GitHub runners have no GPU, and the software-renderer suite has the open intermittent GPU-process stall (gate G9, `docs/evidence/day10/swiftshader_stall_diagnosis.md`) | `scripts/test-all.ps1` locally (both renderers); the manual `browser-checks` job |
| Mutation checks (`backend/scripts/mutation_check.py`) | each mutation re-runs the test suite (tens of minutes) | locally; `--only <text>` runs a subset |
| `pip-audit` | it would be a new dependency; not approved | dependencies are exact pins; `npm audit` covers the frontend |

No test was weakened or skipped inside the jobs: pytest and Vitest run their complete default selections.

## Run the same steps locally

```powershell
python scripts\ci_local.py --report ci_local.json      # needs PyYAML in that Python; best in a clean clone
```
