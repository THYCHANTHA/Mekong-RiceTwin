# Story media (video + images for sharing)

Generated, git-ignored output lives in `media/` (about 30 MB). The scripts that make it are committed, so anyone can regenerate it.

## What is produced
| File | What it is |
|---|---|
| `media/video/mekong_ricetwin_overview.mp4` | 1920x1080, H.264, 16.5 s: one frame per simulated day (104 days at 8 days/s, 1 s hold at the start, 2.5 s at the end), default camera |
| `media/video/mekong_ricetwin_closeup.mp4` | same, camera focused on plot P5 (farmers, plant stages, water close up) |
| `media/images/mekong_ricetwin_key_days_1080x1350.png` | 6 key days in a 4:5 portrait montage (LinkedIn feed) with captions |
| `media/images/mekong_ricetwin_first_vs_last_day_1200x627.png` | first day vs last day, 1.91:1 (LinkedIn link/image post) |
| `media/stills/scene_day_NNN.png` | clean scene-only stills (no HUD) of the key days |
| `media/frames/{overview,closeup}/day_NNN.png` | every day as a full-app 1080p frame |
| `media/manifest.json` | per-frame record: date, simulated values (read from the fixture), the stage and water height read back from the LIVE three.js scene, SHA-256 of each frame, renderer, browser error count (0) |

## How the frames are made (no fakery)
`frontend/scripts/capture_story.mjs` runs the real production build and the real API in headless Chromium on the hardware GPU (Intel Iris Xe), moves the timeline to each day,
**waits until the scene itself reports that day**, then screenshots. It does not play back a recording. For every one of the 208 frames the water mesh height equalled `ponded_water_mm / 1000 x 3` and its visibility matched the data (checked from the manifest).
`scripts/make_story_media.py` then encodes the video (libx264) and draws the captioned images; captions come from the manifest.

## Regenerate
```
cd frontend && npm run build && node scripts/capture_story.mjs          # about 2 minutes, writes ../media
cd .. && backend\.venv\Scripts\python.exe scripts\make_story_media.py --ffmpeg <ffmpeg with libx264>
```
Playwright's own ffmpeg only writes WebM. An H.264 ffmpeg was obtained from the `imageio-ffmpeg` PyPI package in a throw-away virtualenv outside the project (the project's pinned environment was not changed). Any ffmpeg with libx264 works.

## Honest-posting notes
* Every frame and image shows **SYNTHETIC DEMONSTRATION DATA - NOT MEASURED FARM OBSERVATIONS.** Keep it visible; do not crop it out. The season is a made-up demonstration (planting date 2030), not an AquaCrop run and not a Cambodian yield.
* The AquaCrop-based engine layer (Day 4) exists and is tested, but it is not what drives these pictures yet. The FAO 7.3 cross-check (Day 5) is blocked pending written permission; do not claim validation.
* Sky, people, palms, mist and houses are decorative scenery.
* Water and bunds are drawn 3x taller than real scale (stated in the app).
