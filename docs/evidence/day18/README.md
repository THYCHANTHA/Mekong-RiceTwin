# Day 18 evidence - CI, presenter mode, accessibility automation, security, second-machine readiness

Branch `wip/day10-g9-calibration-foundation`. Commits: `ba72e26` (security), `33182f1` (axe audit and fixes), `255612c` (presenter mode), `dddcdfd` (CI, secret
scan, CI replay, setup checker), and the documentation commit that adds this folder. Nothing was pushed, tagged or deployed.

| File | Content |
|---|---|
| `FEATURES.md` | what was built |
| `IMPLEMENTATION_NOTES.md` | how, and what went wrong on the way |
| `CI_RESULTS.md` | the workflow and its local replay (it has not run on GitHub) |
| `SECURITY_REVIEW.md` | the engine access policy, the fix for the Day 17 proxy weakness, end-to-end checks, what stays open |
| `PRESENTER_SCRIPT.md` | 5- and 10-minute scripts with browser actions and explanations for both audiences |
| `TEST_RESULTS.md` | every check run today, and what was not run |
| `backend_pytest_summary.txt`, `mutation_checks_*.txt` | backend suite and mutation-check outputs |
| `axe/` | axe-core reports, 5 pages x 2 themes (violations, incomplete with axe's reasons, passes); `bundle_per_view_chromium-gpu.json` |
| `screenshots/presenter_*.png` | presenter mode in the real application (GPU Chromium, 1280x720) |
| `ci_local_replay.json`, `ci_local_replay_log.txt` | the local replay of the CI workflow in a clean clone |
| `check_setup_this_machine.json` | the setup checker's report on this computer (user folder redacted) |
| `evidence_hashes.txt` | SHA-256 of every file in this folder |

## Summary
* **CI**: `.github/workflows/ci.yml` (backend and frontend blocking, browser checks manual and non-blocking). Replayed locally from the workflow file;
  not executed on GitHub because nothing is pushed.
* **Accessibility**: automated axe-core audit, 0 violations on the four views and the tour in both themes after fixing 5 real findings.
* **Presenter mode**: 5- and 10-minute scripts in the app (speaker notes, timer, clicker keys), with every quoted number tied to recorded results.
* **Security**: requests forwarded by a proxy are never local; local Host and Origin required; per-run token; `server` mode switches engine runs off;
  security headers; JSON errors without internals. 8/8 access mutations caught. Public deployment stays disabled.
* **Second machine**: setup checker and guide; **no second computer was available, so none was tested**.

## Screenshots
| File | Shows |
|---|---|
| `presenter_01_introduction.png` | section 1, timer, speaker notes for both audiences |
| `presenter_02_farm_3d.png` | section 3, the 3D farm after the engine run |
| `presenter_03_scenario_comparison.png` | section 7, the indicators (7.32 t/ha NORMAL) and the matching note |
| `presenter_04_decision_summary.png` | section 9, the Challenge A result next to the notes that quote it |
| `presenter_05_limitations_notes_hidden.png` | section 10 with the speaker notes hidden for a shared screen |
