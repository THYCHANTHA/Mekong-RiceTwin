# Previous-milestone closure audit (Days 1-7), performed before Day 8

Performed 2026-11-09 against the repository, not against status descriptions. Method: read Git history and committed evidence, re-computed hashes, diffed code against the milestone commits, re-read the final gate output, inspected running processes. Tests were **not** repeated for unchanged code where committed evidence exists; the one fresh full run is the final G6 gate (`docs/evidence/day07/test-all_final.txt`, 14/14 steps, exit 0), which re-executes every earlier day's tests (backend 521, Vitest 209, Playwright 38 incl. the G1 WebGL tests on software and hardware).

Hash manifest of all committed evidence and the frozen dataset: `docs/status/evidence_hashes_days01-07.txt` (54 files, all verify; nothing under `docs/evidence/` or `data/weather/` changed since its commit).

## 1. Milestone table
| Day | Milestone | Evidence | Commit | Test status | Outstanding items | Final disposition |
|---|---|---|---|---|---|---|
| 1 | Research, plan, requirements, architecture | `PROJECT_PLAN.md`, `REQUIREMENTS.md`, `ARCHITECTURE.md`, `MODEL_ASSUMPTIONS.md`, `DEVELOPMENT_LOG.md` all present and tracked; `docs/evidence/day01/` (4 files) unchanged since commit; original wrong location (11.48 N, 105.99 E, in Vietnam) documented in `SCIENTIFIC_METHOD.md`, `DEVELOPMENT_LOG.md`; the Day 1 smoke-test yield (7.47 t/ha) is marked superseded (`MODEL_ASSUMPTIONS.md` E-1) and "not a validated or Cambodia-representative result" | `be9f7a4` | n/a (documents); later days' tests pass | (a) a stale `PROJECT_PLAN.md` status row ("awaits user confirmation" for the Prey Veng site, approved on Day 4) **closed in this audit**; (b) Day 1 evidence had no hash manifest: **closed** (`evidence_hashes_days01-07.txt`) | **COMPLETE WITH DOCUMENTED LIMITATIONS** (limitations: section 3) |
| 2 | G1 engineering foundation | git init, `.gitignore` (ignores `reference/`), `requirements.lock` (aquacrop==3.1.0), FastAPI health, Vite/React/R3F, Vitest, Playwright (software + hardware WebGL2), `scripts/test-all.ps1`; `docs/evidence/day02/` | `55495d9` | included in final gate: PASS (health tests, HealthIndicator, G1 WebGL specs now at `/?view=toolchain`, assertions unchanged) | none | **PASSED** |
| 3 | G2 weather and ETo | frozen dataset `data/weather/prey_veng_angkor_tret_2019_2023/`: `MANIFEST.sha256` 10/10 files OK; `weather_daily.csv` SHA-256 `22ee20e6...30e67` unchanged since commit; 1,826 rows 2019-01-01..2023-12-31; site Prey Veng / Svay Antor / Angkor Tret (11.55 N, 105.47 E); Copernicus elevation record present; FAO-56 Example 17 (ETo 5.7161 vs 5.72) and 18 (3.8803 vs 3.88) inside the 0.05 mm/day tolerance; attribution in `docs/DATA_DICTIONARY.md` | `3ffceda` | included in final gate: PASS (220 ETo tests, 241 weather/integration) | none | **PASSED** |
| 4 | G3 crop engine adapter | `crop_engine/` **unchanged since `89194bc`** (git diff empty); contracts, `ponded_water_mm`, closure 2.9e-13 mm, PaddyRice vs GDD, NORMAL / DROUGHT / EXCESS runs, ADR-001, ADR-002 (PROVISIONAL); determinism hash `034c84e0...` equals today's live API result; mutation 29/30 then 30/30 after the fix (Day 5 re-run) | `89194bc` | included in final gate: PASS | none new; the Day 4 limitations (potential-level yield about 2x national mean, no waterlogging response, reference cross-check missed its 2 %/5 % criterion, OSPy mirrors FAO 7.1) stay in force | **PASSED**, calibration status **PROVISIONAL** (kept) |
| 5 | G4 FAO 7.3 cross-validation | `docs/validation/oracle_report.md`, `input_parity_matrix.md`, `fao_permission_request.md` (draft, never sent from this repository); integrity checks and 30/30 mutation in `docs/evidence/day05/` (3 hashes OK) | `035bbb1` | final gate PASS; **no oracle run exists** | **Written FAO authorization is not in the repository** (`docs/validation/permission/` does not exist; no correspondence file anywhere; no `reference/`). See section 2. | **BLOCKED BY EXTERNAL DEPENDENCY** |
| 6 | G5 3D foundation | all scene components present (FarmScene, FarmTerrain, RicePlots, IrrigationCanals, WaterSurface, RicePlants, FarmCamera, PlotSelector, SceneLighting, Scenery, Mist, SkyBackdrop); four visual stages; water mapping; synthetic fixture with manifest; timeline; wind, mist; performance evidence (3 hashes OK, restored byte-identical after being overwritten on Day 7) | `282164e` (ancestor of HEAD); media scripts `a40f97d` | included in final gate: PASS (farm Playwright specs on both renderers) | none | **PASSED** |
| 7 | G6 simulation API integration | `POST /api/simulations`, `GET /api/simulations/sources`, both sources on one contract, provenance verification (server and client), local-only guard, error codes, 120 s timeout, cache and single in-flight execution, source selector, Run/Clear, loading/error, provenance panel, 3D driven by real engine output; `docs/evidence/day07/` (7 hashes OK) | `80d3ced` (working tree clean after it) | final gate 14/14 PASS; backend 521, Vitest 209, Playwright 38; mutation 38/39 caught, the survivor fixed and re-verified by a targeted run (the **full suite was not repeated** after that fix) | the full mutation suite will be re-run in the Day 8 gate; user approved G6 and no contradictory evidence was found | **APPROVED** (and PASSED) |

## 2. FAO permission (Day 5): what was and was not verifiable
* The instruction was to read the actual written authorization in `docs/validation/permission/`. **That directory does not exist and no FAO correspondence is stored anywhere in the repository.** The only FAO-related file is my own unsent draft request (with `[name]`/`[affiliation]` placeholders).
* You have told me that FAO agreed. A verbal report is not the written authorization, and I did not infer the scope from it. Nothing was downloaded, `reference/` was not created, `run_fao_oracle.py` was not written, and no oracle outputs or comparisons exist. I did not search any mailbox.
* **Scope cannot be extracted** (software installation/execution, non-commercial research use, generated input files, publication of derived numbers, charts and tables, public portfolio demonstration, attribution, restrictions, applicable version): all **unknown** until the text exists. Each purpose must be checked separately; permission to run it locally would not by itself cover publishing results or a public demonstration.
* **Action to unblock (owner: the user):** save the complete reply (headers, date, sender, full body, attachments' text) as text under `docs/validation/permission/` and tell me. I will then read the exact scope, verify the official 7.3 release and licence files and its SHA-256 against `docs/evidence/day01/fao_repo_inspection.txt`, work only inside the authorised scope, keep the software in the git-ignored `reference/`, run the oracle, and judge it against the **unchanged** tolerances (yield +-10 %, biomass +-10 %, canopy RMSE <= 0.05, ET +-10 %, harvest date +-3 days). A successful run would not by itself pass G4.

## 3. External limitations register
| # | Limitation | Owner / dependency | Evidence | Impact | Next action | Blocks Day 8? |
|---|---|---|---|---|---|---|
| L1 | FAO written permission absent from the repository (G4 cannot run) | user (obtain/store the FAO reply); FAO | no `docs/validation/permission/`, no `reference/` | no cross-implementation validation; model cannot be upgraded from PROVISIONAL (ADR-002); no public claim of validation | store the reply; then follow section 2 | **No.** Day 8 compares scenarios on the existing provisional engine and has no dependency on the oracle; its outputs stay labelled PROVISIONAL. The user approved G6 on the same basis. |
| L2 | AquaCrop-OSPy licence discrepancy: package metadata classifier **MIT**, bundled `licenses/LICENSE` is the full **Apache-2.0** text (re-inspected today); upstream not asked | upstream maintainers (`aquacropos/aquacrop`); user to open the issue | `aquacrop-3.1.0.dist-info/METADATA` and `licenses/LICENSE` | **no public deployment or redistribution of the dependency; local execution only**; no claim of unrestricted commercial rights; nothing vendored (verified: no AquaCrop file is tracked) | ask upstream; re-check before any public release | No |
| L3 | FAO permission does not resolve L2, and L2 does not affect L1: they are separate | n/a | n/a | both remain open independently | n/a | No |
| L4 | No field observations: no calibration or empirical validation for Cambodia | external data owners | ADR-002 | yields are potential-level (about 2x national mean), not forecasts | collect observations (future days) | No |
| L5 | Village "Ta Ream Lech" confirmed in the MEF village list but not geometrically verified (no village polygon layer) | MEF data availability | `docs/evidence/day04/location/` | location evidence stops at commune level | none until polygons exist | No |
| L6 | Hardware evidence covers one GPU (Intel Iris Xe), one browser (Chromium), one resolution | internal test coverage | `docs/visualization/performance_profile.md` | performance claims limited to that setup | test more devices when available | No |

## 4. Verdict
* Every previous milestone has a terminal status above. There is **no unreported pending mandatory engineering work**; the two items found (stale plan row, missing Day 1 hash manifest) were closed in this audit.
* The one prerequisite the instruction names, G6 committed with a clean tree, is met (`80d3ced`, clean).
* Day 8 is **not blocked** by L1-L6. The FAO blocker (L1) remains open and is reported above with its exact unblock action.

## 5. Processes
Running at audit time: dev servers I started at the user's request (an older API on port 8000 with its Vite on 5173, and a newer API on 8010 with Vite on 5174). No mutation or profiling process was running. Nothing was terminated.

---

## 6. Day 9 pre-flight re-audit (performed 2026-11-09, before any G8 work)

Method: Git inspection, re-verification of every committed evidence hash, a fresh backend run on the untouched HEAD, re-reading of the Day 8 gate and mutation outputs. Nothing was overwritten; the tree was clean at `ac18429` before this section was written.

| Item | What was checked (today) | Result | Disposition |
|---|---|---|---|
| Git | `git status` clean; HEAD `ac18429 feat(agriculture): add scenario comparison intelligence lab`; `89796b8` (audit), `80d3ced` (G6) are ancestors | clean | n/a |
| Days 1-7 evidence | `sha256sum -c docs/status/evidence_hashes_days01-07.txt` | 54/54 OK | unchanged from section 1 |
| Day 5 / **G4** | `docs/validation/permission/` **still does not exist**; no `reference/`; no FAO correspondence anywhere in the repository (searched by name `*permission*`, `*fao*`). The user again reports that FAO agreed; the written text was not provided, so its scope (local execution, publication of derived results, public demonstration, attribution, version) cannot be read. No binary was downloaded, verified or executed; no oracle comparison exists to review. | not verifiable | **BLOCKED BY EXTERNAL DEPENDENCY** (unchanged). Unblock action: section 2. G4 is not claimed passed or failed. |
| Day 7 / **G6** | approval recorded (section 1); `80d3ced`; final gate 14/14 (`docs/evidence/day07/test-all_final.txt`); mutation 38/39 + targeted fix; superseded by the Day 8 full mutation run (58/58, which contains all 39 Day 7 mutants) | consistent | **APPROVED** and **PASSED** |
| Day 8 / **G7** | `docs/evidence/day08/evidence_hashes.txt` 15/15 OK; gate `test-all_final.txt` **15/15 PASS, exit 0** (backend 629, Vitest 313, Playwright 56 on SwiftShader + Iris Xe); mutation run 2 **58/58 caught**, 20 mutated files byte-identical afterwards; NORMAL 7.323 / DROUGHT 3.493 / EXCESS 7.389 t/ha (`scenario_summary.json`, result hashes equal to Day 4); exports (4 files) present and hash-verified; docs (`docs/scenarios/*`, VALIDATION_REPORT Day 8) present; commit `ac18429`; tree clean | **fresh check today: backend `pytest -q` on the untouched HEAD = 629 passed, 1 deselected** (same count as the gate) | **PASSED** (model status PROVISIONAL; economics ILLUSTRATIVE) |
| Licence L2 | unchanged (metadata MIT vs bundled Apache-2.0 text) | open | local execution only |

**Verdict:** every previous mandatory item has a verified disposition. The only open item is G4, which is blocked by an external dependency (the written FAO authorization), not by unfinished engineering work. G8 does not depend on the FAO oracle; its outputs stay labelled PROVISIONAL. G8 work may begin.

---

## 7. Day 10 pre-flight re-audit (performed 2026-11-09, before any G9 work)

| Item | Checked today | Result | Disposition |
|---|---|---|---|
| Git | HEAD `08bf740 feat(agriculture): add smart irrigation decision lab` exists (`git cat-file -t` = commit); `git status --short` empty | clean | n/a |
| Evidence Days 1-7 | `sha256sum -c docs/status/evidence_hashes_days01-07.txt` | all OK | unchanged |
| Evidence Day 8 / Day 9 | `docs/evidence/day08/evidence_hashes.txt`, `docs/evidence/day09/evidence_hashes.txt` | all OK (0 failures) | unchanged |
| Day 1-7 milestones | sections 1 and 6 | - | as recorded (G1, G2, G3, G5 PASSED; G6 APPROVED/PASSED) |
| Day 5 / **G4** | `docs/validation/permission/` **does not exist**; no `reference/` directory; no FAO correspondence in the repository. The user reports FAO agreed, but the written text is not available, so its scope cannot be read. Nothing was downloaded or executed. | not verifiable | **BLOCKED BY PERMISSION** (unchanged; independent of the OSPy licence issue) |
| Day 8 / G7 | gate 15/15, mutation 58/58 (section 6) | - | PASSED |
| Day 9 / **G8** | `docs/evidence/day09/test-all_final.txt` = PASS 16/16 exit 0; `mutation_checks.txt` = 81/81 caught; **fresh backend run on HEAD: 683 passed** | consistent | **PASSED** (kept) |
| Day 10 dependency | G4 does not block a data catalogue or calibration framework | - | Day 10 may proceed |

Found during Day 10 (not a regression of earlier work): the `.gitignore` rule `reference/` (meant for the root FAO folder) matched any directory named `reference`,
which would have hidden `data/reference/` entirely. It was anchored to the root (`/reference/`); the root folder is still ignored (verified with `git check-ignore`).
