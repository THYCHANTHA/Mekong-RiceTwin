# Day 21 - what changed

1. **Fix:** `webgl2Available()` releases its probe context at once (it stayed alive until garbage collection, one per mount of a 3D view).
2. **Version 0.10.0** everywhere (`scripts/version.py --set 0.10.0`), CHANGELOG section `[0.10.0]` covering the Day 20 realism upgrade and the fix.
3. **`docs/FINAL_REPORT.md`** (the plan's final validation report) and **`docs/CASE_STUDY.md`** (one-page project story for reviewers and portfolio visitors);
   README opens with a screenshot and "Start here" links; `docs/README.md` index; HANDOVER status for Day 21 (and a corrupted path in it repaired: a carriage
   return had replaced `\r` in `scripts\release_check.py` on Day 20).
4. **User guide:** the 3D table now covers the canopy layer, what the workers do per stage, the tractor, the midday sky and the CC0 assets.
5. **Honest images:** the Day 20 screenshots showed the synthetic demonstration season (the farm page's default) with its notice cropped out. The shareable
   images were re-taken from the real AquaCrop-OSPy run (2021, recorded NASA POWER weather) and carry the app's source notice in a strip
   (`screens/`). A 28-second screen recording of the same run was made for the owner's portfolio (outside the repository).
6. PROJECT_PLAN rows for Day 20 (evening) and Day 21; RELEASE_READINESS header; `docs/evidence/day20_realism/README.md`.
