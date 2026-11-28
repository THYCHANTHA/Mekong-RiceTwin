# Day 13 evidence - Scenario intelligence and agricultural overview

Built (frontend only; backend endpoint `POST /api/comparisons`, unchanged):
1. **Interactive Scenario Lab**: planting date, crop representation (PaddyRice / PaddyRiceGDD) and weather scenarios sent to the real API; rainfed stated.
2. **Run comparison**: keep up to four runs and compare them for one weather scenario (table, differences, crop-age-aligned charts, factual explanation).
3. **Daily twin in the Lab** for the active scenario (the Day 12 panels, same provider as the Lab's 3D farm).
4. **Agricultural overview** at `/?view=overview`: crop, weather, water, production and illustrative economics of one season.
5. **Root cause and fix of the intermittent Vitest failure** (lower-case Windows drive letter): `npm test` now starts Vitest from an upper-case path.

| File | Content |
|---|---|
| `FEATURES.md` | features, data source of every figure, limitations |
| `IMPLEMENTATION_NOTES.md` | inspection results, decisions, the Vitest root cause, files |
| `TEST_RESULTS.md` | every command run today and its result |
| `screenshots/overview_dashboard_chromium-gpu.png` | overview, real engine, 2020-07-01, PaddyRiceGDD, NORMAL, day 56 |
| `screenshots/scenario_comparison_chromium-gpu.png` | two kept runs: 2021-06-15 PaddyRice vs 2020-07-01 PaddyRiceGDD (NORMAL) |
| `screenshots/lab_settings_chromium-gpu.png` | Scenario Lab settings panel |
| `screenshots/lab_daily_twin_chromium-gpu.png` | daily twin of the active scenario inside the Lab |
| `evidence_hashes.txt` | SHA-256 of every file in this folder |

Screenshots are of the running application (Playwright, Intel Iris Xe, `e2e/day13.spec.ts` with `RICETWIN_SCREENSHOT_DIR`); every value is PROVISIONAL model output.
Status: model PROVISIONAL - NOT LOCALLY CALIBRATED; G9 NOT PASSED (open release blocker).
