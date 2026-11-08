<#
.SYNOPSIS
  Runs every required check for Mekong RiceTwin (Day 2 / gate G1) and exits non-zero if ANY step fails.
.DESCRIPTION
  Steps (all are always attempted so one failure does not hide another):
    1. Backend: pytest
    2. Backend: pip check
    3. Backend: python compileall
    4. Backend: requirements.lock matches the installed environment
    5. Frontend: TypeScript typecheck
    6. Frontend: Vitest unit tests
    7. Frontend: production build
    8. Playwright E2E (chromium-swiftshader + chromium-gpu projects)
  Nothing is skipped silently: a missing prerequisite is reported as a FAILED step.
.EXAMPLE
  powershell -NoProfile -ExecutionPolicy Bypass -File scripts\test-all.ps1
#>
$ErrorActionPreference = 'Continue'
$root     = Split-Path -Parent $PSScriptRoot
$backend  = Join-Path $root 'backend'
$frontend = Join-Path $root 'frontend'
$py       = Join-Path $backend '.venv\Scripts\python.exe'
$results  = [System.Collections.Generic.List[object]]::new()

function Invoke-Step {
    param([string]$Name, [string]$WorkDir, [scriptblock]$Action)
    Write-Host ""
    Write-Host "=== STEP: $Name ===" -ForegroundColor Cyan
    $sw = [System.Diagnostics.Stopwatch]::StartNew()
    $code = 1
    try {
        Push-Location $WorkDir
        $global:LASTEXITCODE = 0
        & $Action
        $code = $LASTEXITCODE
        if ($null -eq $code) { $code = 0 }
    } catch {
        Write-Host "EXCEPTION: $($_.Exception.Message)" -ForegroundColor Red
        $code = 1
    } finally {
        Pop-Location
    }
    $sw.Stop()
    $status = if ($code -eq 0) { 'PASS' } else { 'FAIL' }
    $results.Add([pscustomobject]@{ Step = $Name; Status = $status; ExitCode = $code; Seconds = [math]::Round($sw.Elapsed.TotalSeconds, 1) })
}

# --- prerequisites: fail loudly, never skip ---
if (-not (Test-Path $py)) {
    Write-Host "Missing backend venv: $py" -ForegroundColor Red
    Write-Host "Create it: cd backend; python -m venv .venv; .\.venv\Scripts\python.exe -m pip install -r requirements.lock" -ForegroundColor Red
}
if (-not (Test-Path (Join-Path $frontend 'node_modules'))) {
    Write-Host "Missing frontend/node_modules. Run: cd frontend; npm ci" -ForegroundColor Red
}

Invoke-Step 'backend: pytest'          $backend { & $py -m pytest -q }
Invoke-Step 'backend: pip check'       $backend { & $py -m pip check }
Invoke-Step 'backend: compileall'      $backend { & $py -m compileall -q src tests }
Invoke-Step 'backend: lock matches env' $backend {
    $installed = (& $py -m pip freeze --exclude-editable) | ForEach-Object { $_.Trim().ToLowerInvariant() } | Where-Object { $_ } | Sort-Object
    $locked    = Get-Content 'requirements.lock' | ForEach-Object { $_.Trim().ToLowerInvariant() } | Where-Object { $_ } | Sort-Object
    $diff = Compare-Object $installed $locked
    if ($diff) { $diff | Format-Table | Out-String | Write-Host; $global:LASTEXITCODE = 1 } else { Write-Host 'requirements.lock matches installed packages'; $global:LASTEXITCODE = 0 }
}
Invoke-Step 'frontend: typecheck'      $frontend { npm run typecheck }
Invoke-Step 'frontend: vitest'         $frontend { npm test }
Invoke-Step 'frontend: production build' $frontend { npm run build }
Invoke-Step 'e2e: playwright'          $frontend { npx playwright test }

Write-Host ""
Write-Host "=================== SUMMARY ===================" -ForegroundColor Cyan
$results | Format-Table -AutoSize | Out-String | Write-Host
$failed = @($results | Where-Object { $_.Status -ne 'PASS' })
if ($failed.Count -gt 0) {
    Write-Host "RESULT: FAIL ($($failed.Count) of $($results.Count) steps failed)" -ForegroundColor Red
    exit 1
}
Write-Host "RESULT: PASS (all $($results.Count) steps)" -ForegroundColor Green
exit 0
