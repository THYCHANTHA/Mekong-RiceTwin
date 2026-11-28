# Day 20 evidence - owner decisions, G9, hand-over

Branch `wip/day10-g9-calibration-foundation`. Commits: `2dd3ba3` (MIT licence), `3ddce90` (G9 remedy), and the documentation commit that adds this folder.
The branch was pushed with the owner's approval (`5839ac0..3ddce90`, normal push; no `main`, no tag, no force-push). Nothing was deployed.

| File | Content |
|---|---|
| `FEATURES.md` | what changed today |
| `IMPLEMENTATION_NOTES.md` | owner decisions, the G9 remedy and why its first version failed, push and CI, licence, the realism request |
| `TEST_RESULTS.md` | every check run today, and what was not run |
| `g9/` | reproduction of the Day 10 stall (decision spec, then farm spec, software renderer): shared browser, own browser without and with the awaited close |
| `gate_attempt1_raw.txt` | the full 19-step gate (`scripts\test-all.ps1`) after the remedy: **PASS** at the first attempt |
| `perf_*.json` | performance records written by that gate run (evidence, not promises) |
| `evidence_hashes.txt` | SHA-256 of every file in this folder |

## Summary
* **G9 passed**: the owner chose "own browser per test"; the full gate passed 19/19 steps at the first attempt (browser 124/124, both renderers).
* **Licence**: MIT for the project's own code and documentation.
* **Push**: done. GitHub did not start CI: "recent account payments have failed or your spending limit needs to be increased" (owner: Billing & plans).
* **Hand-over**: `docs/HANDOVER.md`.
* **Owner request at the end of the day**: make the 3D farm look like the owner's reference photos and video, with people working. Decisions: CC0 assets,
  midday sky, work starts after this gate (see `IMPLEMENTATION_NOTES.md`).
