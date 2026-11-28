<#
.SYNOPSIS
  Starts the Mekong RiceTwin demo with one command: checks the tools, starts the API and the web app, waits until both really answer, opens the browser.
.DESCRIPTION
  1. Checks Python 3.12 in backend\.venv (with the API's packages importable), Node.js 24.11+ and the frontend packages; -Install sets up what is missing
     from the lock files (requirements.lock, package-lock.json).
  2. Refuses to start if a port is already taken (it names the process), so an old server can never be mistaken for the new one.
  3. Starts the FastAPI backend (uvicorn, 127.0.0.1 only) and the Vite web app as background processes; their output goes to .demo\*.log.
  4. Waits until the API health check, the web page, the web app's /api proxy and the list of data sources answer. If a process exits or the
     timeout passes, it stops what it started and prints the end of the log.
  5. Opens the guided tour in the default browser (or the plain Overview with -NoTour, or nothing with -NoBrowser).
  Stop everything with:  powershell -NoProfile -ExecutionPolicy Bypass -File scripts\stop-demo.ps1
  Works in Windows PowerShell 5.1 and PowerShell 7. Nothing is deployed and nothing listens on other machines' network interfaces.
.PARAMETER Install
  Create backend\.venv from requirements.lock and run `npm ci` when they are missing (needs Python 3.12 and Node.js; downloads packages).
.PARAMETER Production
  Build the web app (`npm run build`) and serve the production build with `vite preview` instead of the development server.
.PARAMETER Present
  Open presenter mode instead of the guided tour: 5 (5-minute demonstration) or 10 (10-minute presentation), with speaker notes and a timer.
.PARAMETER Wait
  Stay in this window; Ctrl+C stops both services.
.EXAMPLE
  powershell -NoProfile -ExecutionPolicy Bypass -File scripts\start-demo.ps1
.EXAMPLE
  powershell -NoProfile -ExecutionPolicy Bypass -File scripts\start-demo.ps1 -Install -Production -ApiPort 8100 -WebPort 5200
#>
[CmdletBinding()]
param(
    [int]$ApiPort = 8000,
    [int]$WebPort = 5173,
    [switch]$Install,
    [switch]$Production,
    [switch]$NoBrowser,
    [switch]$NoTour,
    [ValidateSet('', '5', '10')][string]$Present = '',
    [switch]$Wait,
    [int]$TimeoutSeconds = 120
)
$ErrorActionPreference = 'Stop'
$root     = Split-Path -Parent $PSScriptRoot
$backend  = Join-Path $root 'backend'
$frontend = Join-Path $root 'frontend'
$venvPy   = Join-Path $backend '.venv\Scripts\python.exe'
$demoDir  = Join-Path $root '.demo'
$stateFile = Join-Path $demoDir 'demo.json'
$stopCmd  = 'powershell -NoProfile -ExecutionPolicy Bypass -File scripts\stop-demo.ps1'

function Say([string]$msg) { Write-Host "[demo] $msg" }
function Fail([string]$msg, [string]$hint) {
    Write-Host ""
    Write-Host "[demo] FAILED: $msg" -ForegroundColor Red
    if ($hint) { Write-Host "[demo] What to do: $hint" -ForegroundColor Yellow }
    exit 1
}
function Get-Listener([int]$port) {
    try { Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction Stop | Select-Object -First 1 } catch { $null }
}
function Test-Url([string]$url) {
    try { $r = Invoke-WebRequest -Uri $url -UseBasicParsing -TimeoutSec 5; return $r.StatusCode -eq 200 } catch { return $false }
}
function Show-LogTail([string]$path) {
    if (Test-Path $path) {
        Write-Host "----- last lines of $path -----" -ForegroundColor DarkGray
        Get-Content $path -Tail 25 | ForEach-Object { Write-Host "  $_" }
        Write-Host "--------------------------------" -ForegroundColor DarkGray
    }
}
function Stop-Tree([int]$processId) {
    if (Get-Process -Id $processId -ErrorAction SilentlyContinue) { & taskkill.exe /PID $processId /T /F 2>&1 | Out-Null }
}
# Starts a hidden background process whose output goes to log files. It is started through the Windows shell (cmd.exe, UseShellExecute), so it does NOT
# inherit this window's handles: a caller that reads this script's output through a pipe (CI, an IDE, a test runner) is not kept waiting for the servers.
# The returned process is cmd.exe; it lives as long as the server, and Stop-Tree stops both.
function Start-Hidden([string]$exe, [string[]]$arguments, [string]$workDir, [string]$out, [string]$err) {
    $quoted = ($arguments | ForEach-Object { if ($_ -match '[\s"]') { '"' + $_ + '"' } else { $_ } }) -join ' '
    $psi = New-Object System.Diagnostics.ProcessStartInfo
    $psi.FileName = $env:ComSpec
    $psi.Arguments = '/d /s /c ""' + $exe + '" ' + $quoted + ' 1>"' + $out + '" 2>"' + $err + '""'
    $psi.WorkingDirectory = $workDir
    $psi.UseShellExecute = $true
    $psi.WindowStyle = [System.Diagnostics.ProcessWindowStyle]::Hidden
    $p = [System.Diagnostics.Process]::Start($psi)
    $null = $p.Handle   # keeps the handle so ExitCode is available if the process exits
    return $p
}

Say "Mekong RiceTwin demo - repository $root"

# --- 0. an earlier demo that is still running -----------------------------------------------------------------------------------------------
if (Test-Path $stateFile) {
    $old = Get-Content $stateFile -Raw | ConvertFrom-Json
    $alive = @($old.processes | Where-Object { Get-Process -Id $_.pid -ErrorAction SilentlyContinue })
    if ($alive.Count -gt 0) {
        Fail "a demo started at $($old.started) is still running (web app $($old.webUrl))." "open $($old.webUrl), or stop it first with:  $stopCmd"
    }
    Remove-Item $stateFile
}

# --- 1. tools and dependencies --------------------------------------------------------------------------------------------------------------
Say "Checking the tools..."
$node = Get-Command node -ErrorAction SilentlyContinue
if (-not $node) { Fail "Node.js was not found." "install Node.js 24.11 or later from https://nodejs.org/ and open a new PowerShell window." }
$nodeVersion = (& node --version).Trim().TrimStart('v')
if ([version]$nodeVersion -lt [version]'24.11.0') { Fail "Node.js $nodeVersion is too old." "install Node.js 24.11 or later (tested: 24.11.1)." }
Say "  Node.js $nodeVersion"

if (-not (Test-Path $venvPy)) {
    if (-not $Install) { Fail "the backend environment backend\.venv does not exist." "run this command again with -Install (creates it from backend\requirements.lock), or follow README > Installation." }
    $py = $null
    if (Get-Command py -ErrorAction SilentlyContinue) { $py = @('py', '-3.12') }
    elseif (Get-Command python -ErrorAction SilentlyContinue) { $py = @('python') }
    if (-not $py) { Fail "Python was not found." "install Python 3.12 (64-bit) from https://www.python.org/ and open a new PowerShell window." }
    $pyArgs = @(); if ($py.Count -gt 1) { $pyArgs = $py[1..($py.Count - 1)] }
    $sysVersion = (& $py[0] @pyArgs -c "import sys; print('%d.%d' % sys.version_info[:2])" 2>&1 | Out-String).Trim()
    if ($sysVersion -ne '3.12') { Fail "Python 3.12 is required, found '$sysVersion'." "install Python 3.12 (64-bit); the lock file is tested with 3.12.5." }
    Say "Creating backend\.venv with Python $sysVersion and installing backend\requirements.lock (a few minutes)..."
    & $py[0] @pyArgs -m venv (Join-Path $backend '.venv')
    if ($LASTEXITCODE -ne 0) { Fail "could not create the virtual environment." "" }
    & $venvPy -m pip install --disable-pip-version-check -q -r (Join-Path $backend 'requirements.lock')
    if ($LASTEXITCODE -ne 0) { Fail "pip could not install backend\requirements.lock." "read the pip messages above; on Windows, Application Control can block some native packages (README > Installation)." }
}
$pyVersion = (& $venvPy -c "import sys; print('%d.%d.%d' % sys.version_info[:3])" 2>&1 | Out-String).Trim()
if (-not $pyVersion.StartsWith('3.12.')) { Fail "backend\.venv uses Python '$pyVersion'; 3.12 is required." "delete backend\.venv yourself and run this command again with -Install." }
Push-Location $backend
try {
    $importCheck = & $venvPy -c "import sys; sys.path.insert(0, 'src'); import fastapi, uvicorn, aquacrop, ricetwin.api.app; print('ok')" 2>&1 | Out-String
} finally { Pop-Location }
if ($importCheck.Trim() -notmatch 'ok$') {
    Write-Host $importCheck
    Fail "the backend packages cannot be imported (see the Python message above)." "run:  backend\.venv\Scripts\python.exe -m pip install -r backend\requirements.lock"
}
Say "  Python $pyVersion with the API's packages"

$vite = Join-Path $frontend 'node_modules\vite\bin\vite.js'
if (-not (Test-Path $vite)) {
    if (-not $Install) { Fail "the frontend packages are not installed (frontend\node_modules)." "run this command again with -Install (runs npm ci), or:  cd frontend; npm ci" }
    Say "Installing the frontend packages from package-lock.json (npm ci)..."
    Push-Location $frontend
    try { & npm ci --no-audit --no-fund } finally { Pop-Location }
    if ($LASTEXITCODE -ne 0 -or -not (Test-Path $vite)) { Fail "npm ci failed." "read the npm messages above." }
}
Say "  frontend packages present"

# --- 2. ports ------------------------------------------------------------------------------------------------------------------------------
foreach ($p in @($ApiPort, $WebPort)) {
    $l = Get-Listener $p
    if ($l) {
        $owner = Get-Process -Id $l.OwningProcess -ErrorAction SilentlyContinue
        Fail "port $p is already in use by process $($l.OwningProcess) ($($owner.ProcessName))." "stop that program, or choose other ports:  -ApiPort 8100 -WebPort 5200"
    }
}

# --- 3. production build (optional) ---------------------------------------------------------------------------------------------------------
if ($Production) {
    Say "Building the production web app (npm run build)..."
    Push-Location $frontend
    try { & npm run build } finally { Pop-Location }
    if ($LASTEXITCODE -ne 0) { Fail "the production build failed." "read the TypeScript / Vite messages above." }
}

# --- 4. start the services ------------------------------------------------------------------------------------------------------------------
New-Item -ItemType Directory -Force -Path $demoDir | Out-Null
$apiOut = Join-Path $demoDir 'api.log';  $apiErr = Join-Path $demoDir 'api.err.log'
$webOut = Join-Path $demoDir 'web.log';  $webErr = Join-Path $demoDir 'web.err.log'
foreach ($f in @($apiOut, $apiErr, $webOut, $webErr)) { if (Test-Path $f) { Remove-Item $f } }

# Day 18: a fresh random access token for this run. The API then serves engine runs only to requests that carry it, and the Vite proxy adds it, so the
# app works in the browser while other programs (or a misconfigured proxy) cannot start engine runs. It is kept only in these two processes' environments.
$rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
$bytes = New-Object byte[] 24
$rng.GetBytes($bytes)
$token = -join ($bytes | ForEach-Object { $_.ToString('x2') })
$previousToken = $env:RICETWIN_ACCESS_TOKEN
$env:RICETWIN_ACCESS_TOKEN = $token
Say "Starting the API on http://127.0.0.1:$ApiPort ..."
$api = Start-Hidden $venvPy (@('-m', 'uvicorn', 'ricetwin.api.app:app', '--app-dir', 'src', '--host', '127.0.0.1', '--port', "$ApiPort")) $backend $apiOut $apiErr

$viteMode = 'dev'; if ($Production) { $viteMode = 'preview' }
$viteArgs = @($vite)
if ($Production) { $viteArgs += 'preview' }
$viteArgs += @('--host', '127.0.0.1', '--port', "$WebPort", '--strictPort')
Say "Starting the web app ($viteMode server) on http://127.0.0.1:$WebPort ..."
$previousApiPort = $env:RICETWIN_API_PORT
$env:RICETWIN_API_PORT = "$ApiPort"   # read by frontend\vite.config.ts for the /api proxy (the new process inherits this environment)
try { $web = Start-Hidden $node.Source $viteArgs $frontend $webOut $webErr } finally { $env:RICETWIN_API_PORT = $previousApiPort; $env:RICETWIN_ACCESS_TOKEN = $previousToken }

$webUrl = "http://127.0.0.1:$WebPort/"
@{
    started = (Get-Date).ToString('s'); apiUrl = "http://127.0.0.1:$ApiPort/"; webUrl = $webUrl; mode = $viteMode
    processes = @(
        @{ name = 'api'; pid = $api.Id; started = $api.StartTime.ToString('o') },
        @{ name = 'web'; pid = $web.Id; started = $web.StartTime.ToString('o') }
    )
    logs = @($apiOut, $apiErr, $webOut, $webErr)
} | ConvertTo-Json -Depth 4 | Set-Content -Path $stateFile -Encoding UTF8

function Abort([string]$msg, [string]$log) {
    Show-LogTail $log
    Stop-Tree $api.Id; Stop-Tree $web.Id
    if (Test-Path $stateFile) { Remove-Item $stateFile }
    Fail $msg "read the log above (all logs are in .demo\). The services that this command started were stopped."
}

# --- 5. wait until the application is really ready ------------------------------------------------------------------------------------------
Say "Waiting for the services (at most $TimeoutSeconds s)..."
$deadline = (Get-Date).AddSeconds($TimeoutSeconds)
$checks = [ordered]@{
    'API health'           = "http://127.0.0.1:$ApiPort/api/health"
    'web page'             = $webUrl
    'web app -> API proxy' = "http://127.0.0.1:$WebPort/api/health"
}
foreach ($name in $checks.Keys) {
    while (-not (Test-Url $checks[$name])) {
        if ($api.HasExited) { Abort "the API process exited (code $($api.ExitCode)) before it was ready." $apiErr }
        if ($web.HasExited) { Abort "the web app process exited (code $($web.ExitCode)) before it was ready." $webErr }
        if ((Get-Date) -gt $deadline) { Abort "'$name' did not answer within $TimeoutSeconds s ($($checks[$name]))." $(if ($name -eq 'API health') { $apiErr } else { $webErr }) }
        Start-Sleep -Milliseconds 500
    }
    Say "  ready: $name"
}
$sources = Invoke-RestMethod -Uri "http://127.0.0.1:$WebPort/api/simulations/sources" -TimeoutSec 10
$sci = $sources.sources | Where-Object { $_.id -eq 'local_scientific' }
if ($sci -and $sci.available) {
    Say "  ready: crop model (local scientific simulation) available"
} else {
    $why = 'not listed'; if ($sci) { $why = $sci.unavailable_reason }
    Write-Host "[demo] WARNING: the local scientific simulation is NOT available ($why). Only the synthetic demonstration will work." -ForegroundColor Yellow
}

# --- 6. open the browser --------------------------------------------------------------------------------------------------------------------
$openUrl = "${webUrl}?view=overview&tour=0"
if ($NoTour) { $openUrl = "${webUrl}?view=overview" }
if ($Present) { $openUrl = "${webUrl}?view=overview&tour=0&script=demo$Present" }   # Day 18: presenter mode (5- or 10-minute script)
Write-Host ""
Write-Host "[demo] Mekong RiceTwin is running." -ForegroundColor Green
Say "  Guided tour : ${webUrl}?view=overview&tour=0"
Say "  Overview    : ${webUrl}?view=overview      3D farm: $webUrl"
Say "  Scenario Lab: ${webUrl}?view=lab           Decision Lab: ${webUrl}?view=decision"
Say "  API         : http://127.0.0.1:$ApiPort/api/health   (logs: .demo\)"
Say "  The crop model is AquaCrop-OSPy, PROVISIONAL and NOT calibrated for Cambodia; results are what-if experiments, not forecasts."
if (-not $NoBrowser) { Start-Process $openUrl }

if ($Wait) {
    Say "Press Ctrl+C to stop both services."
    try {
        while (-not $api.HasExited -and -not $web.HasExited) { Start-Sleep -Seconds 1 }
        Write-Host "[demo] a service exited on its own; stopping the other." -ForegroundColor Yellow
    } finally {
        Stop-Tree $api.Id; Stop-Tree $web.Id
        if (Test-Path $stateFile) { Remove-Item $stateFile }
        Say "Stopped."
    }
} else {
    Say "Stop it with:  $stopCmd"
}
exit 0
