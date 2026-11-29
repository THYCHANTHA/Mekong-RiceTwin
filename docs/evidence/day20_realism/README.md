# Day 20 (evening) - 3D farm realism upgrade with CC0 assets

Owner's request after the Day 20 gate: make the 3D farm look like the owner's reference photos and video of Cambodian rice fields, with people working.
Decisions asked and answered: **CC0 assets** may be added, **midday sky**, built **after** the Day 20 gate. Commit `445c123`.

| File | Content |
|---|---|
| `prep_assets.py` | the script that turned the verified downloads into `frontend/public/assets/cc0/` (resize, grey mud, crack mask, clip selection) |
| `screens/` | first screenshots of the result (GPU Chromium, 2x density). **They show the synthetic demonstration season** (the farm page's default), with the app's notice cropped out; they were replaced for sharing by `docs/evidence/day21/screens/`, taken from the real AquaCrop-OSPy run with the notice kept |
| `gate_attempt1_interrupted_by_session_end.txt` | the full gate started on `445c123`; the Claude Code session ended during the browser step (41 browser tests passed, none failed); not a result |
| `evidence_hashes.txt` | SHA-256 of every file in this folder |

Sources, authors, licences, processing and SHA-256 of the assets: `frontend/public/assets/cc0/SOURCES.md`. Design and display mappings:
`docs/visualization/3d_scene_architecture.md` and `visualization_mapping.md` (sections "Day 20"). The full gate on this code ran on Day 21
(`docs/evidence/day21/`).

Checks run on Day 20 evening before the commit: typecheck; Vitest 476; production build; Playwright farm + realism + webgl + decision specs on both renderers
36/36 (the sheaf shape was changed after that run; it is covered by the Day 21 gate); backend 783; secret scan 0; notices `--check`.
