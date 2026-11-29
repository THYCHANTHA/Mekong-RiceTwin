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

## Day 18 additions
- `@axe-core/playwright` 4.14.1 and its dependency `axe-core` 4.14.x (Deque Systems): **MPL-2.0**. Development-only (`devDependencies`), used by the browser
  accessibility audit (`frontend/e2e/axe.spec.ts`); not part of the production bundle and not redistributed. Approved by the owner on Day 18.
- The CI workflow uses GitHub's own actions (`actions/checkout`, `setup-python`, `setup-node`, `upload-artifact`, `cache`) at major-version tags; nothing
  is vendored.
- The engine access policy (`backend/src/ricetwin/api/access.py`) keeps AquaCrop-OSPy runs local while the licence question above is open; `RICETWIN_DEPLOYMENT_MODE=server` switches them off on any shared machine.

## Day 20: the project's own licence
- The owner chose the **MIT** licence for the project's own code and documentation (`LICENSE`). It does not change the terms of any
  third-party component or data source; the AquaCrop-OSPy question above stays open.

## CC0 assets of the 3D farm (Day 20)

Sky (Poly Haven HDRI), mud, cracked-mud and grass textures (Poly Haven) and two animated mannequins (Quaternius, Universal Animation Library 2) are
**CC0 1.0**: public domain, no attribution required, no restriction on redistribution. Sources, authors, processing and SHA-256:
`frontend/public/assets/cc0/SOURCES.md`. They do not change the AquaCrop-OSPy licence question.
