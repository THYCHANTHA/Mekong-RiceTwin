import { useState } from 'react'
import { defaultComparisonApi, outcomeAsEnvelope, type ComparisonApi } from '../api/comparisons'
import type { ComparisonReport, ComparisonRequestBody, EconomicsInputs } from '../contracts/comparisonApi'
import type { ScenarioId } from '../contracts/simulationApi'
import { SimulationProvider } from '../sim/SimulationContext'
import { FarmPanel } from '../ui/FarmView'
import { AgriculturalKPIs } from './AgriculturalKPIs'
import { BiomassComparison } from './BiomassComparison'
import { CanopyComparison } from './CanopyComparison'
import { EconomicsComparison } from './EconomicsComparison'
import { ExportButtons } from './ExportButtons'
import { LabNotices } from './LabNotices'
import { PondingComparison } from './PondingComparison'
import { ScenarioComparison } from './ScenarioComparison'
import { ScenarioSelector } from './ScenarioSelector'
import { CumulativeRainfall, CumulativeWaterUse, WaterBalanceChart } from './WaterBalanceChart'
import { YieldComparison } from './YieldComparison'
import { outcomeOf } from './labData'
import { useComparisonRun, type ComparisonState } from './useComparisonRun'
import { LabSetup } from './LabSetup'
import { DEFAULT_SETTINGS, describeSettings, requestFor, sameSettings, settingsError, settingsOfReport, type LabSettings } from './labSettings'
import { RunComparison, type KeptRun } from './RunComparison'
import { CropDevelopmentPanel } from '../twin/CropDevelopmentPanel'
import { PaddyWaterPanel } from '../twin/PaddyWaterPanel'
import { SCENARIO_STYLE } from './labData'

const MAX_KEPT_RUNS = 4

export function labStatusText(s: ComparisonState): string {
  switch (s.phase) {
    case 'idle':
      return 'No comparison yet.'
    case 'loading':
      return 'Running NORMAL, DROUGHT and EXCESS WATER on this computer, one after another...'
    case 'ready':
      return `Compared ${s.report.outcomes.length} scenarios · ${s.report.comparison_id}${s.refreshing ? ' · recalculating economics...' : ''}`
    case 'error':
      return `Failed: ${s.code}`
  }
}

function LabReport({ report, request, runId, onApplyEconomics, refreshing, refreshError, onKeep, kept, keepFull }: {
  report: ComparisonReport
  request: ComparisonRequestBody
  runId: number
  onApplyEconomics: (e: EconomicsInputs) => void
  refreshing: boolean
  refreshError: string | null
  onKeep: () => void
  kept: boolean
  keepFull: boolean
}) {
  const [active, setActive] = useState<ScenarioId>('normal')
  const outcome = outcomeOf(report, active) ?? report.outcomes[0]
  const envelope = outcomeAsEnvelope(outcome, report)
  // ONE provider for the active scenario: every chart, KPI, the 3D farm, the date display and the plot inspector read the same selected scenario and day.
  // The key changes only on a NEW run (timeline back to day 1); switching scenarios swaps `result` in place and the selected date is kept (retargeted by date).
  return (
    <SimulationProvider key={runId} result={outcome.result}>
      <LabNotices report={report} />
      <div className="run-keep-bar">
        <span data-testid="lab-run-settings">This run: {describeSettings(settingsOfReport(report))} · rainfed</span>
        <button type="button" onClick={onKeep} disabled={kept || keepFull} data-testid="lab-keep">
          {kept ? 'Kept for comparison' : keepFull ? `Comparison full (${MAX_KEPT_RUNS} runs)` : 'Keep this run for comparison'}
        </button>
      </div>
      <ScenarioSelector report={report} active={outcome.manifest.scenario_id} onSelect={setActive} />
      <AgriculturalKPIs outcome={outcome} />
      <section className="lab-farm" aria-label="3D farm for the active scenario" data-testid="lab-farm" data-scenario={outcome.manifest.scenario_id}>
        <FarmPanel envelope={envelope} />
      </section>
      <section className="lab-twin" aria-label="Daily twin of the active scenario" data-testid="lab-twin" data-scenario={outcome.manifest.scenario_id}>
        <h3>
          Daily twin: {SCENARIO_STYLE[outcome.manifest.scenario_id].name} <span className="field-hint">same scenario and day as the 3D farm above</span>
        </h3>
        <div className="daily-twin">
          <CropDevelopmentPanel />
          <PaddyWaterPanel />
        </div>
      </section>
      <div className="chart-grid">
        <YieldComparison report={report} />
        <WaterBalanceChart report={report} />
        <BiomassComparison report={report} />
        <CanopyComparison report={report} />
        <PondingComparison report={report} />
        <CumulativeWaterUse report={report} />
        <CumulativeRainfall report={report} />
      </div>
      <ScenarioComparison report={report} />
      <EconomicsComparison report={report} onApply={onApplyEconomics} busy={refreshing} error={refreshError} />
      <ExportButtons request={request} />
    </SimulationProvider>
  )
}

/** The scenario laboratory: runs the three controlled scenarios on the server, compares them, and drives the single 3D farm with the active one. */
export function ScenarioLab({ api = defaultComparisonApi }: { api?: ComparisonApi }) {
  const { state, run, refresh, clear } = useComparisonRun(api)
  const busy = state.phase === 'loading'
  const [settings, setSettings] = useState<LabSettings>(DEFAULT_SETTINGS)
  const [kept, setKept] = useState<KeptRun[]>([])
  const err = settingsError(settings)
  const loadedSettings = state.phase === 'ready' ? settingsOfReport(state.report) : null
  const unchanged = loadedSettings !== null && sameSettings(settings, loadedSettings)
  // Economics assumptions edited in the lab are carried into a re-run with new settings, so a comparison changes one thing at a time.
  const startRun = () => run(state.phase === 'ready' && state.request.economics ? { ...requestFor(settings), economics: state.request.economics } : requestFor(settings))
  const [keptCount, setKeptCount] = useState(0) // labels Run A, B, C... are never reused, even after a run is removed
  const keepCurrent = () => {
    if (state.phase !== 'ready') return
    const r = state.report
    if (kept.some((x) => x.report.report_sha256 === r.report_sha256) || kept.length >= MAX_KEPT_RUNS) return
    const label = `Run ${String.fromCharCode(65 + (keptCount % 26))}`
    setKept([...kept, { key: `${label.replace(' ', '')}-${r.comparison_id}`, label, report: r }])
    setKeptCount(keptCount + 1)
  }
  return (
    <div className="lab" data-testid="lab">
      <section className="source-bar" aria-label="Scenario laboratory controls" data-testid="lab-bar">
        <strong>Scenario laboratory</strong>
        <button type="button" data-testid="lab-run" onClick={startRun} disabled={busy || err !== null || unchanged}>
          {busy ? 'Running...' : state.phase === 'ready' ? (unchanged ? 'Results are up to date' : 'Run with these settings') : 'Run the scenarios'}
        </button>
        <button type="button" data-testid="lab-clear" onClick={clear} disabled={state.phase === 'idle'}>
          Clear
        </button>
        <span className="sim-status" role="status" data-testid="lab-status" data-phase={state.phase}>
          {busy && <span className="spinner" aria-hidden="true" />}
          {labStatusText(state)}
        </span>
      </section>
      <LabSetup value={settings} onChange={setSettings} disabled={busy} />
      {state.phase === 'idle' && (
        <div className="state-card" data-testid="lab-idle">
          <strong>Run three controlled rice-growing experiments.</strong>
          <p>
            NORMAL uses the real NASA POWER weather of the planting year (default 2021-06-15) unchanged. DROUGHT removes all rainfall on growing-season days 30 to 75. EXCESS WATER doubles the rainfall every day. Everything else is identical. These are
            controlled stress tests of the weather, not forecasts. The crop model is AquaCrop-OSPy, PROVISIONAL and not calibrated for Cambodia, and it runs on this computer.
          </p>
        </div>
      )}
      {state.phase === 'loading' && (
        <div className="state-card" role="status" data-testid="lab-loading">
          <span className="spinner spinner-large" aria-hidden="true" />
          <strong>Running the {state.request.scenarios ? (state.request.scenarios.length === 3 ? 'three' : state.request.scenarios.length) : 'three'} scenarios...</strong>
          <p>Each full season is calculated before anything is shown (a few seconds in total).</p>
        </div>
      )}
      {state.phase === 'error' && (
        <div className="state-card state-error" role="alert" data-testid="lab-error" data-code={state.code}>
          <strong>The comparison could not be loaded.</strong>
          <p data-testid="lab-error-message">{state.message}</p>
          <p className="mono">
            Error code: <span data-testid="lab-error-code">{state.code}</span>
          </p>
          <p>
            <strong>No data is shown.</strong> Nothing is substituted when a scenario fails.
          </p>
          <button type="button" data-testid="lab-retry" onClick={() => run(state.request)}>
            Try again
          </button>
        </div>
      )}
      {state.phase === 'ready' && (
        <LabReport
          report={state.report}
          request={state.request}
          runId={state.runId}
          onApplyEconomics={(economics) => refresh({ ...state.request, economics })}
          refreshing={state.refreshing}
          refreshError={state.refreshError ? `${state.refreshError.code}: ${state.refreshError.message}` : null}
          onKeep={keepCurrent}
          kept={kept.some((x) => x.report.report_sha256 === state.report.report_sha256)}
          keepFull={kept.length >= MAX_KEPT_RUNS}
        />
      )}
      {kept.length > 0 && <RunComparison runs={kept} onRemove={(key) => setKept((k) => k.filter((x) => x.key !== key))} />}
    </div>
  )
}
