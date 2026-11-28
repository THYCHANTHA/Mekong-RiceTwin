# Fresh-clone verification (2026-11-28, this machine)

**Result: PASSED.** A new developer's path (clone, install from the lock files, build, start with one command, run a real simulation, open every view) worked
from a clean clone without manual steps. The working repository `D:\Mekong-RiceTwin` was not reset or changed by this check.

## Setup
| Item | Value |
|---|---|
| Clone | `git clone --branch wip/day10-g9-calibration-foundation D:\Mekong-RiceTwin D:\rt-fresh` (local clone: the new commits are not pushed) |
| Commits verified | `0b4b653` (full install), then `081e1c4` after `git pull --ff-only` (rebuild and restart) |
| Before install | no `backend\.venv`, no `frontend\node_modules`, no NIS originals (`data\reference\cambodia_agriculture\raw\`), clean `git status` |
| Package caches | `PIP_NO_CACHE_DIR=1` and an empty `npm_config_cache`: every package was downloaded |
| Shared with the working copy (not re-tested) | the installed Python 3.12.5 and Node.js 24.11.1, Playwright's browsers (`%LOCALAPPDATA%\ms-playwright`), Windows itself |
| Ports | API 8100, web 5200 (the working copy's defaults stayed free) |

## Steps and results
| # | Step | Command | Result |
|---|---|---|---|
| 1 | Install, build, start | `powershell -NoProfile -ExecutionPolicy Bypass -File scripts\start-demo.ps1 -Install -Production -ApiPort 8100 -WebPort 5200 -NoBrowser` | **exit 0 in 135.4 s**: venv created with Python 3.12.5, `requirements.lock` installed, `npm ci` added 160 packages in 44 s, production build, both services ready, crop model available (`fresh_clone/start_demo_install_transcript.txt`) |
| 2 | Lock reproduced | `pip freeze` vs `backend\requirements.lock`; `pip check` | 38 of 38 pins identical, no extra package; "No broken requirements found" |
| 3 | One engine simulation | `POST /api/simulations {"source":"local_scientific","scenario":"normal"}` through the web app's `/api` | HTTP 200, computed (not cached) in 0.2 s; AquaCrop-OSPy 3.1.0, `PROVISIONAL`, `NOT_CALIBRATED_NOT_LOCALLY_VALIDATED`; **`simulation_id` `sim_034c84e04ac006ab8c20` and `result_sha256` `034c84e0...bf67a` identical to the committed recorded result**; season summary identical (dry yield 7.323 t/ha, 104 days, rain 898 mm) |
| 4 | Product pages in a real browser (Chromium, hardware GPU) | `fresh_check.mjs` (Playwright) | Overview: default season simulated. 3D farm: synthetic demonstration first, then the engine run with the WebGL scene mounted. Scenario Lab: 3 scenarios compared. Decision Lab: 37 candidates, `FEASIBLE_STRATEGY_FOUND`. Guided tour opens on step 1. **No page or console errors.** 12/12 checks (`fresh_clone/fresh_clone_checks.json`, screenshots `fresh_clone/fresh_0*.png`) |
| 5 | Backend tests | `backend\.venv\Scripts\python.exe -m pytest -q` | **741 passed, 1 deselected** (the live NASA POWER test, by design) in 53 s (`fresh_clone/backend_pytest_summary.txt`) |
| 6 | Stop | `scripts\stop-demo.ps1` | both processes stopped, ports 8100 and 5200 free |
| 7 | Nothing written into tracked files | `git status --short` | empty; only ignored folders appeared (`.demo/`, `backend/.venv/`, `__pycache__/`, `frontend/dist/`, `frontend/node_modules/`) |
| 8 | Update and restart | `git pull --ff-only` (to `081e1c4`), steps 1 (without `-Install`), 3, 4, 6, 7 | start exit 0 in 7.3 s; 12/12 checks; clean tree (`fresh_clone/start_demo_rerun_transcript.txt`) |

## Configuration, data and files a new developer needs
| Question | Answer from the fresh clone |
|---|---|
| Environment variables | none required (all optional, `.env.example`) |
| Secrets | none |
| Database | none |
| Data files | the frozen weather `data/weather/prey_veng_angkor_tret_2019_2023/` is in the repository and is enough for every view |
| NIS originals | absent, as expected; the app does not need them (only the gate's source-register check does; README > Installation) |
| Missing files | none found |

## Problems found, and what was done
| Problem | Where | Fixed? |
|---|---|---|
| The start script did not return to a caller that read its output through a pipe (the servers inherited the pipe handle) | found while testing in the working copy, before the clone | **fixed** (shell-started processes; `IMPLEMENTATION_NOTES.md`) |
| The installation and start were several manual steps in two terminals | README | **fixed**: one command with `-Install`; the manual steps remain documented |
| `npm ci` prints an "npm notice: new minor version" message | npm 11.6.2 | harmless, not changed |
| Only Windows is supported by the scripts (`backend\.venv\Scripts\python.exe`, PowerShell, `taskkill`); the Playwright config uses Windows paths | scripts, `playwright.config.ts` | **not fixed**: Linux/macOS remain untested (release checklist) |
| Python must be 3.12 exactly (the lock is built for it); `-Install` uses the `py -3.12` launcher, else `python` | start script | documented; checked with a clear message |

## Not verified
* A **second, clean machine** (other Windows install, no shared Python/Node/Playwright): still open in the release checklist.
* The browser tests (`npx playwright test`) and the full gate inside the fresh clone (they would use the shared Playwright browsers).
* The default-browser opening (`Start-Process <url>`) and the `-Wait` / Ctrl+C mode of the start script: not run in automation, which has no desktop
  browser or console to interrupt.
* Cloning from GitHub: the Day 17 commits are local only (nothing was pushed).

The clone folder `D:\rt-fresh` was created only for this check (about 1 GB with the environments). It is **still on disk**: removing it was blocked by the agent's file-protection rules, so it is left for the owner to delete (no process is running from it; nothing in it is needed).
