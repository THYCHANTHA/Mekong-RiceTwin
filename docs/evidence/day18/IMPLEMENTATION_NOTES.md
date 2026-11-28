# Day 18 implementation notes

## Access policy
* Read on **every request** (`AccessPolicy.from_env()`), so an operator who changes the environment of a running process cannot leave a stale "allowed"
  decision behind; `create_app()` reads it once more at start-up so that an unsafe configuration stops the server instead of running.
* Refusals keep the existing HTTP code `LOCAL_ONLY` (403); the reason (`PROXIED_REQUEST`, `NON_LOCAL_HOST`, ...) is in `details`, so the frontend's error
  display needed no change.
* Tests that simulate the local web app now send a loopback Host header (`base_url="http://127.0.0.1:8000"` in the TestClient helpers and the two evidence
  generator scripts), because TestClient's default Host `testserver` is, correctly, not a local host name. No assertion was relaxed.
* `tests/conftest.py` clears the four access variables for every test, so a developer's shell or a running demo cannot change test results.
* The Vite proxy sends the browser's own Host header (`changeOrigin: false`) and no `X-Forwarded-*` (`xfwd: false`, the default, now explicit), which is
  what makes a request through the app "local and unforwarded" for the policy.
* Fixing the stray empty file: an edit command once resolved a relative path against `frontend\` and created an empty `frontend\scripts\start-demo.ps1`;
  it was untracked and removed at once (no tracked file was affected).

## Presenter mode
* Built from the tour's own steps (`presentation.ts`: `present(id, section, seconds, notes, overrides)`), so the presenter scripts cannot point at an element
  the tour does not; one new step (`future`) has no target.
* The `script` parameter joins `tour` in the address; leaving the tour removes both. The timer's start time is kept in `sessionStorage` per script so it
  survives the page changes between views; the notes' shown/hidden state likewise.
* Clicker keys are handled on the document only when the focus is on the card or on nothing (body): a focused chart uses Page Up / Page Down to move a week,
  and form fields keep their keys (unit-tested).
* Unit test `presentation.test.tsx` recomputes every number quoted in the notes from `src/test-data/comparison_report.json` and `decision_report.json`.

## Accessibility audit
* The audit loads real content first (engine runs) because most of the markup appears only with results.
* Each page reports one axe "incomplete" rule (needs manual review): `color-contrast` for 30 (Overview, tour) to 200 (Scenario Lab) elements. The reports
  record axe's own reasons: mostly text inside the SVG charts ("element contains an image node": 27 of 30 on the Overview, 172 of 200 in the Scenario Lab),
  then very short or symbol-only labels and a few overlapped elements. My first explanation (text over the WebGL canvas) was wrong for most of them and was
  corrected after recording the reasons. The chart colours are covered by the palette contrast unit test in both themes; a manual review of the chart text
  remains open.
* Findings were real: the browser's default link blue on the dark panel; accent green on the selected-row blue (4.0:1); `aria-label="Previous day"` on a
  button reading "Prev day" (WCAG 2.5.3 label in name); `aria-label` on SVG `<rect>` elements without a role.

## CI
* Windows runners on purpose (the project is only tested on Windows; Linux would add failures unrelated to the code under test).
* `npm test -- --reporter=default --reporter=junit --outputFile.junit=...`: the Day 13 Vitest launcher passes extra arguments through (verified locally).
* `ci_local.py` cannot replay `uses:` steps; it checks what they would provide (Python and Node versions, a git working copy, artifact paths) and runs every
  `run:` step with GitHub's `pwsh` wrapping (`$ErrorActionPreference = 'stop'` ... `exit $LASTEXITCODE`). It needs PyYAML in the Python that runs it
  (present in this machine's system Python; not a project dependency).

## Setup checker
* Read-only; Windows PowerShell 5.1 compatible; ASCII-only. A host that answers HTTP at all (even 404, as `files.pythonhosted.org/` does at its root) counts as
  reachable; the first version wrongly failed on that 404 and was corrected.
