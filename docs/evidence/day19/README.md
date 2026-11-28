# Day 19 evidence - release-candidate preparation

Branch `wip/day10-g9-calibration-foundation`. Commits: `387042b` (version, changelog, notices, release check, CI step), `23b2414` (chart-text contrast check),
`8199f21` (presenter timings, gate header), `ceb1d9c` (Vitest timeout after the first CI replay failed), and the documentation commits that add this folder. Nothing was pushed, tagged or deployed.

| File | Content |
|---|---|
| `FEATURES.md` | what was built |
| `IMPLEMENTATION_NOTES.md` | how, and the decisions and slips on the way |
| `TEST_RESULTS.md` | every check run today, and what was not run |
| `release_check.json` | the release check at the documentation commit |
| `chart_text/` | chart-text contrast measurements, 4 pages x 2 themes (all labels, lowest five, failures) |
| `axe/` | axe reports after the version was added to the header (5 pages x 2 themes) |
| `presenter_speaking_time.txt` | speaking time per step at 130 words per minute, both scripts |
| `ci_local_replay_attempt1_failed.json`, `..._log.txt` | CI replay attempt 1 at `8199f21`: failed (Vitest timeout under CPU load) |
| `ci_local_replay.json`, `ci_local_replay_log.txt` | CI replay attempt 2 at `ceb1d9c`: passed 18/18 |
| `evidence_hashes.txt` | SHA-256 of every file in this folder |

## Summary
* **Version 0.9.0** everywhere, reported by the API; CHANGELOG; generated THIRD_PARTY_NOTICES.
* **Release check**: all machine checks pass (version, notices, 16 evidence manifests, secrets, restricted files, documents, git); **8 owner blockers**
  remain, so the verdict is NOT READY FOR RELEASE, as it should be.
* **Chart text**: 0 contrast failures in 702 measurements.
* **Presenter**: the 5-minute script was over time at two steps; rebalanced.
* Owner decisions still needed: licence, push (first CI run), G9 remedy, G4, second computer, personal paths in old logs, tag.
