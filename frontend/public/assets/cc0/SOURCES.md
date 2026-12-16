# CC0 assets of the 3D farm (Day 20)

Added at the owner's decision (Day 20: "Add CC0 assets", midday sky) to make the farm look closer to the owner's reference photos of Cambodian rice
fields. Every file below is **CC0 1.0 (public domain)**; no attribution is required, but the sources are credited here. The files are served from the
application's own origin; nothing is fetched from these sites at run time. If a file cannot be loaded, the scene shows the code-drawn version instead.

The owner's reference photos and video were used **only as visual reference**. They are third-party material and are **not** included in the project.

| File | Source (original) | Author | Processing (`scratchpad/prep_assets.py`, copy in `docs/evidence/day20_realism/prep_assets.py`) |
|---|---|---|---|
| `sky/kloofendal_48d_partly_cloudy_puresky_4k.jpg` | Poly Haven, HDRI "Kloofendal 48d Partly Cloudy (Pure Sky)", tonemapped JPG (8192x4096), https://polyhaven.com/a/kloofendal_48d_partly_cloudy_puresky | Greg Zaal (original), Jarod Guest (sky edits) | resized to 4096x2048, JPEG q82 |
| `sky/kloofendal_48d_partly_cloudy_puresky_1k.hdr` | same HDRI, 1k `.hdr` | same | unchanged (MD5 matched Poly Haven's API) |
| `textures/brown_mud_grey_512.jpg` | Poly Haven texture "Brown Mud", diffuse 1k, https://polyhaven.com/a/brown_mud | Rob Tuytel | greyscale, 512 px, brightness normalised (mean 0.80, s.d. 0.22) so the simulated soil-wetness colour sets the hue |
| `textures/brown_mud_nor_gl_512.jpg` | same, normal map (OpenGL) 1k | Rob Tuytel | resized to 512 px |
| `textures/mud_cracks_mask_1k.jpg` | Poly Haven texture "Mud Cracked Dry 03", diffuse 1k, https://polyhaven.com/a/mud_cracked_dry_03 | Dario Barresi, Dimitrios Savva | crack mask from the dark lines (4th-22nd brightness percentile ramp), used as alpha; the overlay opacity is the simulated crack mapping |
| `textures/mud_cracked_dry_03_nor_gl_512.jpg` | same, normal map (OpenGL) 1k | same | resized to 512 px |
| `textures/aerial_grass_rock_diff_1k.jpg` | Poly Haven texture "Aerial Grass Rock", diffuse 1k, https://polyhaven.com/a/aerial_grass_rock | Rob Tuytel | re-encoded (JPEG q85) |
| `textures/aerial_grass_rock_nor_gl_512.jpg` | same, normal map (OpenGL) 1k | Rob Tuytel | resized to 512 px |
| `people/ual2_mannequin_f.glb` | Quaternius, "Universal Animation Library 2 [Standard]" (OpenGameArt, CC0), file `Female Mannequin/Unreal-Godot/Mannequin_F.glb`, https://opengameart.org/content/universal-animation-library-2 | Quaternius | repacked without changes to its content |
| `people/ual2_mannequin_m_farm.glb` | same pack, `Unreal-Godot/UAL2_Standard.glb` (male mannequin with 43 clips) | Quaternius | only 5 clips kept: `Farm_Harvest`, `Farm_PlantSeed`, `Farm_Watering`, `Walk_Carry_Loop`, `Idle_FoldArms_Loop` (8.1 MB -> 1.9 MB) |

Downloads (2026-11-28) were checked against the MD5 sums published by Poly Haven's API; the Quaternius archive's SHA-256 was
`ec0e40d6d78fe9aaad59e322f40865a8675c22f0745e291622e54520391a9217` and its `License.txt` states CC0 1.0 Universal.

Code-drawn on top of these (no asset): clothing colours and checked shirts (shader), hats and headscarf, sickle, sheaves, the hand tractor, buffalo team
and plough, compact combine harvester, rice hills, canopy layer, water. The distant photographic landscape is separately licensed and
credited in `../cambodia/SOURCES.md`.

## SHA-256 of the files as committed
```
2ee6cc3fe888d9b144afa8cc4b2ab7bfc5d13a0d5b7548df777f61f64ad65fa6 *people/ual2_mannequin_f.glb
b2cc307be5117331aec5914a0d198f95cebb5d92869a034b485e74d16bc0f32a *people/ual2_mannequin_m_farm.glb
fd94c84997b8a3c353b62c2125a9b44e19509956986a126e472684432a02d798 *sky/kloofendal_48d_partly_cloudy_puresky_1k.hdr
9f91a73853cf0aa12baf1d90a5cf537019ff18618daccd7a3265c8bd1caf1afe *sky/kloofendal_48d_partly_cloudy_puresky_4k.jpg
47db9dd119fa80c9426aa84df012a099384aa89ec21b39849c0cc391fa547e10 *textures/aerial_grass_rock_diff_1k.jpg
2ce5ee19ca24fe7bf31473229affa997aa503c3cd2520e19c9542545643aa528 *textures/aerial_grass_rock_nor_gl_512.jpg
939c713708ff8ebc19bdc9a15da112ca235f0f19ca527223dd57a83529fdaae3 *textures/brown_mud_grey_512.jpg
057d959942b500a2a616741c9105f58f79fcecae512237b12011f6398aa88b7e *textures/brown_mud_nor_gl_512.jpg
a3955473e6dcf2613adcf331d6a17d5224fabb80c2fa40c35046011ba38f661b *textures/mud_cracked_dry_03_nor_gl_512.jpg
0772fe983d91d01ad11bc3d11a4690a8cf7a73af87ab3110c3de552839c19496 *textures/mud_cracks_mask_1k.jpg
```
