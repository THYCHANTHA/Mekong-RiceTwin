# Release checklist for 1.0.0 (Day 19)

Current version: **0.9.0** (release-candidate preparation, not released). This checklist decides when 1.0.0 may be tagged. Part 1 is checked by a
script; part 2 needs the owner or an outside party. `scripts/release_check.py` runs part 1 and lists every row of part 2 whose status does not start
with "resolved", so this table is the single place where a blocker is marked resolved.

```powershell
backend\.venv\Scripts\python.exe scripts\release_check.py --json release_check.json
```
Exit 0 = ready; 2 = machine checks pass but owner items remain; 1 = a machine check failed.

## 1. Automated (scripts/release_check.py)

| Check | Pass condition |
|---|---|
| version | `VERSION`, `backend/pyproject.toml`, `backend/src/ricetwin/__init__.py`, `frontend/package.json` and `package-lock.json` agree; `CHANGELOG.md` has the section |
| notices | `THIRD_PARTY_NOTICES.md` equals a fresh generation from the installed Python packages and the npm lock |
| evidence | every evidence manifest (Days 1-18 and the frozen weather) verifies; the one documented Day 1 mismatch is reported as KNOWN |
| secrets | `scripts/check_secrets.py` finds nothing in tracked files |
| restricted | no NIS originals, FAO files or `.env` files tracked |
| documents | README, CHANGELOG, THIRD_PARTY_NOTICES, VERSION, user guide, limitations, setup guide, deployment review, this checklist, versioning, CI, release readiness, `.env.example` |
| git | clean working tree, no tags |

Also required before tagging, run by hand (not part of the script because they take long or need a browser):
`scripts/test-all.ps1` all steps PASS on this machine; the CI workflow green on GitHub; `python scripts/ci_local.py` in a clean clone.

## 2. Owner decisions and external items

| # | Item | Status | Evidence / next step |
|---|---|---|---|
| 1 | Project licence (`LICENSE` file) | resolved on Day 20: MIT, chosen by the owner | `LICENSE`; covers the project's own code and documentation |
| 2 | AquaCrop-OSPy licence (metadata MIT vs bundled Apache-2.0) | open: ask the maintainers | `docs/licenses/third-party-notes.md`; engine runs stay local until resolved |
| 3 | G9 calibration foundation gate | resolved on Day 20: own browser per software-renderer test (owner's choice); full gate passed at the first attempt (19/19 steps, 124/124 browser tests) | `docs/evidence/day20/gate_attempt1_raw.txt`, `docs/evidence/day20/IMPLEMENTATION_NOTES.md` |
| 4 | G4 FAO AquaCrop 7.3 cross-check | open: waits for FAO's written permission (or owner accepts G4 as out of scope) | `docs/validation/permission/` |
| 5 | First CI run on GitHub | open: pushed on Day 20 (owner approval), but GitHub did not start the job: account payment failed or spending limit too low (owner: Billing & plans) | https://github.com/THYCHANTHA/Mekong-RiceTwin/actions/runs/46168293637; local replay passes (`docs/evidence/day19/`) |
| 6 | Second, clean Windows computer | open: no computer available | `docs/SETUP_WINDOWS.md`, `scripts/check-setup.ps1` |
| 7 | Personal paths in committed gate logs | open: owner decision before the repository is public | `docs/status/RELEASE_READINESS.md` section 3 |
| 8 | Manual review of SVG chart-text contrast | resolved on Day 19 by an automated browser check (`frontend/e2e/chart-text-contrast.spec.ts`) | `docs/evidence/day19/` |
| 9 | `main` branch, push and `v1.0.0` tag | open: owner decision, after items 1-7 | never done without explicit approval |

## 3. What 1.0.0 will and will not mean
1.0.0 will mean: the application, its tests and its documentation are complete and reproducible for local use, with every limitation stated.
It will **not** mean the crop model is calibrated or validated for Cambodia, or that the application may be offered to the public as a service.
