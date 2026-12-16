# 3D scene architecture (Day 6, gate G5: interactive farm foundation)

**Data status: the scene displays a SYNTHETIC demonstration season** (see `synthetic_demo_data.md`). It is not measured, not AquaCrop-OSPy output, and not calibrated.
The visible notice `SYNTHETIC DEMONSTRATION DATA — NOT MEASURED FARM OBSERVATIONS.` is rendered whenever the loaded result carries the `SYNTHETIC_FIXTURE` warning.

## 1. Data flow (one direction, one selected day)
**Day 7 update:** the scene no longer imports the demo season. A result comes from the simulation API (`docs/api/simulation_api.md`), either the synthetic demonstration or a local scientific run, through the SAME contract.

```
backend SimulationResult (Pydantic, immutable)  ── produced by demo_season.build() (synthetic) or OspyAdapter (local scientific)
   │  wrapped in SimulationEnvelope (id, provenance) by POST /api/simulations
   │  JSON Schema export (scripts/export_contract_schema.py) -> frontend/src/contracts/*.schema.json
   ▼
frontend api/simulations.ts      schema check -> validateSimulationResult -> provenance cross-check; any failure = error, never other data
   ▼
sim/useSimulationRun + ui/SimulationWorkspace    run lifecycle (idle | loading | ready | error), source selector, status, clear
   ▼
ui/FarmView -> sim/SimulationContext             immutable result + timeline index + selected plot
   │      sim/timeline.ts                        pure reducer; the index is the ONLY thing it changes
   ▼
viz/sceneState.ts   buildSceneState(result, dayIndex) -> SceneState { scientific, visual, plots }   (pure adapter)
   ▼                                          ▼
scene/farm/*  (R3F: draws `visual`)      ui/*  (DOM: shows `scientific`; ProvenanceBadge/Panel show the envelope's provenance)
```
`fixtures/synthetic_demo_season_v1.json` and `test-data/*.json` are now used only by tests; `provenance/notice.ts` holds the fixed notice wording so nothing imports a data file into the bundle.

* **No second simulation engine.** The front end contains no agricultural equation. `buildSceneState` copies contract values and applies monotone rescalings documented in `visualization_mapping.md`.
* The 3D `Canvas` is a separate React root; the selected-day `SceneState` is passed to it **as a prop** (context does not cross the R3F boundary), so scene and panels necessarily read the same day.
* Contract drift is blocked three ways: a backend test (schema file == `SimulationResult.model_json_schema()`), `contractParity.test.ts` (every TS interface and field name equals the schema; no extra interface), and `validateSimulationResult` at load time.

## 2. Scene hierarchy (`frontend/src/scene/farm/`)

```
FarmScene.tsx            Canvas + WebGL2 check + SceneErrorBoundary + loading overlay
├─ SceneLighting.tsx     hemisphere + one directional light (no shadow maps)
├─ SkyBackdrop.tsx       CC0 sky + environment lighting; licensed Cambodian rice-field photo panorama behind the scene
├─ Scenery.tsx           DECORATIVE: animated field workers, hand-tractor / buffalo-plough operators, and stage-driven machinery
├─ FarmTerrain.tsx       CC0 grass around the simulated field, fading out toward the photo panorama
├─ IrrigationCanals.tsx  north supply canal, south drainage canal, west feeder (banks + decorative water)
├─ RicePlots.tsx         one continuous field surface; six selectable, field-average inspection zones; perimeter bund
│   ├─ RicePlants.tsx    ONE InstancedMesh per inspection zone, stage-specific geometry (riceGeometry.ts)
│   └─ WaterSurface.tsx  adjoining planes form one field-wide surface at the adapter's water height
├─ FarmIndicators.tsx    VapourHaze (Es+Tr indicator) · DrainageOutlets (runoff indicator)
├─ PlotSelector.tsx      invisible click planes, selection outline, id labels (drei <Html>)
├─ FarmCamera.tsx        drei OrbitControls (limits) + glide-to-preset (overview / top / selected plot)
└─ FarmProbe             writes real renderer/scene facts to window.__RICETWIN_FARM__ for Playwright
```
UI (DOM): `FarmView` (layout + HUD) · `SimulationTimeline` · `SimulationControls` · `SimulationDateDisplay` · `SelectedDaySummary` · `PlotInspector` · `SyntheticNotice`.

## 3. Coordinate conventions and visual scale
* Right-handed, **Y up**, **1 scene unit = 1 metre**. X east, Z south. Origin = field centre.
* The simulation visualization has six zones (3 × 2, nominally 12 m × 8 m); their soil, rice, canopy and water surfaces meet edge-to-edge. A single perimeter bund frames the continuous field. The zones are interaction/inspection subdivisions only and do not represent six independently simulated or measured plots. Canals 1.6 m wide with 0.5 m banks sit outside the field. Hill spacing 0.6 m.
* Soil surface is y = 0. Water plane height = `ponded_water_mm / 1000 × 3` (see the exaggeration below). Bund height = `bund_height_mm / 1000 × 3` (150 mm → 0.45 m).
* **Display transformation (documented, not hidden):** vertical exaggeration **×3** on ponded depth **and** bund height (same factor, so depth/bund ratio is true). Horizontal sizes are not exaggerated; a HUD note states it permanently.
  The first draft used ×4; at that factor a 60 mm pond completely hid the seedlings (seen in a screenshot), so it was lowered to ×3, water opacity to 0.55 and the minimum visual plant scale raised to 0.7.
* A plot's id is its row-major index: P1..P3 north row, P4..P6 south row.

## 4. Field model
The backend simulates **one field-average result**. P1–P6 are **invisible interaction subdivisions** over a continuous paddy surface. The UI only draws a selected/hovered zone outline and shows the shared field-average values in the inspector. Nothing is invented per plot.

## 4b. Decorative scenery (added after the first G5 review; frontend only)
Purpose: make the scene feel like a Cambodian paddy landscape (sky, photographic horizon and field work), as requested.
* **Not data.** Animated foreground workers and equipment operators are CC0 characters acting out a visual stage; they do not represent labour counts or actual
  farm operations. A HUD note says this permanently and says the landscape is not georeferenced.
* The Cambodian rice-field photograph is decorative and does not locate the simulated farm. Its author and CC BY-SA 4.0 terms are credited in
  `frontend/public/assets/cambodia/SOURCES.md` and the scene HUD.
* The near-field workers and machinery remain decorative; distant palms, trees and huts are no longer code-drawn because the photographic backdrop supplies the real horizon.
* Animated people, surface textures, livestock and machinery use assets listed in `frontend/public/assets/cc0/SOURCES.md`. The reference photographs supplied by the user were used only as visual guidance and are not included in the repository.
* Camera: the default overview camera was lowered ([21, 7.5, 25]) so the horizon and photo are visible; presets (top view, focus plot) unchanged. Far plane 900, ground 640 m, fog 110-560 m.
* Lighting: low warm sun on the left of the default view (same direction as the sun in the sky), hemisphere fill, environment intensity 0.45. First attempt (stronger orange light and environment) turned the grass mustard and flattened the water; toned down after a screenshot review.

## 4c. Golden-hour dawn pass (second scenery review; frontend only)
Target mood (from the user's brief): golden-hour dawn, ripe golden rice in the foreground swaying, flooded paddies reflecting the sunrise, silhouetted sugar palms, soft glowing horizon, light morning mist.
* **Foreground fringe** (`FRINGE_LAYOUT`, `foreground-fringe` group): a 38 x 6 m strip of the SAME crop at the SAME visual stage and water depth along the south bank (567 extra hills, one more instanced mesh). It is decorative: not selectable, not in the inspector, no separate value. It is golden only when the selected day is in the ripening stage, which is the honest consequence of the stage-driven visuals (slide the timeline to the end to see it).
* **Wind sway** (`RicePlants.tsx`, `onBeforeCompile`): per-hill phase, amplitude proportional to height squared, done in the vertex shader; no CPU cost. Cosmetic only.
* **Mist** (`Mist.tsx`): two open cylinders (radius 115 m and 175 m) with a code-generated soft alpha texture that slowly drifts. Not tied to any humidity or weather value.
* **Sun**: moved just left of the default view direction, so the camera looks toward a low sun: backlight, a bright glare path on the water, golden haze.
* Limits (honest): this is a real-time WebGL scene, not photoreal. The animated people, machinery and interactive crops are stylised. The photographic background is decorative,
  not a georeferenced view of the simulated field.

## 5. Assets and licences
**Day 20: superseded for the sky, ground, soil and people** - CC0 assets were added at the owner's decision (list, sources and processing: `frontend/public/assets/cc0/SOURCES.md`; section "Day 20" below). Until Day 19: **No third-party asset is used.** All geometry is generated in code (`riceGeometry.ts`, `sceneryGeometry.ts`, box/plane/cylinder/cone primitives); the only textures (ground noise 64×64, haze disc 16×16) are generated in code with a deterministic hash. No fonts are fetched (plot labels are DOM via `<Html>`). Libraries (three, R3F, drei) are the pinned dependencies of Day 2.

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
`/` = the simulation workspace (source selector + farm). `/?view=toolchain` = the Day 2 spinning-cube shell. `/?hide=mist,canals,...` removes scene parts for profiling only (`viz/profileFlags.ts`). The two G1 Playwright tests moved to that URL with every assertion unchanged (documented in DEVELOPMENT_LOG Day 6).

## Day 20: realism upgrade with CC0 assets (owner's request and decisions)

* **Request:** make the farm look like the owner's reference photos and video of Cambodian rice fields, with people working. **Decisions (asked):** CC0
  assets allowed; midday sky; built after the Day 20 gate. The reference photos and video are third-party material and are used only as visual reference.
* **Sky and lighting:** the Poly Haven CC0 HDR provides image-based lighting; the Cambodian photograph added on Day 21 is the scene background. Sun direction
  for lighting and shadows is still measured from the Poly Haven sky (about 49 degrees high).
* **Ground:** CC0 grass texture around the farm. The distant stage-coloured paddy patchwork was removed in the later photographic-background pass.
* **Soil:** CC0 mud detail (grey, so the Day 14 wetness colour still sets the hue) and a crack mask from a CC0 photograph (the Day 14 crack opacity still
  sets how strongly it shows).
* **Field layout:** six adjacent visual zones now share a continuous soil, rice, canopy and water surface; only the outer bund is visible. The selection outlines are transient, so the default view reads as one field rather than six model plots.
* **Canopy layer** (`CanopyFill.tsx`): opacity = simulated canopy cover (display mapping in `visualization_mapping.md`), so a closed crop hides the water.
* **People and field work** (`Workers.tsx`): CC0 Quaternius mannequins (female and male, one skeleton), clothing painted in a shader by skeleton region,
  checked shirts, hats/headscarf, sickle; CC0 animations `Farm_PlantSeed`, `Farm_Harvest`, `Idle_FoldArms_Loop`, `Walk_Carry_Loop`. The scene includes workers
  in nearby paddies, a hand tractor and a code-drawn buffalo plough team at the seedling stage, and a compact combine, sheaves and carrier during harvest.
  Activity follows `viz/scenery.ts activityFor` as a drawing convention. Reduced motion holds one pose. Fallback: the Day 6
  code-drawn farmers.
* **Budget:** GPU draw calls 75-89 over the season (Day 19: 103; limit in the tests 120). All parts that need a file fall back to code-drawn versions if it
  cannot be loaded (`cc0Assets.tsx AssetBoundary`); the test hook reports which version is on screen (`assets`).
* **Limits (honest):** a real-time browser scene, not a photograph: the people are smooth mannequins with painted clothes, the plants are low-poly, and the
  near field is rendered in 3D.

## Day 21: photographic Cambodian landscape background

* Replaced the code-painted distant paddy patchwork and footpath with a locally served Cambodian rice-farming photograph under CC BY-SA 4.0. The near field,
  water and crop remain interactive 3D; the grass around the field fades into the photo at a distance.
* The photograph is a static decorative background, not a simulated or georeferenced field. The scene HUD links its attribution, and the full source and
  licence terms are in `frontend/public/assets/cambodia/SOURCES.md`.

## Day 22: photographic Cambodian field workers (superseded)

* Three static photo sprites briefly replaced the foreground characters. In response to the request for visible operators, the current scene uses the CC0 animated
  field workers and machinery operators again. The worker photograph source remains documented in `frontend/public/assets/cambodia/SOURCES.md`.
