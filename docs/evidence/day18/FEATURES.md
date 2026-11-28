# Day 18 features

## 1. Continuous integration
* `.github/workflows/ci.yml`: blocking `backend` and `frontend` jobs on `windows-latest` (every push, pull request and manual run) and a manual,
  non-blocking `browser-checks` job. Python 3.12 and Node.js 24.11.1 with pip / npm caches keyed on the lock files; read-only permissions; no secrets;
  older runs of the same branch are cancelled; JUnit results and the production build are uploaded as artifacts.
* Backend job: venv from `requirements.lock`, installed packages must equal the lock, `pip check`, secret scan, pytest, five generator `--check` steps,
  `compileall`. Frontend job: `npm ci`, `npm audit --audit-level=high`, typecheck, Vitest, production build.
* `scripts/check_secrets.py`: secret scan of tracked files (private keys, cloud and code-hosting tokens, generic secret assignments), standard library only.
* `scripts/ci_local.py`: replays the workflow's blocking jobs locally **from the workflow file**, the way GitHub runs `pwsh` steps.
* Every skipped check and its reason: `docs/ci/CI.md`.

## 2. Presenter mode
* Two scripts on top of the 21-step guided tour: **5-minute** (10 steps, 300 s) and **10-minute** (16 steps, 600 s), covering the ten talk sections
  (introduction, digital twin, 3D, daily growth, paddy water, scenarios, comparison, irrigation decisions, yield and economics, limitations and future).
* On the card: section of the talk, timer across pages, planned time at the step, "behind" indicator, speaker notes for everyone and for a technical audience
  (hideable for a shared screen), presentation-clicker keys (Page Down / Page Up). Actions such as "Load Challenge A and run it" operate the real controls.
* Start: `scripts\start-demo.ps1 -Present 5|10`, links on the tour's first card, or `/?view=overview&tour=0&script=demo5|demo10`.
* Speaker-note numbers are the recorded default results; a unit test recomputes each from the committed recorded API data.
* `PRESENTER_SCRIPT.md`: both scripts as tables with browser actions, plain-language and technical explanations, and honest answers to likely questions.

## 3. Accessibility automation
* `@axe-core/playwright` 4.14.1 added as an exact **dev-only** dependency (owner-approved).
* `frontend/e2e/axe.spec.ts`: Overview, 3D farm (engine run), Scenario Lab (scenarios run), Decision Lab (evaluation run) and the guided-tour card, each in
  the light and the dark theme; WCAG 2.0/2.1/2.2 A and AA rules; fails on serious or critical violations; writes a JSON report per page and theme.
* Fixes for what it found: link colour (new `--link`, both themes), the "selected" tag in a selected table row, the "Previous day" button (visible text
  now matches its name), chart bars (`role="img"` for their labels). The contrast unit test now also covers links and the selected-row tag.

## 4. Release engineering and security
* Engine access policy (`backend/src/ricetwin/api/access.py`): local only if loopback peer **and** no forwarding headers **and** local Host **and** local or
  absent Origin/Referer **and** the per-run token when configured. `RICETWIN_DEPLOYMENT_MODE=server` switches engine runs off and hides the API docs.
  The remote opt-in now requires a token. Unsafe configuration stops the API from starting.
* Per-run random access token from `start-demo.ps1` and Playwright; the Vite proxy adds it; the browser never sees it.
* Security headers on every response; JSON 500 without internals; no CORS (tested); explicit `sourcemap: false`.
* `mutation_check.py`: the access-guard mutation retargeted to the new code, 8 new access mutations and 1 error-handling mutation, and an `--only <text>`
  filter (default behaviour unchanged).
* Updated `docs/deployment/DEPLOYMENT_READINESS.md`, `.env.example`, licence notes; `SECURITY_REVIEW.md`.

## 5. Second-machine readiness
* `scripts/check-setup.ps1`: read-only readiness check of a Windows computer (19 checks with fixes, optional network checks, JSON report with the user
  folder redacted). Exit 1 only on a FAIL.
* `docs/SETUP_WINDOWS.md`: step-by-step guide for a new developer, known differences between computers, and what to report back.
* **No second computer was available**; this was not tested on one.
