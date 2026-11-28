# Day 20 - what changed

1. **MIT licence** (`LICENSE`), with `license` fields in `pyproject.toml` and `package.json`, README and notices; scope: the project's own code and
   documentation. Release checklist item 1 resolved; `LICENSE` is a required document in `scripts/release_check.py`.
2. **G9 remedy**: `frontend/e2e/fixtures.ts` gives each test on `chromium-swiftshader` its own browser (launched with the project's own options, closed and
   awaited when the test's context closes). All 15 specs import from `./fixtures`. `chromium-gpu` is unchanged. `RICETWIN_SHARED_SWIFTSHADER_BROWSER=1`
   restores the shared browser for diagnosis. The gate writes its performance records to `docs/evidence/day20/`.
3. **G9 passed** (full gate at the first attempt). PROJECT_PLAN, RELEASE_READINESS, the release checklist (item 3) and the README updated.
4. **Push** of the WIP branch; CI status documented (`docs/ci/CI.md`, README, checklist item 5) with GitHub's reason.
5. **`docs/HANDOVER.md`**: run, test, change, status and open items on one page; linked from the README and `docs/README.md`.
6. CHANGELOG `[Unreleased]` section.
