# Day 21 evidence - final day of the 21-day plan

Branch `wip/day10-g9-calibration-foundation`. Commits: `ab74c2c` (WebGL probe context leak), and the Day 21 commit that sets version 0.10.0 and adds the
final documents and this folder. Nothing was pushed, tagged or deployed on Day 21 (see the final report for what needs the owner).

| File | Content |
|---|---|
| `IMPLEMENTATION_NOTES.md` | the gate attempts, the GPU failure of attempt 1, the reproduction, the leak fix, and the honest-image correction |
| `FEATURES.md` | what changed today |
| `TEST_RESULTS.md` | every check run today, and what was not run |
| `gate_attempt1_raw.txt` | full gate on `445c123` + docs: FAIL, 18/19 steps (one GPU browser test) |
| `gpu_repro/run1-3.txt` | decision spec then farm spec on the GPU project, 3 runs: 45/45 |
| `gate_attempt2_raw.txt` | full gate on `ab74c2c`: **PASS, 19/19 steps**, Playwright 126/126 |
| `screens/` | the shareable screenshots, from the **real AquaCrop-OSPy run** of the recorded 2021 season, with the app's source notice added in a strip |
| `release_check.json` | the release check at the documentation commit |
| `evidence_hashes.txt` | SHA-256 of every file in this folder |

Final documents: `docs/FINAL_REPORT.md` (gates, verification, open items), `docs/CASE_STUDY.md` (one-page project story).
