# Setting up Mekong RiceTwin on a new Windows computer

For a developer who has never run the project. About 15 minutes, most of it downloads. Every command is for PowerShell, from the repository folder.

> Tested on the development computer and in a fresh clone on that same computer (Day 17). **No second computer has been tested yet**, so please report
> anything that differs on yours (see "Report back" at the end).

## 1. Install the tools (once)

| Tool | Version | Where |
|---|---|---|
| Git for Windows | any recent | https://git-scm.com/download/win |
| Python | **3.12**, 64-bit (tick "py launcher" in the installer) | https://www.python.org/downloads/windows/ |
| Node.js | **24 LTS, 24.11 or later** (includes npm) | https://nodejs.org/ |

Other Python versions are refused on purpose: `backend/requirements.lock` pins exact package versions built for Python 3.12. Open a **new** PowerShell window
after installing, so the tools are on the PATH.

## 2. Get the code

Use a short folder (long `node_modules` paths can exceed Windows' path limit):

```powershell
git clone https://github.com/THYCHANTHA/Mekong-RiceTwin.git C:\dev\Mekong-RiceTwin
cd C:\dev\Mekong-RiceTwin
git checkout wip/day10-g9-calibration-foundation
```

## 3. Check the computer

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\check-setup.ps1 -Online
```

It changes nothing. It checks Windows, PowerShell, Git, Python 3.12 (64-bit), Node.js 24.11+, free disk space, the folder's path length, Windows long-path
support, Smart App Control, the ports 8000 and 5173, `RICETWIN_*` variables, what is already installed, and (with `-Online`) that the package servers can be
reached. Each problem comes with the fix. Continue when it prints `READY` (warnings are allowed).

## 4. Install and start (one command)

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\start-demo.ps1 -Install
```

It creates `backend\.venv` from `backend\requirements.lock`, installs the frontend packages from `frontend\package-lock.json` (`npm ci`), starts the API and the
web app, waits until both answer and opens the guided tour. Stop with `powershell -NoProfile -ExecutionPolicy Bypass -File scripts\stop-demo.ps1`.
Presenting? Add `-Present 5` or `-Present 10` for presenter mode. All options: `docs/evidence/day17/STARTUP.md`.

## 5. Check that it really works

* In the browser: the Overview shows "Season loaded"; on the 3D farm, choose "Local scientific simulation" and press Run: the status line says
  `LOCAL SCIENTIFIC`.
* Optional, the tests (Chromium for the browser tests: `cd frontend; npx playwright install chromium`):

```powershell
cd backend;  .\.venv\Scripts\python.exe -m pytest -q;  cd ..        # expect 7xx passed, 1 deselected (the live NASA test)
cd frontend; npm run typecheck; npm test; npm run build; cd ..
```

## 6. Known differences between computers

| Symptom | Cause | Fix |
|---|---|---|
| `the backend packages cannot be imported` mentioning a DLL or "blocked by your organization" | Smart App Control / Application Control blocked an unsigned native package (seen on the development machine with pandas 3.x, which is why pandas is pinned to 2.3.3) | see README > Installation; report the package name |
| The first Playwright run hangs or Chromium will not start | Windows checks a newly downloaded Chromium the first time | run it again; on a managed computer ask for the binary to be allowed |
| `npm ci` path errors | the repository folder is deep | clone into a short folder (step 2) or enable long paths (administrator) |
| `port 8000 is already in use` | another program | `-ApiPort 8100 -WebPort 5200` |
| `the local scientific simulation is NOT available` | engine or frozen weather missing, or `RICETWIN_DISABLE_LOCAL_SCIENTIFIC` / `RICETWIN_DEPLOYMENT_MODE=server` is set | read the reason printed; clear the variable |
| Engine runs answer `LOCAL_ONLY` with reason `TOKEN_REQUIRED` when you call the API directly | the demo starts the API with a per-run access token (Day 18) and only the web app's proxy adds it | use the web app, or start the API by hand without `RICETWIN_ACCESS_TOKEN` |
| The NIS source-register check of `scripts\test-all.ps1` fails | the NIS originals are not in the repository (no licence) | expected; README > Installation explains how to restore them |

## 7. Report back

Please send the output of `scripts\check-setup.ps1 -Json setup.json` (the report replaces your user folder with `%USERPROFILE%` and does not contain the
computer name) together with any error message. That is the evidence still missing for the release checklist's "second machine" item.
