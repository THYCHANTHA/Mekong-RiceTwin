# docs/ index

Start here: `../README.md` (overview, installation, running, testing), `CASE_STUDY.md` (one-page project story), `FINAL_REPORT.md` (Day 21 final report), `HANDOVER.md` (one-page hand-over), `USER_GUIDE.md` (3D farm, Scenario Lab, Decision Lab), `LIMITATIONS.md` (all scientific limitations on one page).

Root documents (Day 1, appended each day): `../PROJECT_PLAN.md`, `../REQUIREMENTS.md`, `../ARCHITECTURE.md`, `../MODEL_ASSUMPTIONS.md`, `../DEVELOPMENT_LOG.md`.

| File | Topic |
|---|---|
| `SCIENTIFIC_METHOD.md` | weather processing, FAO-56 ETo equations and decisions, QA rules, site verification |
| `DATA_DICTIONARY.md` | NASA POWER parameters, request, frozen dataset files and hashes, attribution text |
| `VALIDATION_REPORT.md` | FAO-56 worked-example comparison, mutation checks, data results, test totals |
| `decisions/ADR-001-crop-variant.md`, `decisions/ADR-002-calibration-status.md` | Day 4 decisions: default crop; calibration status PROVISIONAL |
| `licenses/third-party-notes.md` | licence notes (AquaCrop-OSPy discrepancy still unresolved) |
| `evidence/dayNN/` | raw evidence (append-only) |
| `api/simulation_api.md` | Day 7 simulation API: endpoints, data-source modes, provenance, errors, local execution, licensing |
| `scenarios/` | Day 8 scenario laboratory: `SCENARIO_DESIGN.md`, `SCENARIO_METHODOLOGY.md`, `METRIC_DEFINITIONS.md`, `ECONOMIC_ASSUMPTIONS.md` |
| `status/previous_milestone_audit.md` | Days 1-7 closure audit with the external limitations register; Day 9 and Day 10 pre-flight re-audits (sections 6, 7) |
| `decision/irrigation_capabilities.md` | Day 9: what the installed AquaCrop-OSPy 3.1.0 supports for irrigation (methods, units, defaults, limitations) |
| `irrigation/` | Day 9 decision lab: `IRRIGATION_STRATEGIES.md`, `OPTIMIZATION_METHOD.md`, `PARETO_ANALYSIS.md`, `DECISION_CHALLENGES.md` |
| `robustness/` | Day 11 (SCI-9, SCI-10): `ROBUSTNESS_METHOD.md` (method, findings, limits), `ROBUSTNESS_RESULTS.md` (generated tables); evidence `evidence/day11/` |
| `deployment/DEPLOYMENT_READINESS.md` | Day 17: what a future deployment needs (configuration, build, start-up, data, security review, licences); nothing is deployed |
| `evidence/day17/STARTUP.md` | Day 17: the one-command demo start and stop |
| `release/RELEASE_CHECKLIST.md`, `release/VERSIONING.md` | Day 19: what blocks 1.0.0 (automated part: `scripts/release_check.py`); project and interface versions |
| `HANDOVER.md` | Day 20: hand-over page (run, test, change, status, open items) |
| `PRESENTER_SCRIPT.md` | presenter scripts, living copy with the Day 19 timings |
| `SETUP_WINDOWS.md` | Day 18: setting up a new Windows computer (with `scripts/check-setup.ps1`) |
| `ci/CI.md` | Day 18: the GitHub Actions workflow, what it runs and what it skips, and why |
| `evidence/day18/PRESENTER_SCRIPT.md` | Day 18: 5- and 10-minute presenter scripts (presenter mode in the app) |
| `evidence/day18/SECURITY_REVIEW.md` | Day 18: engine access policy, the fix for the Day 17 proxy weakness, remaining blockers |
| `calibration/` | Day 10: `DATA_SOURCE_REGISTER.md`, `DATA_COMPARABILITY.md`, `OBSERVATION_SCHEMA.md`, `CALIBRATION_PROTOCOL.md`, `VALIDATION_SPLIT.md`, `DATA_GAP_REGISTER.md` |
