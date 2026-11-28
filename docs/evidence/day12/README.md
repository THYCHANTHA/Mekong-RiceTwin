# Day 12 evidence - daily crop and paddy-water twin

Built: two panels under the 3D farm (`/`) that explain, for the selected day and over the season, how the simulated rice crop develops and what happens to the
paddy water. They share the selected day with the 3D scene and the timeline, and clicking any chart selects that day for the whole page. All values come from
the active simulation result returned by `POST /api/simulations` (synthetic demonstration or local AquaCrop-OSPy run).

| File | Content |
|---|---|
| `FEATURES.md` | completed features with their data sources; remaining limitations |
| `IMPLEMENTATION_NOTES.md` | what existed, the gap, design decisions, files, defects found |
| `TEST_RESULTS.md` | every test/build command run today and its result; the open intermittent Vitest setup failure |
| `screenshots/farm_overview_day52_chromium-gpu.png` | farm page, real engine run (NORMAL 2021), day 53 of 104 (2021-08-06) |
| `screenshots/crop_development_day52_chromium-gpu.png` | crop-development panel, same day |
| `screenshots/paddy_water_day52_chromium-gpu.png` | paddy-water panel, same day |

The screenshots are of the actual application driven by Playwright on the Intel Iris Xe GPU (`e2e/twin.spec.ts` with `RICETWIN_SCREENSHOT_DIR`); they show
model output, labelled PROVISIONAL, not field data. File names say `day52` (the 0-based day index); the page shows "Day 53 of 104".

Status: model PROVISIONAL - NOT LOCALLY CALIBRATED; G9 NOT PASSED (open release blocker, Day 10 evidence).
