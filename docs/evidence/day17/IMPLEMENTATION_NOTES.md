# Day 17 implementation notes

## Start script
* **Handle inheritance (found and fixed on Day 17).** The first version used `Start-Process -RedirectStandardOutput`. It started and checked everything,
  but a caller that read the script's output through a pipe (here: the agent's shell; equally CI or an IDE task) never got control back: the server
  processes inherited the pipe handle, so the pipe stayed open until the servers stopped (confirmed: the caller returned the moment `stop-demo.ps1` ran).
  The services are now started through the Windows shell (`cmd.exe` with `UseShellExecute`), which does not pass handles on; output goes to the log files
  by `cmd` redirection. After the fix, the script returned 4.7 s after the start (all readiness checks done). The process recorded is the `cmd.exe` wrapper;
  `taskkill /T` stops it with the server.
* **Vite proxy port**: `frontend/vite.config.ts` reads `RICETWIN_API_PORT`; the script sets it only around the web-app start and restores the previous value.
* **Python 3.12 check**: the venv's version is checked (not only its existence), and the API is imported once (`ricetwin.api.app`, AquaCrop-OSPy) before
  anything starts, so a broken environment is reported before a server fails in the background. The import takes under a second.
* **Windows PowerShell 5.1 compatibility**: no `??`, ternary or `&&`; `Invoke-WebRequest -UseBasicParsing`; the files are ASCII-only (5.1 reads files without
  a byte-order mark in the ANSI code page). Git converts `*.ps1` to CRLF (existing `.gitattributes`).
* **Readiness** means more than an open port: the API health check, the page, the `/api` forwarding through the web app (the path the browser uses) and the
  data-source list (crop model available or not, with the reason).

## Guided tour
* **Where the step lives**: in the address (`tour=<n>`). The four views are separate pages (`<a href>` navigation, Day 16 lazy views), so a step on another view
  is opened with a normal navigation; within a view, `history.replaceState` updates the address without reloading.
* **Targets**: every target is a `data-testid` that the application already rendered for its tests; no element was added for the tour. A unit test reads all
  application source files (`import.meta.glob(..., { query: '?raw' })`) and fails if a tour target or action control is not rendered by any component.
* **Actions** set values the way a browser does (native value setter, then `change` / `input` events) so React's `onChange` runs, and wait 60 ms between
  controls so a Run button reads the state that the previous change set. Each control must exist and be enabled (waited for up to 120 s, for example while
  the previous run is still loading).
* **Highlight**: a CSS class on the real element (outline + soft shadow), re-applied if the element is replaced (React re-renders after a run), removed on
  step change and exit. Tall panels scroll to their top, smaller ones to the middle; the card moves to the side of the screen away from the target.
* **No numbers in the tour**: a unit test fails if any step text contains a value with a result unit (t/ha, kg/m3, USD).
* **Bundle**: the first version put the tour into the shared entry chunk (243.97 kB, Day 16: 225.5 kB), so every page paid about 18 kB for a tour few visits open. The address helpers now live in `tour/tourAddress.ts` and `App.tsx` lazy-loads the tour only when `tour=<n>` is in the address: entry chunk 226.55 kB, tour chunk 17.69 kB (commit `081e1c4`). The tour loads no three.js.

## Fresh clone
* Cloned from the local repository (`git clone --branch wip/day10-g9-calibration-foundation D:\Mekong-RiceTwin D:\rt-fresh`), because the new commits are not
  pushed. `PIP_NO_CACHE_DIR=1` and an empty `npm_config_cache` forced every package to be downloaded. Shared on this machine and therefore NOT re-tested:
  the Python 3.12 and Node.js installations, and Playwright's browser download (`%LOCALAPPDATA%\ms-playwright`).
* The fresh-clone browser check (`fresh_clone/fresh_clone_checks.json`) ran Playwright from the main repository's `node_modules` against the clone's server.
