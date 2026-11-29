# PROJECT_PLAN — Mekong RiceTwin (21 days)

Principles: science before graphics · one daily state · evidence for every claim · no milestone is skipped past a failing gate.
Legend: ✅ done and verified · 🟡 planned · ⛔ gate (must pass before continuing).

## 0. Status board
| Day | Milestone | Status |
|---|---|---|
| 1 | Research, decisions, requirements, architecture, plan | ✅ documents written; see DEVELOPMENT_LOG Day 1 for what was and was not verified |
| 2 | Toolchain gate G1 | ✅ passed (commit 55495d9) |
| 3 | Weather pipeline + FAO-56 ETo, gate G2 | ✅ passed. The Day 1 sample point was outside Cambodia (documented); the verified Prey Veng / Svay Antor / Angkor Tret point (11.55 N, 105.47 E) was approved by the user on Day 4 and verified there |
| 4 | Crop engine adapter, gate G3 | 🟡 implemented and tested; see DEVELOPMENT_LOG Day 4 for the G3 verdict and evidence |
| 5 | FAO 7.3 oracle, gate G4 | ⛔ BLOCKED BY PERMISSION (no written FAO authorization; binary not downloaded; see `docs/validation/oracle_report.md`) |
| 6 | **User re-sequenced:** interactive 3D farm foundation, gate named **G5** in the Day 6 brief (synthetic fixture, no engine run) | 🟡 see DEVELOPMENT_LOG Day 6 for the verdict. Note: the original plan's "G5 API" (Day 7 below) is **still open** and is not satisfied by this gate; read it as "G5-API" |
| 7 | Simulation API connected to the 3D farm (**G6** in the Day 7 brief) | ✅ passed and approved by the user (final gate 14/14, mutation 38/39 + fix verified; see DEVELOPMENT_LOG Day 7). The original plan's "G5 API" intent is satisfied for `POST /api/simulations`; `/api/compare` remains open |
| 8 | Scenario comparison laboratory (**G7**) | ✅ passed on its own criteria (final gate 15/15; see DEVELOPMENT_LOG Day 8 and `docs/scenarios/`). Model status stays PROVISIONAL; G4 still blocked by the missing written FAO authorization (`docs/status/previous_milestone_audit.md`) |
| 9 | Smart Farm Decision Lab (**G8**) | ✅ passed (gate 16/16, mutation 81/81; commit `08bf740`; see DEVELOPMENT_LOG Day 9). Model PROVISIONAL |
| 10 | Cambodian crop calibration and validation **foundation** (**G9**) | ✅ **PASSED on Day 20**: all G9-specific checks and mutation 105/105 pass; the intermittent software-renderer (SwiftShader) stall of Day 10 (`docs/evidence/day10/swiftshader_stall_diagnosis.md`) was fixed with the owner's chosen remedy (every software-renderer test gets its own browser) and the full gate then passed at the first attempt: 19/19 steps, 124/124 browser tests (`docs/evidence/day20/`). **Not a calibration** in any case: status stays PROVISIONAL - NOT LOCALLY CALIBRATED (no field observations exist) |
| 11 | Multi-year and planting-date robustness (SCI-9, SCI-10; no gate of its own) | ✅ backend sweep, tests (16) and report done (`docs/robustness/`, DEVELOPMENT_LOG Day 11). Not a validation; full browser gate not re-run (Day 10 software-renderer issue open) |
| 12 | Daily crop and paddy-water twin on the farm page (product sprint) | ✅ panels, charts, stage strip, water balance, stress indicator; 17 unit/component tests + e2e `twin.spec.ts`; evidence `docs/evidence/day12/`. Software-renderer browser project not run |
| 13 | Scenario intelligence and agricultural overview (product sprint) | ✅ Scenario Lab settings (planting date, crop, scenarios), run comparison, daily twin in the lab, `/?view=overview`; Vitest drive-letter root cause fixed; evidence `docs/evidence/day13/`. Software-renderer browser project not run |
| 14 | 3D farm realism pass (product sprint) | ✅ richer rice hills, soil colour and cracks from the simulated soil water, water-stress leaf tint, ripples, hardware-only shadows; Playwright GPU 36/36, SwiftShader realism+farm 11/11; evidence `docs/evidence/day14/` |
| 15 | Decision Lab summary and explanations; tablet layouts (product sprint) | ✅ decision summary with trade-offs and calendar, daily twin in the Decision Lab, tablet layouts with e2e `tablet.spec` (1024x768, 768x1024); Playwright GPU 38/38; evidence `docs/evidence/day15/` |
| 16 | Accessibility and code-splitting (product sprint) | ✅ contrast test + fixes, skip link, h1, focus outlines, keyboard charts, 3D text description, reduced motion; lazy views and lazy three.js (overview 365 kB, was 1,556 kB); Playwright GPU 40/40; evidence `docs/evidence/day16/`. axe audit awaits dependency approval |
| 17 | Reproducible demo, guided tour, fresh-clone verification (product sprint) | ✅ one-command start/stop (`scripts\start-demo.ps1`, `stop-demo.ps1`); 21-step guided tour on the real pages (keyboard, real controls, provenance tags); fresh clone installed from the lock files, simulation identical to the recorded result, backend 741 passed; deployment review (`docs/deployment/`), nothing deployed; evidence `docs/evidence/day17/` |
| 18 | CI, presenter mode, accessibility automation, security, second-machine readiness (product sprint) | ✅ GitHub Actions workflow (local replay of both blocking jobs from the workflow file in the temporary clone at `dddcdfd` (no local changes; Day 17 venv reused, node_modules reinstalled by npm ci): PASSED (18/18 steps); not yet run on GitHub); presenter mode with 5/10-minute scripts; axe audit 0 violations (4 views + tour, both themes); engine access policy fixes the Day 17 proxy weakness (8/8 access mutations caught); setup checker + guide (no second computer available); backend 766, Vitest 471; evidence `docs/evidence/day18/` |
| 19 | Release-candidate preparation (product sprint) | ✅ version 0.9.0 everywhere (`VERSION`, `scripts/version.py`), CHANGELOG, generated THIRD_PARTY_NOTICES, release checklist + `scripts/release_check.py` (all machine checks pass; 8 owner blockers listed), chart-text contrast measured (0 failures), presenter timings checked (5-minute script rebalanced), stale metadata fixed; backend 782, Vitest 474; evidence `docs/evidence/day19/` |
| 20 | Owner decisions and hand-over (final sprint) | ✅ MIT licence; G9 remedy applied and **G9 passed** (full gate 19/19 at the first attempt, browser 124/124 on both renderers); branch pushed (GitHub did not start CI: account billing); `docs/HANDOVER.md`; evidence `docs/evidence/day20/` |
| 20 (evening) | 3D farm realism upgrade with CC0 assets (owner's request and decisions) | ✅ CC0 sky, textures, animated workers by season, hand tractor, canopy layer from the simulated canopy cover; commit `445c123`; evidence `docs/evidence/day20_realism/` |
| 21 | Final day: full gate on the final code, final report, portfolio-ready documentation | ✅ full gate **19/19** (attempt 2; attempt 1 failed one GPU browser test once, not reproduced; a WebGL context leak found and fixed); version 0.10.0; `docs/FINAL_REPORT.md`, `docs/CASE_STUDY.md`; screenshots from the real AquaCrop-OSPy run; evidence `docs/evidence/day21/`. Not done: second computer, G4, `main`/tag (owner decisions) |

## 1. Gates (critical milestones)
| Gate | After | Pass condition | If it fails |
|---|---|---|---|
| ⛔ G1 Toolchain | Day 2 | Backend pytest and frontend vitest run; R3F canvas renders in Playwright-controlled Chromium with WebGL; pinned versions install on this machine | Pin/replace blocked packages (R-ENV-1); WebGL fallback = Edge channel / SwiftShader; do not start science work on a broken toolchain |
| ⛔ G2 Weather+ETo | Day 3 | POWER client + cache + QC tested; ETo within 0.05 mm/d of FAO-56 examples | Fix equations; do not use ETo downstream until passing |
| ⛔ G3 Engine adapter | Day 4 | Baseline run deterministic; water balance closes; ponding availability known; contract fields finalised against what engine really outputs | Re-scope contract (remove fields), consider `PaddyRiceGDD`; if engine unusable → ADR to switch engine before any UI work |
| ⛔ G4 Oracle | Day 5 | OSPy vs FAO 7.3 on identical inputs reported against pre-registered tolerances | Differences are **documented and shown in the UI limitations**; if gross (>2× tolerance) investigate input mismatch first, then reconsider engine. Never edit tolerances after seeing results |
| ⛔ G5 API | Day 7 | All three scenarios via HTTP, contract tests green, scientific tests green | Block the frontend work |
| ⛔ G6 Connected state | Day 14 | E2E CON-3/CON-4 pass: scrub and control changes alter scene-state, charts, KPIs consistently | Fix before polishing anything |
| ⛔ G7 Release | Day 20 | Full test run green on fresh clone | Day 21 used for repair, not features |

## 2. Daily schedule

### Week 1 — Scientific backbone
**Day 1 — Plan.** Inspect environment; research FAO AquaCrop 7.3 repo, OSPy, NASA POWER; smoke test; write the five documents. *(this document set)*

**Day 2 — Scaffolding + toolchain (G1).**
`git init`; `.gitignore` (incl. `reference/`); `backend/` with venv, `pyproject.toml`, pinned `aquacrop==3.1.0`, `pandas==2.3.3`; FastAPI hello + pytest; `frontend/` Vite+React+TS with exact-pinned three/r3f/drei; vitest; Playwright install + one WebGL smoke test (spinning cube reading a counter from the page); `scripts/test-all.ps1`; commit the Day-1 docs. Output: green "hello" tests on both sides, logged.

**Day 3 — Weather (G2).**
`power_client` (httpx, retries, timeout), cache with hash, QC (fill -999, gaps, ranges, unit checks), FAO-56 ETo (own code) with worked-example tests; fetch & freeze 2019–2023 for the farm point; source Cambodia reference facts (typical yields, NASA POWER resolution & acknowledgement text). Verify the location label with a map/DEM source.

**Day 4 — Engine adapter (G3).**
`CropEngine` protocol + `OspyAdapter`; map `ScenarioConfig`→OSPy objects; extract daily crop/water arrays (`get_crop_growth`, `get_water_flux`, `get_water_storage`); verify ponding/bund output; own water-balance residual; determinism hash; compare `PaddyRice` vs `PaddyRiceGDD`; sensitivity to planting date; decide calibration policy (open question 2). Finalise `contracts/` against reality.

**Day 5 — Oracle validation (G4).**
Write `reference/scripts/run_fao_oracle.py` to build the FAO inputs (.CLI/.ETo/.PLU/.Tnx, `PADDY.SOL`, `PaddyRice.CRO`, `.MAN` with bunds, `.PRO`) from our weather; run FAO 7.3 standalone locally; parse outputs; compare daily CC/biomass/ET/yield; write `docs/validation/oracle_report.md`. Email draft to FAO about publication rights.

**Day 6 — Scenarios, economics, derived indicators.**
Baseline / drought / excessive-water definitions with documented rationale; monotonicity tests; economics module + tests; ADR on non-AquaCrop flood indicator (S-1).

**Day 7 — API (G5).**
FastAPI routes, Pydantic contracts, schema generation, error model, caching of results by `run_id`, integration + API tests, `/api/compare`. Freeze contract v1.0.0.

### Week 2 — Connected 3D and dashboard
**Day 8 —** Frontend skeleton: types from schema, API client, store, `DaySnapshot` selectors + tests, layout, timeline slider (no 3D yet), provenance panel stub.
**Day 9 —** 3D static farm: terrain, plots, bunds, canal, sky, orbit/preset cameras; scene-state hook.
**Day 10 —** Rice instancing + growth mapping (`scene/mapping/` unit-tested): height, colour, panicle by stage.
**Day 11 —** Water surface + soil dryness + weather effects mapped to state.
**Day 12 —** Charts (CC, biomass, water fluxes, stress, weather) with day cursor; KPI cards.
**Day 13 —** Control panel (all SIM-2 controls) wired to API; scenario presets; compare view (SIM-6).
**Day 14 — Integration (G6).** E2E CON-3/CON-4, loading/error states, fix inconsistencies. Freeze features.

### Week 3 — Rigor, polish, release
**Day 15 —** Economics UI, break-even, data-origin badges everywhere, "not modelled" list.
**Day 16 —** Scientific expansion: planting-date × rainfall sweep, multi-year POWER robustness (SCI-9/10), mutation checks (TEST-4).
**Day 17 —** Playwright suite complete (desktop + one tablet viewport), axe accessibility pass.
**Day 18 —** Performance profiling (draw calls, fps, memory), LOD, WebGL-absent fallback.
**Day 19 —** Docs: README, user guide, limitations, citations/attributions, license notices; export feature.
**Day 20 — Release candidate (G7).** Fresh-clone install on a clean directory, run all tests, record; bug-bash.
**Day 21 —** Buffer for fixes; final validation report; demo script; final DEVELOPMENT_LOG; tag `v1.0.0`.

## 3. Cut list (if schedule slips, cut in this order, never cut tests or labelling)
1. Cosmetic effects (birds, shaders, sound) 2. `/api/compare` for >2 scenarios 3. Export 4. Multi-year robustness UI (keep script) 5. Tablet viewport.
Never cut: oracle comparison, water-balance test, provenance labelling, connected-state E2E.

## 4. Risk register (top items; full list MODEL_ASSUMPTIONS §4–5)
| Risk | L | I | Mitigation | Owner day |
|---|---|---|---|---|
| FAO licence blocks publication of FAO-derived material | H | M | Not vendored; oracle local; ask FAO | 5 |
| Excess-water scenario shows no yield penalty (S-1) | H (certain by design) | H (credibility) | Honest warning; separate labelled indicator | 6 |
| OSPy cannot expose ponding / fluxes needed | M | H | Day-4 gate; reduce contract | 4 |
| Application Control blocks a native binary (pandas 3.x already) | M | H | Pin; verify each new binary Day 2 | 2 |
| Default PaddyRice gives non-Cambodian yields (7.5 t/ha smoke test) | H | M | Label; optional documented calibration | 4 |
| WebGL in headless test browser | M | M | Edge/Chromium flags; scene-state hook tests don't need pixels | 2 |
| Scope creep into visuals | M | H | Gates + cut list | all |

## 5. Working rules
- One DEVELOPMENT_LOG entry per day: what was done, exact commands, exit codes, test counts, deviations, open items.
- Raw outputs → `docs/evidence/dayNN/`. Never edit past entries; append corrections.
- Decisions that change scope or tolerances → `docs/decisions/ADR-NNN.md`.
- Existing portfolio projects are not touched; this project lives only in this folder.
- Reporting rule: "done" requires a command that was run and its output; otherwise "not verified".
