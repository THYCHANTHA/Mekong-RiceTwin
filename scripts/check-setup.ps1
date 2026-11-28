<#
.SYNOPSIS
  Checks whether this Windows computer is ready to install and run Mekong RiceTwin, and says how to fix what is missing. Changes nothing.
.DESCRIPTION
  Run it first on a new machine (Day 18, second-machine readiness):
      powershell -NoProfile -ExecutionPolicy Bypass -File scripts\check-setup.ps1 [-Online] [-Json report.json]
  Checks: Windows and PowerShell; Git; Python 3.12 (64-bit) through the py launcher or PATH; Node.js 24.11+ and npm; free disk space; the length of the
  repository path (deep node_modules paths); Windows long-path support; Smart App Control / Application Control (it blocked native packages on the
  development machine); the default ports 8000 and 5173; RICETWIN_* variables that change behaviour; what is already installed (backend\.venv,
  frontend\node_modules, Playwright's Chromium). -Online also checks that pypi.org, files.pythonhosted.org and registry.npmjs.org can be reached.
  Exit code 1 if any check FAILs (a WARN does not fail). Works in Windows PowerShell 5.1 and PowerShell 7.
#>
[CmdletBinding()]
param([switch]$Online, [string]$Json)
$ErrorActionPreference = 'Continue'
$root = Split-Path -Parent $PSScriptRoot
$results = New-Object System.Collections.Generic.List[object]
function Add-Check([string]$name, [string]$status, [string]$detail, [string]$fix) {
    if ($env:USERPROFILE) { $detail = $detail.Replace($env:USERPROFILE, '%USERPROFILE%') }   # keep personal paths out of shared reports
    $results.Add([pscustomobject]@{ check = $name; status = $status; detail = $detail; fix = $fix })
}
function Get-Version([string]$exe, [string[]]$arguments) {
    try { return ((& $exe @arguments 2>&1) | Out-String).Trim() } catch { return $null }
}

# --- Windows and PowerShell -------------------------------------------------------------------------------------------------------------------------------
$os = [System.Environment]::OSVersion.Version
if ($env:OS -ne 'Windows_NT') { Add-Check 'Windows' 'FAIL' "not Windows ($env:OS)" 'the scripts and tests are written for Windows 10/11; Linux and macOS are untested' }
elseif ($os.Major -lt 10) { Add-Check 'Windows' 'FAIL' "Windows $os" 'Windows 10 or 11 is required' }
else { Add-Check 'Windows' 'PASS' "Windows $os (build $($os.Build))" '' }
Add-Check 'PowerShell' 'PASS' "PowerShell $($PSVersionTable.PSVersion) ($($PSVersionTable.PSEdition))" ''

# --- Git --------------------------------------------------------------------------------------------------------------------------------------------------
$git = Get-Version 'git' @('--version')
if ($git -match 'git version') {
    Add-Check 'Git' 'PASS' $git ''
    $inside = Get-Version 'git' @('-C', $root, 'rev-parse', '--is-inside-work-tree')
    if ($inside -eq 'true') { Add-Check 'Repository' 'PASS' "$root (branch $(Get-Version 'git' @('-C', $root, 'rev-parse', '--abbrev-ref', 'HEAD')))" '' }
    else { Add-Check 'Repository' 'WARN' "$root is not a git working copy" 'clone the repository with git so updates and the evidence hashes work' }
} else { Add-Check 'Git' 'FAIL' 'git not found' 'install Git for Windows from https://git-scm.com/download/win' }

# --- Python 3.12 ------------------------------------------------------------------------------------------------------------------------------------------
$pyCmd = $null; $pyArgs = @()
if (Get-Command py -ErrorAction SilentlyContinue) {
    $v = Get-Version 'py' @('-3.12', '-c', "import sys, struct; print('%d.%d.%d %d' % (sys.version_info[:3] + (struct.calcsize('P') * 8,)))")
    if ($v -match '^3\.12\.\d+ \d+$') { $pyCmd = 'py'; $pyArgs = @('-3.12') }
}
if (-not $pyCmd -and (Get-Command python -ErrorAction SilentlyContinue)) {
    $v = Get-Version 'python' @('-c', "import sys, struct; print('%d.%d.%d %d' % (sys.version_info[:3] + (struct.calcsize('P') * 8,)))")
    if ($v -match '^3\.12\.\d+ \d+$') { $pyCmd = 'python' }
}
if ($pyCmd) {
    $parts = $v.Split(' ')
    if ($parts[1] -ne '64') { Add-Check 'Python 3.12' 'FAIL' "Python $($parts[0]) is $($parts[1])-bit" 'install the 64-bit Python 3.12 from https://www.python.org/downloads/windows/' }
    else { Add-Check 'Python 3.12' 'PASS' "Python $($parts[0]) 64-bit via '$pyCmd $($pyArgs -join ' ')'" '' }
} else {
    $any = Get-Version 'python' @('--version')
    Add-Check 'Python 3.12' 'FAIL' "no Python 3.12 found (python on PATH: $any)" 'install Python 3.12 (64-bit) from https://www.python.org/downloads/windows/ (tick "py launcher"); the lock file is built for 3.12 and other versions are refused'
}

# --- Node.js ----------------------------------------------------------------------------------------------------------------------------------------------
$node = Get-Version 'node' @('--version')
if ($node -match '^v(\d+\.\d+\.\d+)') {
    if ([version]$Matches[1] -ge [version]'24.11.0') { Add-Check 'Node.js' 'PASS' "Node.js $node, npm $(Get-Version 'npm.cmd' @('--version'))" '' }
    else { Add-Check 'Node.js' 'FAIL' "Node.js $node is older than 24.11" 'install Node.js 24 LTS (24.11 or later) from https://nodejs.org/' }
} else { Add-Check 'Node.js' 'FAIL' 'node not found' 'install Node.js 24 LTS (24.11 or later) from https://nodejs.org/ and open a new PowerShell window' }

# --- disk, paths ------------------------------------------------------------------------------------------------------------------------------------------
$drive = (Get-Item $root).PSDrive
$freeGb = [math]::Round($drive.Free / 1GB, 1)
if ($freeGb -lt 3) { Add-Check 'Free disk space' 'FAIL' "$freeGb GB free on ${drive}:" 'about 2 GB are needed (backend\.venv, frontend\node_modules, Playwright Chromium); free some space' }
else { Add-Check 'Free disk space' 'PASS' "$freeGb GB free on ${drive}:" '' }
$len = $root.Length
if ($len -gt 80) { Add-Check 'Repository path length' 'WARN' "$len characters ($root)" 'clone into a short folder such as C:\dev\Mekong-RiceTwin: some node_modules paths are long' }
else { Add-Check 'Repository path length' 'PASS' "$len characters" '' }
$longPaths = $null
try { $longPaths = (Get-ItemProperty 'HKLM:\SYSTEM\CurrentControlSet\Control\FileSystem' -Name LongPathsEnabled -ErrorAction Stop).LongPathsEnabled } catch { }
if ($longPaths -eq 1) { Add-Check 'Windows long paths' 'PASS' 'LongPathsEnabled = 1' '' }
else { Add-Check 'Windows long paths' 'WARN' 'LongPathsEnabled is off' 'usually fine with a short repository path; if npm ci reports path errors, enable long paths (administrator) or use a shorter folder' }

# --- Smart App Control / Application Control ---------------------------------------------------------------------------------------------------------
$sac = $null
try { $sac = (Get-ItemProperty 'HKLM:\SYSTEM\CurrentControlSet\Control\CI\Policy' -Name VerifiedAndReputablePolicyState -ErrorAction Stop).VerifiedAndReputablePolicyState } catch { }
switch ($sac) {
    1 { Add-Check 'Smart App Control' 'WARN' 'ON (enforcing)' 'it can block unsigned native packages (on the development machine: pandas 3.x, two fontTools extensions, a freshly downloaded Chromium). If start-demo reports an import error, see README > Installation' }
    2 { Add-Check 'Smart App Control' 'WARN' 'evaluation mode' 'Windows may switch it on later; see README > Installation if native packages are blocked' }
    0 { Add-Check 'Smart App Control' 'PASS' 'off' '' }
    default { Add-Check 'Smart App Control' 'PASS' 'not reported (older Windows or managed policy)' '' }
}

# --- ports and environment --------------------------------------------------------------------------------------------------------------------------------
foreach ($p in 8000, 5173) {
    $l = $null
    try { $l = Get-NetTCPConnection -LocalPort $p -State Listen -ErrorAction Stop | Select-Object -First 1 } catch { }
    if ($l) { Add-Check "Port $p" 'WARN' "in use by process $($l.OwningProcess) ($((Get-Process -Id $l.OwningProcess -ErrorAction SilentlyContinue).ProcessName))" "stop it, or start the demo with -ApiPort / -WebPort" }
    else { Add-Check "Port $p" 'PASS' 'free' '' }
}
$vars = Get-ChildItem Env: | Where-Object { $_.Name -like 'RICETWIN_*' }
if ($vars) { Add-Check 'RICETWIN_* variables' 'WARN' (($vars | ForEach-Object { $_.Name }) -join ', ') 'these change the behaviour of the app or the tests (.env.example); clear them unless you set them on purpose' }
else { Add-Check 'RICETWIN_* variables' 'PASS' 'none set' '' }

# --- what is already installed ------------------------------------------------------------------------------------------------------------------------
$venvPy = Join-Path $root 'backend\.venv\Scripts\python.exe'
if (Test-Path $venvPy) { Add-Check 'backend\.venv' 'PASS' "present (Python $(Get-Version $venvPy @('-c', 'import platform; print(platform.python_version())')))" '' }
else { Add-Check 'backend\.venv' 'WARN' 'not created yet' 'scripts\start-demo.ps1 -Install creates it from backend\requirements.lock' }
if (Test-Path (Join-Path $root 'frontend\node_modules\vite\bin\vite.js')) { Add-Check 'frontend\node_modules' 'PASS' 'present' '' }
else { Add-Check 'frontend\node_modules' 'WARN' 'not installed yet' 'scripts\start-demo.ps1 -Install runs npm ci' }
$pwDir = Join-Path $env:LOCALAPPDATA 'ms-playwright'
if (Get-ChildItem $pwDir -Directory -Filter 'chromium-*' -ErrorAction SilentlyContinue) { Add-Check 'Playwright Chromium (tests only)' 'PASS' "present in $pwDir" '' }
else { Add-Check 'Playwright Chromium (tests only)' 'WARN' 'not installed' 'only needed for the browser tests: cd frontend; npx playwright install chromium' }

# --- network (optional) ---------------------------------------------------------------------------------------------------------------------------------
if ($Online) {
    foreach ($h in 'https://pypi.org/simple/', 'https://files.pythonhosted.org/', 'https://registry.npmjs.org/') {
        try { $r = Invoke-WebRequest -Uri $h -Method Head -UseBasicParsing -TimeoutSec 10; Add-Check "Reach $h" 'PASS' "HTTP $($r.StatusCode)" '' }
        catch {
            # any HTTP answer (even 404 at a CDN root) proves the host is reachable; only a failed connection is a problem
            if ($_.Exception.Response) { Add-Check "Reach $h" 'PASS' "reachable (HTTP $([int]$_.Exception.Response.StatusCode))" ''; continue }
            Add-Check "Reach $h" 'FAIL' $_.Exception.Message 'packages are downloaded from here during -Install; check the network or proxy settings (pip: PIP_INDEX_URL / proxy; npm: npm config set proxy)' }
    }
}

# --- report -----------------------------------------------------------------------------------------------------------------------------------------------
foreach ($r in $results) {
    $color = 'Green'; if ($r.status -eq 'WARN') { $color = 'Yellow' } elseif ($r.status -eq 'FAIL') { $color = 'Red' }
    Write-Host ("[{0}] {1}: {2}" -f $r.status, $r.check, $r.detail) -ForegroundColor $color
    if ($r.fix -and $r.status -ne 'PASS') { Write-Host "       fix: $($r.fix)" }
}
$fails = @($results | Where-Object { $_.status -eq 'FAIL' }).Count
$warns = @($results | Where-Object { $_.status -eq 'WARN' }).Count
Write-Host ""
if ($fails -eq 0) { Write-Host "READY: $($results.Count) checks, $warns warning(s). Next: powershell -NoProfile -ExecutionPolicy Bypass -File scripts\start-demo.ps1 -Install" -ForegroundColor Green }
else { Write-Host "NOT READY: $fails check(s) failed, $warns warning(s). Fix the FAIL lines above and run this again." -ForegroundColor Red }
if ($Json) {
    [pscustomobject]@{ checkedAt = (Get-Date).ToString('s'); computer = 'redacted'; ready = ($fails -eq 0); checks = $results } | ConvertTo-Json -Depth 4 | Set-Content -Path $Json -Encoding UTF8
}
if ($fails -eq 0) { exit 0 } else { exit 1 }
