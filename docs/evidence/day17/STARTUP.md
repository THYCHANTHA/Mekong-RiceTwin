# Starting and stopping the demo (Windows PowerShell)

Requirements: Windows 10/11, **Python 3.12** (64-bit; the `py` launcher or `python` on PATH), **Node.js 24.11+**, Git. Run the commands from the repository root.
Both Windows PowerShell 5.1 (`powershell`) and PowerShell 7 (`pwsh`) work.

## Start

```powershell
# first time on a machine: also installs the backend and frontend packages from the lock files (a few minutes, downloads packages)
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\start-demo.ps1 -Install

# every later time
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\start-demo.ps1
```

What it does, in order:
1. **Checks the tools**: Node.js version; `backend\.venv` exists, uses Python 3.12 and can import the API (FastAPI, uvicorn, AquaCrop-OSPy, the app);
   `frontend\node_modules` is installed. With `-Install`, a missing `backend\.venv` is created with Python 3.12 and filled from `backend\requirements.lock`, and
   missing frontend packages are installed with `npm ci` (from `frontend\package-lock.json`). Without `-Install`, it stops and says which command to run.
2. **Checks the ports** (default 8000 for the API, 5173 for the web app). If one is in use, it names the process and starts nothing. If a demo it started earlier
   is still running, it says so and points to the stop command.
3. **Starts** the API (`uvicorn`, 127.0.0.1 only) and the web app (Vite development server, or with `-Production` the production build served by `vite preview`)
   as hidden background processes. Their output goes to `.demo\api.log`, `.demo\api.err.log`, `.demo\web.log`, `.demo\web.err.log` (git-ignored).
4. **Waits until the application is really ready**: the API health check, the web page, the web app's `/api` forwarding to the API, and the list of data
   sources (it warns if the crop model is not available). If a process exits or 120 s pass (`-TimeoutSeconds`), it prints the end of the log, stops what it
   started and exits with code 1.
5. **Opens the guided tour** in the default browser (`/?view=overview&tour=0`), and prints the addresses of the four views.

Options:

| Option | Effect |
|---|---|
| `-Install` | create missing environments from the lock files |
| `-Production` | `npm run build`, then serve the production build (`vite preview`) |
| `-ApiPort 8100 -WebPort 5200` | other ports (the web app forwards `/api` to the chosen API port) |
| `-NoBrowser` | do not open a browser |
| `-NoTour` | open the Overview without the tour |
| `-Wait` | stay in the window; Ctrl+C stops both services |
| `-TimeoutSeconds 180` | wait longer for a slow machine |

## Stop

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\stop-demo.ps1
```

It stops the two processes recorded in `.demo\demo.json` (with their child processes), but only if each process still has the recorded start time, so a
process number reused by another program is never touched. Logs stay in `.demo\`.

## If something goes wrong

| Message | Meaning | What to do |
|---|---|---|
| `Node.js ... is too old` / `was not found` | Node.js missing or older than 24.11 | install Node.js 24.11+ and open a new window |
| `backend\.venv does not exist` | first run | add `-Install` |
| `the backend packages cannot be imported` | an incomplete environment, or Windows Application Control blocked a native package | `backend\.venv\Scripts\python.exe -m pip install -r backend\requirements.lock`; see README > Installation |
| `port 8000 is already in use by process N (name)` | another server is running | stop it, or use `-ApiPort` / `-WebPort` |
| `a demo started at ... is still running` | the previous demo was not stopped | open the printed address, or run the stop command |
| `the API process exited ...` / `did not answer within ...` | start-up failure | read the log lines printed below the message; all logs are in `.demo\` |
| `WARNING: the local scientific simulation is NOT available` | the crop model or the frozen weather could not be loaded, or `RICETWIN_DISABLE_LOCAL_SCIENTIFIC=1` is set | only the synthetic demonstration works; the reason is printed |

## Starting by hand (unchanged)

The two-terminal commands in the README (`uvicorn ...` in `backend`, `npm run dev` in `frontend`) still work and are what the script runs.
