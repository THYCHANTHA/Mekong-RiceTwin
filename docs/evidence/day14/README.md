# Day 14 evidence - 3D farm realism pass

Built (frontend only, commit `695080c`): richer procedural rice hills; soil colour and dry cracks driven by the simulated soil water; leaf colour shift with
water stress; decorative water ripples; low-sun shadows on hardware renderers only. Every model-driven visual is a documented display mapping
(`docs/visualization/visualization_mapping.md`, Day 14 section); decorative elements are named as such.

| File | Content |
|---|---|
| `screenshots/farm_ponded_day42_chromium-gpu.png` | real engine run (NORMAL 2021), day 42: 56.6 mm standing water, tillering |
| `screenshots/farm_driest_day21_chromium-gpu.png` | day 21, the season's lowest soil water, no standing water: dry clay with cracks |
| `screenshots/farm_ripening_day99_chromium-gpu.png` | day 99: ripening panicles with grain clusters, 148 mm standing water |
| `perf_farm_before_chromium-gpu.json` | `e2e/farm.spec` PERFORMANCE record on the build before the pass |
| `perf_farm_after_chromium-gpu.json` | the same test after the pass |
| `perf_farm_after_chromium-swiftshader.json` | software renderer after the pass (Day 10 file is the before) |
| `evidence_hashes.txt` | SHA-256 of every file in this folder |

## Performance (one machine, Chromium, 1280x720, canvas 940x420)
| | Before | After |
|---|---|---|
| Intel Iris Xe, overview / top view | 143.67 / 144.14 fps | 143.71 / 144.07 fps |
| draw calls / triangles (GPU, incl. shadow pass after) | 89 / 114,443 | 103 / 350,162 |
| SwiftShader, overview / top view | 5.97 / 7.70 fps (Day 10) | 5.35 / 6.97 fps |
The GPU numbers are capped by the display refresh, so they show the scene still reaches the cap, not how much headroom was used.

## Tests run
| Command | Result |
|---|---|
| `npm test -- src/viz src/scene src/twin src/ui` | 12 files, 127 passed (8 new in `viz/realismMapping.test.ts`) |
| `npm test` (full) | 33 files, **391 passed** |
| `npm run typecheck`, `npm run build` | pass |
| `npx playwright test e2e/realism.spec.ts --project=chromium-gpu` | passed (soil wetness, cracks and leaf tint equal the documented mapping of independent API data on 3 days; shadows on) |
| `npx playwright test --project=chromium-gpu` (all specs) | **36 passed** |
| `npx playwright test e2e/realism.spec.ts e2e/farm.spec.ts --project=chromium-swiftshader` | **11 passed** (shadows off) |
Not run: the full gate `scripts/test-all.ps1`; the other software-renderer specs; backend tests (no backend change).

Status: model PROVISIONAL - NOT LOCALLY CALIBRATED; G9 NOT PASSED (open release blocker).
