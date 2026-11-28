<#
.SYNOPSIS
  Stops the Mekong RiceTwin demo started by scripts\start-demo.ps1 (the API and the web app, with their child processes).
.DESCRIPTION
  Reads .demo\demo.json and stops only the processes recorded there, and only if their start time still matches (a process id reused by another
  program is never touched). Logs stay in .demo\.
.EXAMPLE
  powershell -NoProfile -ExecutionPolicy Bypass -File scripts\stop-demo.ps1
#>
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$stateFile = Join-Path $root '.demo\demo.json'
if (-not (Test-Path $stateFile)) {
    Write-Host "[demo] No running demo is recorded (.demo\demo.json does not exist). Nothing to stop."
    exit 0
}
$state = Get-Content $stateFile -Raw | ConvertFrom-Json
$problems = 0
foreach ($p in $state.processes) {
    $proc = Get-Process -Id $p.pid -ErrorAction SilentlyContinue
    if (-not $proc) { Write-Host "[demo] $($p.name) (process $($p.pid)) had already stopped."; continue }
    $recorded = [datetime]::Parse($p.started, $null, [System.Globalization.DateTimeStyles]::RoundtripKind)
    if ([math]::Abs(($proc.StartTime - $recorded).TotalSeconds) -gt 2) {
        Write-Host "[demo] process $($p.pid) is now a different program ($($proc.ProcessName)); it was NOT stopped." -ForegroundColor Yellow
        continue
    }
    & taskkill.exe /PID $p.pid /T /F 2>&1 | Out-Null
    Start-Sleep -Milliseconds 300
    if (Get-Process -Id $p.pid -ErrorAction SilentlyContinue) { Write-Host "[demo] could not stop $($p.name) (process $($p.pid))." -ForegroundColor Red; $problems++ }
    else { Write-Host "[demo] stopped $($p.name) (process $($p.pid))." }
}
if ($problems -eq 0) { Remove-Item $stateFile; Write-Host "[demo] Done. Logs are kept in .demo\." -ForegroundColor Green; exit 0 }
exit 1
