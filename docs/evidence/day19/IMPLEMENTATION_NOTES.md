# Day 19 implementation notes

* **Choosing 0.9.0.** A version number was needed before any tag; 1.0.0 would claim a release that the open blockers forbid. 0.9.0 = feature-complete,
  release-candidate preparation. The owner can change it in one command (`python scripts\version.py --set X.Y.Z`).
* **Editing package-lock.json** with regular expressions on the two version lines only, so npm's formatting stays byte for byte (the diff is 2 lines).
* **Health contract.** Two existing tests compared `/api/health` exactly; they were updated to the new exact shape (with `version`), not loosened.
  The frontend's parser accepts the field's absence (an older API) and rejects a malformed value.
* **Notices from metadata.** Licences come from the installed distributions (`importlib.metadata`: License-Expression, else License classifiers, else the
  License field) and from npm's `license` fields in the lock, so the generator must run with the backend virtual environment; the release check fails
  with a clear message otherwise. The npm split uses the lock's `dev` flag.
* **Evidence manifests** come in two forms: per-day files with paths relative to their folder (Days 5-18) and the Days 1-7 file with repository-relative
  paths (`docs/status/`); the frozen weather has its own `MANIFEST.sha256`. The release check verifies all 16. The known Day 1 mismatch is listed by path
  in the script with the reason, so a new mismatch anywhere else still fails.
* **Owner blockers are data, not code**: the release check reads them from the checklist's table and treats a row as resolved only when its status starts
  with "resolved". A unit test keeps the licence and G9 rows present.
* **The test of the secret scan** contains credential-shaped strings; they are assembled from pieces so that the repository's own scan stays meaningful.
* **Chart-text measurement** walks up from each chart to the first opaque background and blends any semi-transparent layers on the way; it would not
  see a coloured SVG shape drawn behind a label inside a chart (none of the charts draws one behind text).
* **Tooling slip:** a `npx tsx --version` call fetched `tsx` into npm's cache (it is not a project dependency); nothing was added to the project and it
  was not used. The speaking-time computation was done inside Vitest instead.
* **Vitest timeout.** The first CI replay failed one component test on the 5 s default timeout while the CPU was shared. Raised to 15 s globally
  (`frontend/vite.config.ts`, with the measurements in the comment): a timeout guards against hangs and asserts nothing, and CI runners can be slower than
  this machine. The Day 18 load-sensitive failure in `decisionLab.test.tsx` was an assertion, not a timeout, and is not addressed by this.
* **Not changed on purpose:** the steps of `scripts/test-all.ps1` (it is the G9 gate; the new checks went to CI and the release check instead).
