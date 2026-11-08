# 3D scene architecture (Day 6, gate G5: interactive farm foundation)

**Data status: the scene displays a SYNTHETIC demonstration season** (see `synthetic_demo_data.md`). It is not measured, not AquaCrop-OSPy output, and not calibrated.
The visible notice `SYNTHETIC DEMONSTRATION DATA — NOT MEASURED FARM OBSERVATIONS.` is rendered whenever the loaded result carries the `SYNTHETIC_FIXTURE` warning.

## 1. Data flow (one direction, one selected day)

```
backend SimulationResult (Pydantic, immutable)            backend/src/ricetwin/crop_engine/models.py
   │  JSON Schema export (scripts/export_contract_schema.py)  → frontend/src/contracts/simulation_result.schema.json
   ▼
frontend contracts/    simulationResult.ts (types) · schemaCheck.ts + validate.ts (runtime validation; rejects, never repairs)
   ▼
fixtures/loadDemoSeason.ts          the ONLY entry point of the demo data (components contain no data)
   ▼
sim/SimulationContext.tsx           holds: immutable result · timeline index · selected plot
   │      sim/timeline.ts           pure reducer; the index is the ONLY thing it changes
   ▼
viz/sceneState.ts   buildSceneState(result, dayIndex) → SceneState { scientific, visual, plots }   (pure adapter)
   ▼                                          ▼
scene/farm/*  (R3F: draws `visual`)      ui/*  (DOM: shows `scientific`, formatted by viz/format.ts)
```

* **No second simulation engine.** The front end contains no agricultural equation. `buildSceneState` copies contract values and applies monotone rescalings documented in `visualization_mapping.md`.
* The 3D `Canvas` is a separate React root; the selected-day `SceneState` is passed to it **as a prop** (context does not cross the R3F boundary), so scene and panels necessarily read the same day.
* Contract drift is blocked three ways: a backend test (schema file == `SimulationResult.model_json_schema()`), `contractParity.test.ts` (every TS interface and field name equals the schema; no extra interface), and `validateSimulationResult` at load time.

## 2. Scene hierarchy (`frontend/src/scene/farm/`)

```
FarmScene.tsx            Canvas + WebGL2 check + SceneErrorBoundary + loading overlay
├─ SceneLighting.tsx     hemisphere + one directional light (no shadow maps)
├─ FarmTerrain.tsx       ground plane, 64×64 procedural noise texture (generated in code)
├─ IrrigationCanals.tsx  north supply canal, south drainage canal, west feeder (banks + decorative water)
├─ RicePlots.tsx         six plots: soil bed, RicePlants, WaterSurface; plus the Bunds lattice
│   ├─ RicePlants.tsx    ONE InstancedMesh per plot (247 hills), stage-specific geometry (riceGeometry.ts)
│   └─ WaterSurface.tsx  flat plane per plot at the adapter's water height; hidden at zero ponding
├─ FarmIndicators.tsx    VapourHaze (Es+Tr indicator) · DrainageOutlets (runoff indicator)
├─ PlotSelector.tsx      invisible click planes, selection outline, id labels (drei <Html>)
├─ FarmCamera.tsx        drei OrbitControls (limits) + glide-to-preset (overview / top / selected plot)
└─ FarmProbe             writes real renderer/scene facts to window.__RICETWIN_FARM__ for Playwright
```
UI (DOM): `FarmView` (layout + HUD) · `SimulationTimeline` · `SimulationControls` · `SimulationDateDisplay` · `SelectedDaySummary` · `PlotInspector` · `SyntheticNotice`.

## 3. Coordinate conventions and visual scale
* Right-handed, **Y up**, **1 scene unit = 1 metre**. X east, Z south. Origin = field centre.
* Field: 3 × 2 plots, each 12 m (X) × 8 m (Z), bunds 0.6 m wide → field 38.4 m × 17.8 m. Canals 1.6 m wide with 0.5 m banks, outside the field. Hill spacing 0.6 m.
* Soil surface is y = 0. Water plane height = `ponded_water_mm / 1000 × 3` (see the exaggeration below). Bund height = `bund_height_mm / 1000 × 3` (150 mm → 0.45 m).
* **Display transformation (documented, not hidden):** vertical exaggeration **×3** on ponded depth **and** bund height (same factor, so depth/bund ratio is true). Horizontal sizes are not exaggerated; a HUD note states it permanently.
  The first draft used ×4; at that factor a 60 mm pond completely hid the seedlings (seen in a screenshot), so it was lowered to ×3, water opacity to 0.55 and the minimum visual plant scale raised to 0.7.
* A plot's id is its row-major index: P1..P3 north row, P4..P6 south row.

## 4. Plot model
The backend simulates **one field-average result**. P1–P6 are **visualization subdivisions** of it. They show identical values, and the inspector says so. Nothing is invented per plot.

## 5. Assets and licences
**No third-party asset is used.** All geometry is generated in code (`riceGeometry.ts`, box/plane primitives); the only textures (ground noise 64×64, haze disc 16×16) are generated in code with a deterministic hash. No fonts are fetched (plot labels are DOM via `<Html>`). Libraries (three, R3F, drei) are the pinned dependencies of Day 2.

## 6. Performance design
* Plants: one `InstancedMesh` per plot (1 482 hills in 6 draw calls). Shared stage geometries (at most 80 triangles per hill) built once. Raycasting disabled on plants/water; clicks hit one flat plane per plot.
* No shadow maps, no post-processing, antialias off, device pixel ratio capped at 1.5.
* Measured results: `docs/evidence/day06/perf_chromium-gpu.json` and `perf_chromium-swiftshader.json` (written by the Playwright performance test) and DEVELOPMENT_LOG Day 6.

## 7. Failure handling
* Missing/invalid result → `DataError` lists the problems; no scene is built from partial data.
* No WebGL2 → explicit message; timeline and summaries still work (tested in jsdom and in Chromium with WebGL disabled).
* A render error → `SceneErrorBoundary` shows the message and keeps the rest of the page alive.
* Loading overlay until the Canvas is created.

## 8. Routing
`/` = farm. `/?view=toolchain` = the Day 2 spinning-cube shell. The two G1 Playwright tests moved to that URL with every assertion unchanged (documented in DEVELOPMENT_LOG Day 6).
