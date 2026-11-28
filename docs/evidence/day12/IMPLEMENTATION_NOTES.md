# Day 12 implementation notes - daily crop and paddy-water twin

## What existed before Day 12 (reused, not rebuilt)
* `SimulationProvider` / `useSimulation`: ONE selected day (`timeline.index`) and the derived `SceneState` for every view; `dispatch({type:'select'})` moves it.
* Timeline (slider, date field, previous/next day, play/pause, speed), date display with day count, crop age and derived stage, selected-day table, plot
  inspector, provenance panel, the 3D farm and its HUD, the synthetic and scientific sources through `POST /api/simulations`.
* `viz/stage.ts`: the visual stage derived from the engine's phenology milestones (documented as a display convention).
* `lab/chartMath.ts`: scales, nice ticks, paths and date ticks used by the Scenario Lab charts.

Gap found: the farm page had no season charts, no crop-development panel, no water-balance accounting, no water-stress indicator and no cumulative water view,
although the contract already carries all the daily arrays needed.

## Decisions
1. **No new backend output, no new API.** Every value displayed is a contract field of `SimulationResult` or a named sum or ratio of contract fields; the source
   field is shown as a tooltip (`title`). The existing `POST /api/simulations` envelope is the only data source.
2. **Water accounting = the backend equation** (`crop_engine/water_balance.py`): storage change = rain + irrigation entering the field + capillary rise + groundwater
   inflow - runoff - deep percolation - tile drainage - soil evaporation - transpiration, with storage = soil water + ponded water. The panel shows the engine's own
   residual and states "DOES NOT CLOSE" if it exceeds 1e-6 mm (tested with a tampered result); nothing is recomputed to hide a discrepancy.
3. **Water stress** is shown as the share of potential transpiration achieved, `transpiration_mm / transpiration_potential_mm` (null when there is no potential
   transpiration). No severity categories were invented. Canopy and biomass are also compared with the engine's own no-stress series.
4. **Irrigation requirement:** the engine does not output one. Rainfed runs say so and point to the Decision Lab; irrigated runs show the engine-applied amounts.
5. **Growth stage:** shown as "Growth stage (derived)" with the explanation that it is a display convention; chart backgrounds shade the derived stages and the
   legend says so.
6. **Dry grain so far** (`daily.crop.dry_yield_t_ha`) is labelled with the season result and "uncalibrated"; the help text says it is not a Cambodian yield forecast.
7. **Opt-in on the farm page only:** `FarmPanel` gained `dailyTwin` (default false). The Scenario and Decision Labs reuse `FarmPanel` and are unchanged today; on the
   farm page the layout scrolls internally so the 3D scene keeps a near-full-screen row (browser tests that click plots still pass).
8. **One generic chart** (`twin/DailyChart.tsx`) for several variables of one run (the lab's `LineChart` is keyed to scenarios). Lines and daily bars, selected-day
   marker, hover tooltip, legend, empty state; a click selects the day for the whole page. Missing values are gaps, never zero. No chart library added.

## Files
* New: `frontend/src/twin/dailyTwin.ts` (pure functions), `DailyChart.tsx`, `CropDevelopmentPanel.tsx`, `PaddyWaterPanel.tsx`, `dailyTwin.test.ts`,
  `twinPanels.test.tsx`, `frontend/e2e/twin.spec.ts`.
* Changed: `frontend/src/ui/FarmView.tsx` (opt-in panels, scroll layout class), `frontend/src/styles.css` (twin styles), `frontend/src/App.tsx` (header subtitles
  no longer name build days).
* Backend: none.

## Defects found while building (fixed before commit)
* The rainfed check compared against `'rainfed'`; the contract's value is `'none'` (found by reading the contract before typecheck).
* Stage-band rectangles left white gaps between stages; the last date label was clipped (both seen in the screenshots).
* The flux total wrapped onto two lines.
