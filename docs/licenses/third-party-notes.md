# Third-party licensing notes (working notes, not legal advice)

## AquaCrop-OSPy 3.1.0 - UNRESOLVED DISCREPANCY (recorded Day 2)
- Used only as a pip dependency (`aquacrop==3.1.0`). **No AquaCrop-OSPy source code is copied or vendored into this repository.**
- Wheel `METADATA` classifier: `License :: OSI Approved :: MIT License`.
- Wheel `licenses/LICENSE` file text: Apache License 2.0 (observed Day 1; first lines "Apache License / Version 2.0, January 2004").
- GitHub page `aquacropos/aquacrop` shows Apache-2.0 (Day 1 fetch).
- Status: the sources disagree; not resolved. Until upstream clarifies, treat obligations as the stricter union (keep copyright/notice, state changes, include Apache-2.0 NOTICE if one exists) and do not redistribute the package or modified copies of it. Action: open an upstream issue or ask the maintainers; re-check before any public release (Day 19-20).

## FAO AquaCrop 7.3 (reference only)
- FAO copyright notice: non-commercial use authorised on request; reproduction for resale/commercial/educational purposes not permitted. Nothing from FAO is committed (`reference/` is git-ignored). Permission question: see MODEL_ASSUMPTIONS §9.

## NASA POWER data
- A one-year real daily sample is stored as test evidence (docs/evidence/day01). Acknowledgement wording to be added from the official POWER documentation (Day 3).

## npm / PyPI dependencies
- Full list: frontend/package-lock.json and backend/requirements.lock. A generated notices file is a Day 19 task.

## Day 7 additions (simulation API)
- The scientific data source executes AquaCrop-OSPy on the machine that runs the API. It answers only loopback clients by default (`LOCAL_ONLY`), can be switched off (`RICETWIN_DISABLE_LOCAL_SCIENTIFIC=1`), and must not be deployed publicly while the licence discrepancy above is unresolved.
- `frontend/src/test-data/ospy_normal_2021_envelope.json` is a recorded API response (numbers computed by the pip-installed package, no source code), used only by tests and not part of the production bundle. If upstream clarifies that output values may not be committed, delete it and regenerate locally with `backend/scripts/generate_recorded_result.py`.
- FAO AquaCrop 7.3 is not downloaded or used (G4 BLOCKED BY PERMISSION).
