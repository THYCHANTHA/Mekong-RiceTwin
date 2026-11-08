# Scene performance profile (Day 7)

Measured, not claimed. One machine (Windows, **ANGLE (Intel, Intel(R) Iris(R) Xe Graphics (0x00009A49) Direct3D11 vs_5_0 ps_5_0, D3D11)**), headless Chromium, viewport 1280x720, synthetic season day index 60.
Raw data: `docs/evidence/day07/profile_gpu.json` (+ `profile_gpu_log.txt`), produced by `frontend/scripts/profile_scene.mjs`. The profiling flag `?hide=<parts>` only removes scene parts; it changes nothing by default.

## Method
Each variant of the scene is loaded and its sustained frame rate counted over 3 s **with the frame-rate cap removed** (`--disable-gpu-vsync --disable-frame-rate-limit`), so a fast GPU is not hidden behind the display refresh rate.
Each variant is bracketed by baseline runs and compared with the mean of its two neighbours (paired design), 3 rounds, median reported. "Part cost" = baseline frame time minus frame time without the part.

## Results (Intel Iris Xe, hardware)
| Variant | fps (median) | frame ms | part cost ms: median (per round) | draw calls | triangles |
|---|---|---|---|---|---|
| baseline (all parts) | 550 | 1.82 | - | 89 | 114,443 |
| no mist | 678 | 1.48 | +0.28 (+0.28, +0.03, +0.32) | 85 | 114,059 |
| no wind sway | 669 | 1.49 | -0.04 (-0.04, +0.24, -0.14) | 89 | 114,443 |
| no vapour haze | 458 | 2.18 | -0.18 (+0.08, -0.19, -0.18) | 88 | 114,443 |
| no palms | 653 | 1.53 | +0.21 (+0.21, -0.02, +0.29) | 87 | 106,827 |
| no tree line | 636 | 1.57 | +0.10 (+0.29, -0.04, +0.10) | 88 | 102,443 |
| no huts | 610 | 1.64 | +0.01 (+0.18, -0.21, +0.01) | 86 | 114,411 |
| no farmers | 592 | 1.69 | +0.04 (+0.05, -0.14, +0.05) | 61 | 113,531 |
| no foreground fringe | 631 | 1.58 | +0.16 (+0.10, +0.35, +0.16) | 84 | 88,890 |
| no sky dome / environment map | 705 | 1.42 | +0.40 (+0.40, -0.42, +0.70) | 88 | 113,483 |
| no rice plants at all | 617 | 1.62 | +0.14 (+0.13, +0.50, -0.02) | 82 | 22,238 |
| no scenery (palms, trees, huts, farmers, mist, haze) | 579 | 1.73 | +0.10 (+0.10, -0.11, +0.38) | 50 | 93,499 |
| rice + terrain only | 1094 | 0.91 | +1.17 (+0.37, +1.17, +1.21) | 32 | 66,872 |

* Baseline spread across the whole run: **395 to 717 fps** (the baseline measured again at the end: 496). That is about +-30 % drift (GPU clocks, background load), so **a per-part cost smaller than a few tenths of a millisecond is noise** and its sign flips between rounds.
* With the browser's normal frame-rate limit the same scene holds **60 fps** (this session's display refresh); the Playwright hardware run recorded 60 / 60 fps (overview / top view). Day 6 recorded about 120 fps on the same GPU with the same scene content; the likely cause is a different display refresh rate in effect (not verified).
* Scene complexity now: 89 draw calls, 114,443 triangles (Day 6 final record: 86 / 114,411). The scene content has not changed since the Day 6 dawn pass, so this small difference is not explained and was not investigated; Day 7 added no 3D objects (only the profiling flag), and the new panels are DOM.

## What this shows
* The whole scene renders in about **1.8 ms per frame** on this GPU: roughly 9x headroom at 60 Hz and 4.6x at 120 Hz.
* The only effect that is consistent across rounds is aggregate: removing **all decorative scenery, canals and sky together** ("rice + terrain only") saves about 1.2 ms in two of three rounds. No single part (mist, palms, tree line, huts, farmers, wind sway, haze, fringe, sky) shows a cost distinguishable from the noise.
* Software rendering (SwiftShader) on the same scene: 5.1 / 7.0 fps (Day 6: 5.0 / 6.2). It is recorded for information only.

## Decision on the candidates the Day 7 brief listed
| Candidate | Finding | Action |
|---|---|---|
| Distant tree-line LOD | cost not distinguishable from noise on hardware | none |
| Palm crown geometry | same | none |
| Instanced vegetation | rice is already 7 instanced meshes (6 plots + fringe); 6 + 1 draw calls | none |
| Mist overdraw | median +0.28 ms but rounds disagree (+0.28, +0.03, +0.32) | none; revisit if a weaker GPU is ever measured |
| Decorative wind animation (vertex shader) | not measurable | none |

**No optimisation was made.** The measurements do not justify trading visual quality for speed on the available hardware, and the brief forbids optimising against SwiftShader alone. Not tested: any GPU other than this Intel Iris Xe, any phone or tablet, any browser other than Chromium, any resolution other than 1280x720. If a weaker device is ever a target, the first candidates are the mist cylinders (full-screen alpha blending), the sky environment-map bake, and the foreground fringe.
