# Scenario laboratory performance (Day 8)

Measured by the Playwright test `PERFORMANCE record` in `frontend/e2e/lab.spec.ts` during the gate run (no other suite, mutation run or profile was active), raw data `docs/evidence/day08/perf_lab_*.json`. One machine (**ANGLE (Intel, Intel(R) Iris(R) Xe Graphics (0x00009A49) Direct3D11 vs_5_0 ps_5_0, D3D11)**), headless Chromium, viewport 1280x720. Indicative, not a benchmark.

| Measurement | Hardware (Iris Xe) | Software (SwiftShader) |
|---|---|---|
| API, 3 scenarios, **cold** (3 engine executions) | see note | **468 ms** |
| API, identical request again (cache) | 42 ms | 38 ms |
| Click "Run" to the complete dashboard (3D scene + 8 charts + tables; the request is a cache hit) | 284 ms | 816 ms |
| **Scenario switch** (click until the DOM shows the new scenario and 2 more 3D frames were drawn), median / max of 12 | **26.6 / 32.3 ms** | 344 / 426.8 ms |
| Frame rate with the whole lab page mounted | 60.07 fps | 5.52 fps |
| Frame rate of the single-farm view, for comparison (overview / top) | 59.91 / 59.95 fps | 6.17 / 7.43 fps |
| Scene complexity (single-farm view) | 89 draw calls, 114,443 triangles | 86 draw calls, 114,411 triangles |
| Scene complexity (lab page, one canvas) | 89 draw calls, 114,443 triangles | 89 draw calls, 114,443 triangles |

**Note on the "cold" API figure.** Playwright runs both renderer projects against the same server, so the hardware project's request (reported as 46 ms) had already been executed by the software project and was a cache hit. Only the software column's 468 ms is a true cold run: three AquaCrop-OSPy seasons, sequentially, plus the verification and report assembly.

## Reading the numbers
* **Scenario switching costs about two rendered frames and nothing more.** On hardware the display runs at 60 fps, so two frames take about 33 ms, and the measured median is 26.6 ms; on software rendering two frames at 5.52 fps take about 362 ms, measured 344 ms. The React update, the chart redraw and the retargeting of the 3D state add no measurable time beyond the frame cadence.
* **One scene.** The lab page has exactly 1 canvas (asserted by the test) with 89 draw calls and 114,443 triangles, against 89 / 114,443 in the single-farm view. Switching swaps the active result in the existing provider; no scene, mesh or crop geometry is duplicated or rebuilt.
* **Charts.** The dashboard (8 SVG charts, 2 tables, KPIs, economics form) appears 284 ms after the click on hardware, including the (cached) request of about 42 ms for a 335 KB report and its validation; that leaves a few hundred milliseconds for the first render.
* The hardware frame rate equals the display refresh rate of this session (60 Hz). The earlier uncapped profile (`docs/visualization/performance_profile.md`) measured a median of 550 fps for the same scene, so there is a large headroom on this GPU.

## Decision
**No optimisation was made.** Nothing measured is a problem (switching is limited by the frame rate, the API takes under a second even cold), and the brief forbids optimising without evidence and against software rendering alone. Not tested: other GPUs, phones, other browsers or resolutions; a report for several planting dates at once; very long seasons. Software rendering remains slow (about 5.52 fps) because the 3D scene itself is heavy for a CPU, not because of the lab.
