# Release-readiness checklist (audit of 2026-11-28, updated 2026-11-29 at the end of the plan; branch `wip/day10-g9-calibration-foundation`)

Verdict: **NOT READY for a public release or a `v1.0.0` tag.** It is fine as a private, locally run portfolio project. Day 21: version 0.10.0, full gate 19/19
on the final code (`docs/evidence/day21/`). Day 20: G9 passed and the project licence
is MIT. Still blocking: the FAO permission for G4 is missing, the AquaCrop-OSPy licence question is unresolved, CI has not run on GitHub (account billing), and the
fresh-clone release gate has not been run on a second machine. Every line below was checked on this date with the stated command or file; nothing is assumed.

## 1. Gates and tests

| Item | Status | Evidence / action |
|---|---|---|
| G1-G3, G5-G8 | PASSED | `docs/status/previous_milestone_audit.md`, `PROJECT_PLAN.md` |
| G4 FAO 7.3 cross-check | **BLOCKED** (external) | written FAO permission not in `docs/validation/permission/`; owner action |
| G9 calibration foundation | **PASSED (Day 20)** | owner's remedy (own browser per software-renderer test); full gate at the first attempt: 19/19 steps, backend 783, Vitest 474, browser 124/124 (`docs/evidence/day20/gate_attempt1_raw.txt`) |
| Backend tests | 741 passed, 1 deselected (live NASA test by design) | `pytest -q`, 2026-11-28 |
| Frontend typecheck / Vitest / build | pass / 351 passed / pass | gate attempts 6 and 7 |
| Browser tests (Playwright) | 64/64 in attempt 6; 63/64 in attempt 7 (SwiftShader only) | `docs/evidence/day10/` |
| Mutation checks | 105/105 (2026-11-09) + 6/6 scoped for the robustness sweep; full 111 not re-run | `docs/evidence/day10/mutation_checks.txt`, `day11/mutation_checks_robustness_subset.txt` |
| Fresh-clone install and test (original release gate) | **done on this machine** (Day 17): clean clone, packages downloaded from the lock files with empty caches, one-command start, engine simulation identical to the committed recorded result, all views, backend 741 passed (`docs/evidence/day17/FRESH_CLONE.md`) | Day 18: `scripts/check-setup.ps1` and `docs/SETUP_WINDOWS.md` prepare it. Still to do: a second, clean machine (**none was available**) (Python, Node.js and Playwright browsers were shared); Linux/macOS never tested (the scripts and Playwright config assume Windows) |
| One-command demo | Day 17: `scripts\start-demo.ps1` / `stop-demo.ps1` (Windows PowerShell 5.1 and 7), guided tour | browser opening and `-Wait` mode not run in automation |
| Continuous integration | **workflow ready, not yet run on GitHub** (Day 18): `.github/workflows/ci.yml`, backend + frontend blocking on Windows, browser checks manual and non-blocking; local replay of both blocking jobs from the workflow file in the temporary clone at `dddcdfd` (no local changes; Day 17 venv reused, node_modules reinstalled by npm ci): **PASSED** (18/18 steps) | first run needs a push (owner decision); skipped checks and reasons in `docs/ci/CI.md` |
| Accessibility | Day 16 contrast test, skip link, `<h1>`, focus outlines, keyboard charts and timeline, 3D text description, reduced motion; **Day 18 automated axe-core audit**: 4 views + tour, light and dark, WCAG 2.2 A/AA, **0 violations** after fixing 5 findings (`docs/evidence/day18/axe/`) | SVG chart-text contrast (axe "incomplete") measured directly on Day 19: 0 failures, lowest 5.75:1 light / 6.82:1 dark (`frontend/e2e/chart-text-contrast.spec.ts`); no session with a real screen reader |
| Tablet viewport | Day 15: 1024x768 and 768x1024 in desktop Chromium (e2e `tablet.spec`) | no real touch device or Safari / iPadOS |

## 2. Dependencies and build

| Item | Status | Evidence |
|---|---|---|
| Third-party notices | Day 19: `THIRD_PARTY_NOTICES.md` generated from the installed Python packages and the npm lock (38 Python, 66 npm in the app tree, 140 npm dev tools); one npm package declares no licence (`webgl-constants`) | `scripts/generate_notices.py --check` (in CI) |
| Python lock reproduces the environment | yes; `pip check` clean; lock is exact but **not hash-pinned** | `requirements.lock`; gate "lock matches env" |
| npm lock | `npm ci` reports 0 vulnerabilities (2026-11-28) | `npm ci` output |
| Native binaries blocked by Windows Application Control | pandas 3.x (avoided by the pin), two optional fontTools extensions, and the first launch of a newly downloaded Chromium (2026-11-28) | `DEVELOPMENT_LOG` Day 1, 2, 10 |
| Bundle size | Day 16: views and the 3D scene load on demand; overview 365 kB of JS, 3D farm 1,309 kB (three.js chunk 934 kB, only on 3D views) | `docs/evidence/day16/bundle_per_view_chromium-gpu.json`; Vite still warns about the three.js chunk (> 500 kB) |
| Deprecation warnings | Starlette's TestClient with httpx; THREE.Clock deprecated | test output |

## 3. Security and data protection

| Item | Status | Evidence |
|---|---|---|
| Credentials in tracked files | none found (patterns: api/secret keys, passwords, private keys, AWS/GitHub/Slack tokens) | `git grep` over all tracked files except evidence logs and lock files |
| `.env`, keys, credentials | git-ignored | `.gitignore` |
| Restricted NIS originals | git-ignored, not tracked | `git check-ignore`, `git ls-files` |
| Scientific API exposure | **Day 18 fix**: engine runs only for local, unforwarded requests with a local Host and Origin and, under `start-demo.ps1` / Playwright, a per-run token; `RICETWIN_DEPLOYMENT_MODE=server` switches them off; security headers; JSON errors without internals; no CORS (tested); 8/8 access mutations caught | `docs/evidence/day18/SECURITY_REVIEW.md`; still no user authentication: **do not deploy publicly** |
| Personal paths in committed evidence | gate logs contain the local Windows user path (`C:\Users\<user>\...`), as in 15 earlier evidence files | owner decision before making the repository public |
| Named contact addresses | FAO's public contact addresses (from FAO's own notice) appear in planning documents | review before publishing |

## 4. Contracts and consistency

| Item | Status | Evidence |
|---|---|---|
| API contracts | exported JSON Schemas match the Pydantic models; TypeScript parity tests pass | `export_contract_schema.py --check`, Vitest contract tests |
| Recorded API test data | match fresh runs (5 files) | `generate_recorded_result.py --check` |
| Versions | **aligned on Day 19**: project version 0.9.0 in `VERSION`, `pyproject.toml`, `ricetwin.__version__` (API and `/api/health`), `package.json`, `package-lock.json`; interface versions separate (contract 1.0.0, API "1") | `scripts/version.py --check` (in CI); `docs/release/VERSIONING.md` |
| Stale metadata | **fixed on Day 19**: `backend/pyproject.toml` description; the `scripts/test-all.ps1` header now lists its 19 steps | - |
| Evidence manifests | Days 1-7 53/54, Day 8, Day 9, Day 10, Day 11 and the frozen weather verify; one Day 1 hash was recorded from a working copy whose bytes differed from the committed file | `DEVELOPMENT_LOG` Day 10 continuation |

## 5. Licensing (blocks publication)

| Item | Status |
|---|---|
| Project licence | **resolved Day 20: MIT** (`LICENSE`), owner's choice; covers the project's own code and documentation only |
| AquaCrop-OSPy 3.1.0 | metadata says MIT, the bundled licence file is Apache-2.0; unresolved; local execution only |
| FAO AquaCrop 7.3 | not used, not vendored; FAO terms are non-commercial "upon request" |
| NIS statistics | originals not redistributed; derived figures committed with attribution; terms not stated by NIS |
| NASA POWER, Copernicus DEM, ODC boundaries | attribution recorded; the Copernicus acknowledgement wording is still unverified |

## 6. Owner decisions needed (in order)

Day 19: the authoritative list is now `docs/release/RELEASE_CHECKLIST.md` section 2, read by `scripts/release_check.py`.

1. Done on Day 20: remedy chosen (own browser per test); G9 passed.
2. Store FAO's written reply in `docs/validation/permission/` (unblocks G4), or accept G4 as permanently out of scope.
3. Done on Day 20: project licence MIT. Still open: ask the AquaCrop-OSPy maintainers about theirs.
4. Decide whether to create `main`, push and tag (not done; no branch, tag or push was created during this audit).
5. Done on Day 18: axe approved and added (dev-only). Day 20: pushed; GitHub did not start the job (account payment or spending limit, Billing & plans).
