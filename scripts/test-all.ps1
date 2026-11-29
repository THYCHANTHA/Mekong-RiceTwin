<#
.SYNOPSIS
  Runs every required check for Mekong RiceTwin (Day 2 / gate G1) and exits non-zero if ANY step fails.
.DESCRIPTION
  Steps (all are always attempted so one failure does not hide another). Header updated on Day 19 to list the 19 steps the script runs:
    1. backend: pytest (all; network is blocked by tests/conftest.py)
    2. backend: weather pipeline (offline: cache, client, QA, frozen data)
    3. backend: ETo scientific tests (FAO-56 worked examples, unit and degenerate inputs)
    4. backend: crop engine (contract, validation, adapter, site correspondence)
    5. backend: engine scientific (water-balance closure, surface storage, tile drain, PaddyRice vs GDD, scenarios, reference)
    6. backend: synthetic fixture, contract schemas and recorded API test data match their generators (--check)
    7. backend: simulation API (contract, sources, provenance, errors, local-only safety)
    8. backend: scenario laboratory
    9. backend: decision lab
   10. backend: calibration foundation
   11. data: NIS source register vs preserved originals, processed reference data, observation template (--check; needs the NIS originals)
   12. backend: robustness sweep evidence matches a fresh sweep (--check)
   13. backend: pip check
   14. backend: compileall
   15. backend: requirements.lock matches the installed environment
   16. frontend: TypeScript typecheck
   17. frontend: Vitest
   18. frontend: production build
   19. e2e: Playwright (chromium-swiftshader + chromium-gpu projects)
  The version, third-party-notices and secret checks (Day 19) are in CI and scripts/release_check.py, not in this gate.
  Not part of the default run (about 40 s): backend\scripts\mutation_check.py (TEST-4 mutation checks).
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
# The browser tests start their own API on a port of their own, so a dev server left running on 8000 cannot block (or fake) a test run.
$env:RICETWIN_API_PORT = '8765'
# Browser performance records are committed evidence: the gate names the CURRENT day's folder explicitly (tests default to the git-ignored test-results),
# so a gate run can never overwrite an earlier day's evidence. Update this line when a new day's gate is recorded.
$env:RICETWIN_PERF_EVIDENCE_DIR = Join-Path $root 'docs\evidence\day20_realism'   # Day 20 realism upgrade (day20\ keeps the committed G9 gate records; day10 before that)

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

Invoke-Step 'backend: pytest (all)'    $backend { & $py -m pytest -q }
Invoke-Step 'backend: weather pipeline (offline: cache, client, QA, frozen data)' $backend { & $py -m pytest -q tests/unit/test_raw_cache.py tests/unit/test_power_client.py tests/unit/test_weather_qa.py tests/unit/test_pip.py tests/integration }
Invoke-Step 'backend: ETo scientific tests (FAO-56 worked examples + unit/degenerate)' $backend { & $py -m pytest -q tests/scientific tests/unit/test_eto_fao56.py }
Invoke-Step 'backend: crop engine (contract, validation, adapter, site correspondence)' $backend { & $py -m pytest -q tests/unit/test_engine_contract_and_validation.py tests/unit/test_engine_derive_and_balance.py tests/integration/test_engine_ospy_adapter.py }
Invoke-Step 'backend: engine scientific (water-balance closure, surface storage, tile drain, PaddyRice vs GDD, scenarios, reference)' $backend { & $py -m pytest -q tests/scientific/test_engine_water_balance.py tests/scientific/test_engine_surface_storage_and_tile_drain.py tests/scientific/test_engine_crops_scenarios_reference.py }
Invoke-Step 'backend: synthetic fixture, contract schemas and recorded API test data match their generators (--check)' $backend { & $py scripts/generate_synthetic_fixture.py --check; $c1 = $LASTEXITCODE; & $py scripts/export_contract_schema.py --check; $c2 = $LASTEXITCODE; & $py scripts/generate_recorded_result.py --check; $c3 = $LASTEXITCODE; $global:LASTEXITCODE = [int](($c1 -ne 0) -or ($c2 -ne 0) -or ($c3 -ne 0)) }
Invoke-Step 'backend: simulation API (contract, synthetic + scientific sources, provenance, errors, local-only safety)' $backend { & $py -m pytest -q tests/integration/test_simulation_api.py }
Invoke-Step 'backend: scenario laboratory (definitions, metrics, economics, series, orchestration, cache, exports, local-only)' $backend { & $py -m pytest -q tests/unit/test_scenarios_pure.py tests/integration/test_scenario_lab.py }
Invoke-Step 'backend: decision lab (strategy contracts, engine-backed methods, budget, feasibility, selection, Pareto, cache, determinism, exports, local-only)' $backend { & $py -m pytest -q tests/unit/test_decision_pure.py tests/integration/test_decision_lab.py }
Invoke-Step 'backend: calibration foundation (sources, units, rice classification, geography, ingestion, comparability, observation contract, split, metrics, sensitivity)' $backend { & $py -m pytest -q tests/unit/test_calibration_pure.py tests/integration/test_calibration_foundation.py }
Invoke-Step 'data: source register vs preserved originals, processed reference data and blank observation template vs their generators (--check)' $backend { & $py scripts/register_cambodia_sources.py --check; $c1 = $LASTEXITCODE; & $py scripts/ingest_cambodia_agriculture.py --check; $c2 = $LASTEXITCODE; & $py scripts/export_observation_template.py --check; $c3 = $LASTEXITCODE; $global:LASTEXITCODE = [int](($c1 -ne 0) -or ($c2 -ne 0) -or ($c3 -ne 0)) }
Invoke-Step 'backend: robustness sweep (SCI-9/SCI-10: 5 POWER years x 6 planting dates x NORMAL/DROUGHT x 2 crops) evidence matches a fresh sweep (--check)' $backend { & $py scripts/run_robustness.py --check }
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
