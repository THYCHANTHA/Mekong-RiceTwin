# Versioning (Day 19)

| Version | Where | Changes when | Now |
|---|---|---|---|
| **Project version** (semantic, MAJOR.MINOR.PATCH) | root `VERSION`, copied by `scripts/version.py --set` into `backend/pyproject.toml`, `backend/src/ricetwin/__init__.py` (API: FastAPI version and `GET /api/health` field `version`), `frontend/package.json`, `frontend/package-lock.json` | every release; CHANGELOG.md gets a section | **0.9.0** |
| Result contract | `CONTRACT_VERSION` in `backend/src/ricetwin/crop_engine/models.py`, exported JSON Schemas | the shape of a simulation result changes | 1.0.0 |
| API versions | `api_version` fields (`API_VERSION`, `COMPARISON_API_VERSION`, `DECISION_API_VERSION`) | an endpoint's request or response changes incompatibly | "1" |
| Engine version | AquaCrop-OSPy in `backend/requirements.lock`, reported in every result's provenance | the lock changes | 3.1.0 |

Rules:
* 0.x: release-candidate preparation; anything may change. **1.0.0** only when `docs/release/RELEASE_CHECKLIST.md` has no open item (the tag itself needs the
  owner's approval).
* After 1.0.0: PATCH for fixes, MINOR for new features that keep the interfaces, MAJOR when the result contract or an API version changes incompatibly.
* Adding the `version` field to `/api/health` on Day 19 is a compatible extension (the frontend accepts its absence).

How to change the version:
```powershell
python scripts\version.py --set 1.0.0      # writes all places; then add the CHANGELOG.md section
python scripts\version.py --check          # CI runs this
```
