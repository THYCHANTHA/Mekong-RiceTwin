# Changelog

All notable changes to Mekong RiceTwin. The project version is in `VERSION` (checked by `python scripts/version.py --check`); the result contract and the
API have their own interface versions (`docs/release/VERSIONING.md`). Dates are development days of the 21-day plan. Nothing has been released or tagged.

## [Unreleased] - Day 21 afternoon

### Added
- Public deployment of the live model (owner's decision): `RICETWIN_DEPLOYMENT_MODE=public` (open engine runs on allowed host names, cross-site requests
  refused, no token), cost limits (concurrency, per-visitor rate, daily budget, request size; `backend/src/ricetwin/api/limits.py`), the built web app served
  by the API (`RICETWIN_STATIC_DIR`), `Dockerfile`, `render.yaml`, `docs/deployment/DEPLOY_PUBLIC.md`.

## [0.10.0] - 2026-11-29 - end of the 21-day plan (not released, no tag)

### Added (Day 20 evening, owner's request)
- 3D farm realism with CC0 assets (owner's decision): midday photo sky with image-based lighting, mud and grass textures, a crack pattern from a photograph,
  decorative paddies to the horizon, animated workers whose activity follows the season (transplanting, weeding, inspecting, harvesting with sheaves and a
  carrier), a code-drawn hand tractor at the seedling stage. Sources and licences: `frontend/public/assets/cc0/SOURCES.md`. Code-drawn fallbacks.
- Canopy layer whose opacity is the simulated canopy cover (new display mapping, tested).
- `docs/FINAL_REPORT.md`, `docs/CASE_STUDY.md`.

### Changed
- At the end of the season the decorative workers harvest bent over (were upright); the browser test states the new behaviour.
- Bunds are one merged mesh per group; GPU draw calls 75-90 over the season (were 103).

### Fixed
- The WebGL 2 availability probe released its context only at garbage collection, one per mount of a 3D view (Day 21).

## [Day 20] - 2026-11-28

### Changed
- Licence: the project's own code and documentation are MIT-licensed (`LICENSE`; owner's decision). Third-party licences are unchanged
  (AquaCrop-OSPy question still open).
- Browser tests on the software renderer give every test its own browser (`frontend/e2e/fixtures.ts`), the owner's remedy for the Day 10 GPU-process stall;
  G9 passed. No assertion, timeout or retry changed.

### Added
- `docs/HANDOVER.md`: one-page hand-over.

## [0.9.0] - 2026-11-28 - release-candidate preparation (not released)

First numbered version. Until Day 18 every file said 0.0.1 (packages) or 0.7.0 (API). 0.9.0 marks a feature-complete local application that is **not**
releasable yet; 1.0.0 is reserved for when the release blockers in `docs/release/RELEASE_CHECKLIST.md` are resolved.

### What the application does
- Daily rice-paddy simulation with AquaCrop-OSPy 3.1.0 (PROVISIONAL, not calibrated for Cambodia) on frozen NASA POWER weather 2019-2023 for a verified point
  in Prey Veng province; FAO-56 reference evapotranspiration; synthetic demonstration season clearly labelled.
- Interactive 3D farm driven by the simulated day; daily crop and paddy-water twin; agricultural overview.
- Scenario Lab (NORMAL / DROUGHT / EXCESS WATER, planting date, crop representation, run comparison) and Decision Lab (irrigation strategies, water budget,
  yield target, Pareto frontier, decision summary); exports.
- Guided tour (21 steps), presenter mode (5- and 10-minute scripts), keyboard and screen-reader support, WCAG 2.2 contrast in both themes, automated axe audit.
- One-command start and stop on Windows; setup checker; GitHub Actions workflow (not yet run on GitHub).
- Engine runs only for local, unforwarded requests through the web app (per-run token); `server` mode switches them off.

### Added on Day 19
- `VERSION`, `scripts/version.py` (one project version, checked in CI), this changelog, `/api/health` reports the version.
- `THIRD_PARTY_NOTICES.md` generated from the installed packages and the npm lock (`scripts/generate_notices.py --check` in CI).
- `scripts/release_check.py`: automated part of the release checklist (versions, notices, evidence manifests, secrets, restricted files, documents).
- Browser check of SVG chart-text contrast (the part the axe audit could not decide).
- Speaking-time check of the presenter scripts.

## Development history before 0.9.0 (Days 1-18, all unversioned)

| Day | Milestone | Gate |
|---|---|---|
| 1 | research, requirements, architecture, plan | - |
| 2 | toolchain | G1 passed |
| 3 | weather pipeline, FAO-56 ETo | G2 passed |
| 4 | crop-engine adapter (AquaCrop-OSPy) | G3 (see DEVELOPMENT_LOG Day 4) |
| 5 | FAO AquaCrop 7.3 cross-check | G4 **blocked**: no written FAO permission |
| 6 | 3D farm foundation (synthetic season) | G5 (Day 6 brief) |
| 7 | simulation API connected to the 3D farm | G6 passed |
| 8 | scenario comparison laboratory | G7 passed |
| 9 | irrigation decision lab | G8 passed |
| 10 | Cambodian calibration and validation foundation | G9 **not passed** (intermittent software-renderer stall; owner decision on the remedy) |
| 11 | multi-year and planting-date robustness sweep | - |
| 12 | daily crop and paddy-water twin | - |
| 13 | interactive Scenario Lab, run comparison, overview dashboard | - |
| 14 | 3D realism pass | - |
| 15 | decision summary, tablet layouts | - |
| 16 | accessibility, code-splitting | - |
| 17 | one-command demo, guided tour, fresh-clone check, deployment review | - |
| 18 | CI workflow, presenter mode, axe audit, engine access policy, setup checker | - |

Details and evidence for each day: `DEVELOPMENT_LOG.md` and `docs/evidence/dayNN/`.
