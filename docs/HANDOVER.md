# Hand-over: Mekong RiceTwin 0.10.0

For whoever takes over the project (the owner, a collaborator, a reviewer). One page per question; every link leads to the detail.

## 1. What it is, in three sentences
A local web application that simulates a rice paddy near Prey Veng, Cambodia, day by day with the crop model AquaCrop-OSPy on frozen NASA POWER weather
(2019-2023), and shows it as a 3D farm, an agricultural overview, a Scenario Lab and an irrigation Decision Lab. The model is **PROVISIONAL and not
calibrated for Cambodia**: results are what-if experiments, not forecasts ([LIMITATIONS](LIMITATIONS.md)). It runs on one Windows computer; nothing is deployed.

## 2. Run it
| Task | Command (PowerShell, repository root) |
|---|---|
| Check a new computer | `powershell -NoProfile -ExecutionPolicy Bypass -File scripts\check-setup.ps1 -Online` ([SETUP_WINDOWS](SETUP_WINDOWS.md)) |
| Install and start, open the guided tour | `powershell -NoProfile -ExecutionPolicy Bypass -File scripts\start-demo.ps1 -Install` |
| Present (5 or 10 minutes, speaker notes, timer) | `... scripts\start-demo.ps1 -Present 5` ([PRESENTER_SCRIPT](PRESENTER_SCRIPT.md)) |
| Stop | `powershell -NoProfile -ExecutionPolicy Bypass -File scripts\stop-demo.ps1` |
| Use it | [USER_GUIDE](USER_GUIDE.md): guided tour, 3D farm, Scenario Lab, overview, Decision Lab, keyboard |

## 3. Test it
| Scope | Command | Takes |
|---|---|---|
| Everything (the project gate, 19 steps, both renderers) | `powershell -NoProfile -ExecutionPolicy Bypass -File scripts\test-all.ps1` | about 30-40 min |
| Backend | `cd backend; .\.venv\Scripts\python.exe -m pytest -q` | about 1 min |
| Frontend | `cd frontend; npm run typecheck; npm test; npm run build` | about 1 min |
| One browser spec | `cd frontend; npm run build; $env:RICETWIN_API_PORT='8765'; npx playwright test e2e/tour.spec.ts --project=chromium-gpu` | minutes |
| What CI runs, locally | `python scripts\ci_local.py` (needs PyYAML; best in a clean clone) | about 3 min |
| Release readiness | `backend\.venv\Scripts\python.exe scripts\release_check.py` | seconds |
| Do the tests catch bugs? | `backend\.venv\Scripts\python.exe backend\scripts\mutation_check.py [--only text]` | long |

Rules that keep the evidence trustworthy: never `--update` expected values to make a test pass; generators have `--check` modes; evidence folders
(`docs/evidence/dayNN/`) are append-only and hashed; `npm test` (not bare `npx vitest`) because of the drive-letter issue (`docs/evidence/day13/`).

## 4. Change it
* Architecture: [ARCHITECTURE.md](../ARCHITECTURE.md) and the README's architecture section. Backend `backend/src/ricetwin/` (weather, ETo, crop-engine adapter,
  API, scenario and decision services, calibration framework, access policy); frontend `frontend/src/` (3D scene, views, tour and presenter mode).
* Contracts: Pydantic models are exported to JSON Schemas (`backend/scripts/export_contract_schema.py`), and the TypeScript types are checked against them.
* Engine runs are guarded by `backend/src/ricetwin/api/access.py` (local, unforwarded, token from the demo); read [the security review](evidence/day18/SECURITY_REVIEW.md)
  before changing it.
* Versions: `python scripts\version.py --set X.Y.Z`, then a CHANGELOG section ([VERSIONING](release/VERSIONING.md)).
* Third-party notices: regenerate with `backend\.venv\Scripts\python.exe scripts\generate_notices.py` after any dependency change.

## 5. Status on 2026-11-29 (Day 21, end of the 21-day plan)
| Area | State |
|---|---|
| Gates | G1-G3, G5-G9 **passed**; **G4 blocked** (FAO's written permission). Day 21 full gate on the final code: 19/19 steps (attempt 2; attempt 1 failed one GPU browser test, see `docs/evidence/day21/`) |
| Tests | backend 783 passed (1 live test deselected by design), Vitest 476, Playwright 126 (63 per renderer), axe 0 violations, mutation checks in `docs/evidence/` |
| Crop model | AquaCrop-OSPy 3.1.0, **PROVISIONAL - NOT LOCALLY CALIBRATED** (no field observations exist) |
| Version | 0.10.0 (not released, no tag); licence of the project's own code: MIT; 3D assets CC0 (`frontend/public/assets/cc0/SOURCES.md`) |
| GitHub | branch `wip/day10-g9-calibration-foundation` pushed (private repository); CI did not start: account payment or spending limit (owner: Billing & plans); local replay passes |
| Deployment | none; public deployment stays disabled (licence and security conditions in `docs/deployment/DEPLOYMENT_READINESS.md`) |
| Release check | `scripts\release_check.py`: machine checks pass; owner blockers listed (verdict NOT READY FOR RELEASE, by design) |

**Reading order for a reviewer:** [CASE_STUDY](CASE_STUDY.md) (one page), [FINAL_REPORT](FINAL_REPORT.md) (gates and verification), then this page.

## 6. Open items and who decides
The authoritative list is [RELEASE_CHECKLIST.md](release/RELEASE_CHECKLIST.md) section 2; `scripts\release_check.py` prints the open ones.

## 7. Where the history is
[DEVELOPMENT_LOG.md](../DEVELOPMENT_LOG.md) (day by day), [CHANGELOG.md](../CHANGELOG.md), [PROJECT_PLAN.md](../PROJECT_PLAN.md) (gates), `docs/evidence/dayNN/`
(raw evidence with SHA-256 manifests), [RELEASE_READINESS.md](status/RELEASE_READINESS.md) (audit).
