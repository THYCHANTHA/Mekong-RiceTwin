import { useEffect, useMemo, useState } from 'react'
import { defaultDecisionApi, runAsEnvelope, type DecisionApi } from '../api/decisions'
import { ApiRequestError } from '../api/simulations'
import type { ChallengeDefinition, DecisionCapabilities, OptimizationReport, OptimizationRequestBody } from '../contracts/decisionApi'
import type { ScenarioId } from '../contracts/simulationApi'
import { SimulationProvider } from '../sim/SimulationContext'
import { FarmPanel } from '../ui/FarmView'
import { DecisionChallenge } from './DecisionChallenge'
import { DecisionExports } from './DecisionExports'
import { IrrigationComparison } from './IrrigationComparison'
import { IrrigationStrategySelector } from './IrrigationStrategySelector'
import { OptimizationResults } from './OptimizationResults'
import { ParetoChart } from './ParetoChart'
import { StrategyInspector } from './StrategyInspector'
import { WaterBudgetControl } from './WaterBudgetControl'
import { YieldTargetControl } from './YieldTargetControl'
import { DEFAULT_DRAFT, WEATHER_LABEL, buildRequest, runEntries, type LabInputs, type RunKey, type StrategyChoice } from './decisionData'
import { useDecisionRun, type DecisionState, type InspectState } from './useDecisionRun'
import { DecisionSummary } from './DecisionSummary'
import { CropDevelopmentPanel } from '../twin/CropDevelopmentPanel'
import { PaddyWaterPanel } from '../twin/PaddyWaterPanel'

export function decisionStatusText(s: DecisionState): string {
  switch (s.phase) {
    case 'idle':
      return 'No evaluation yet.'
    case 'loading':
      return 'Running every candidate through the crop engine on this computer...'
    case 'ready':
      return `${s.report.search.evaluated_count} candidates · ${s.report.status} · ${s.report.optimization_id}${s.refreshing ? ' · recalculating economics...' : ''}`
    case 'error':
      return `Failed: ${s.code}`
  }
}

type CapsState = { phase: 'loading' } | { phase: 'ready'; caps: DecisionCapabilities } | { phase: 'error'; code: string; message: string }

function Results({ report, request, runId, inspect, onInspect, onApplyEconomics, refreshing, refreshError }: {
  report: OptimizationReport
  request: OptimizationRequestBody
  runId: number
  inspect: InspectState
  onInspect: Parameters<typeof OptimizationResults>[0]['onInspect']
  onApplyEconomics: Parameters<typeof IrrigationComparison>[0]['onApplyEconomics']
  refreshing: boolean
  refreshError: string | null
}) {
  const inspected = inspect.phase === 'ready' ? inspect.evaluation : null
  const entries = useMemo(() => runEntries(report, inspected), [report, inspected])
  const [activeKey, setActiveKey] = useState<RunKey>(entries[0].key)
  useEffect(() => {
    if (inspect.phase === 'ready') setActiveKey('inspected')
  }, [inspect])
  const active = entries.find((e) => e.key === activeKey) ?? entries[0]
  const activeCandidateId = active.key === 'inspected' ? inspected!.run.strategy.strategy_id : active.key === 'selected' ? report.selected_candidate_id : active.key === 'user' ? report.user!.strategy.strategy_id : null
  // ONE provider: the 3D farm, the timeline, the date display, the plot inspector and the strategy inspector all read the active strategy's result.
  // The key changes only on a new run; switching strategies swaps `result` in place and the selected date is kept (retargeted by date).
  return (
    <SimulationProvider key={runId} result={active.run.result}>
      <DecisionSummary report={report} />
      <section className="panel" aria-label="Strategy shown in the farm" data-testid="run-switcher-panel">
        <h3>Show in the 3D farm</h3>
        <div className="run-switcher" role="group" aria-label="Strategy shown" data-testid="run-switcher">
          {entries.map((e) => (
            <button key={e.key} type="button" aria-pressed={e.key === active.key} data-testid={`show-${e.key}`} onClick={() => setActiveKey(e.key)}>
              {e.label}
            </button>
          ))}
        </div>
        {inspect.phase === 'error' && (
          <p className="form-error" role="alert" data-testid="inspect-error">
            The candidate could not be shown ({inspect.code}): {inspect.message}. Nothing else was substituted.
          </p>
        )}
      </section>
      <section className="lab-farm" aria-label="3D farm for the active strategy" data-testid="decision-farm" data-run={active.key} data-strategy={active.run.strategy.strategy_id}>
        <FarmPanel envelope={runAsEnvelope(active.run)} />
      </section>
      <section className="lab-twin" aria-label="Daily twin of the strategy shown" data-testid="decision-twin" data-run={active.key}>
        <h3>
          Daily twin: {active.label} <span className="field-hint">same strategy and day as the 3D farm above; irrigation days appear in the water balance</span>
        </h3>
        <div className="daily-twin">
          <CropDevelopmentPanel />
          <PaddyWaterPanel />
        </div>
      </section>
      <div className="decision-grid">
        <StrategyInspector run={active.run} label={active.label} />
        <ParetoChart report={report} activeCandidateId={activeCandidateId} onInspect={onInspect} />
      </div>
      <OptimizationResults report={report} activeCandidateId={activeCandidateId} inspectingId={inspect.phase === 'loading' ? inspect.candidateId : null} onInspect={onInspect} />
      <IrrigationComparison report={report} entries={entries} onApplyEconomics={onApplyEconomics} busy={refreshing} error={refreshError} />
      <DecisionExports request={request} />
      <section className="panel" aria-label="Limitations" data-testid="decision-limitations">
        <h3>Statements and limitations</h3>
        <ul>{[...report.statements, ...report.limitations].map((x) => <li key={x}>{x}</li>)}</ul>
      </section>
    </SimulationProvider>
  )
}

/** The Smart Farm Decision Lab: choose a strategy, water budget and yield target, evaluate candidates with the real engine, inspect any of them in the 3D farm. */
export function DecisionLab({ api = defaultDecisionApi }: { api?: DecisionApi }) {
  const [caps, setCaps] = useState<CapsState>({ phase: 'loading' })
  const [inputs, setInputs] = useState<LabInputs | null>(null)
  const [challenge, setChallenge] = useState<string | null>(null)
  const { state, inspect, run, refresh, inspectCandidate, clear } = useDecisionRun(api)

  useEffect(() => {
    const ctl = new AbortController()
    api.fetchCapabilities({ signal: ctl.signal }).then(
      (c) => {
        setCaps({ phase: 'ready', caps: c })
        setInputs({ weather: c.defaults.context.weather_scenario, budgetMm: c.defaults.season_water_budget_mm, retention: c.defaults.yield_retention_target,
          search: c.defaults.search, choice: 'optimized', draft: DEFAULT_DRAFT, economics: null, waterCost: null })
      },
      (e: unknown) => {
        if (ctl.signal.aborted) return
        const err = e instanceof ApiRequestError ? e : new ApiRequestError('UNEXPECTED', String(e))
        setCaps({ phase: 'error', code: err.code, message: err.message })
      },
    )
    return () => ctl.abort()
  }, [api])

  if (caps.phase !== 'ready' || !inputs) {
    return caps.phase === 'error' ? (
      <div className="state-card state-error" role="alert" data-testid="decision-caps-error">
        <strong>The decision lab could not reach the simulation server.</strong>
        <p>{caps.message}</p>
        <p className="mono">Error code: {caps.code}</p>
      </div>
    ) : (
      <div className="state-card" role="status" data-testid="decision-caps-loading">Loading what the crop engine supports...</div>
    )
  }
  const c = caps.caps
  const set = (p: Partial<LabInputs>) => {
    setInputs({ ...inputs, ...p })
    setChallenge(null)
  }
  const loadChallenge = (ch: ChallengeDefinition) => {
    setInputs({ ...inputs, weather: ch.request.context.weather_scenario, budgetMm: ch.request.season_water_budget_mm, retention: ch.request.yield_retention_target,
      search: ch.request.search, choice: 'optimized' })
    setChallenge(ch.challenge_id)
  }
  const planting = c.defaults.context.planting_date ?? c.default_planting_date
  const busy = state.phase === 'loading'
  const go = () => run(buildRequest(c, inputs))

  return (
    <div className="lab" data-testid="decision-lab">
      <section className="source-bar" aria-label="Decision lab controls" data-testid="decision-bar">
        <strong>Smart Farm Decision Lab</strong>
        <span className="experiment-label">SIMULATED EXPERIMENT - NOT AGRICULTURAL ADVICE</span>
        <button type="button" data-testid="decision-run" onClick={go} disabled={busy}>
          {busy ? 'Evaluating...' : '4. Run candidate evaluation'}
        </button>
        <button type="button" data-testid="decision-clear" onClick={clear} disabled={state.phase === 'idle'}>
          Clear
        </button>
        <span className="sim-status" role="status" data-testid="decision-status" data-phase={state.phase}>
          {busy && <span className="spinner" aria-hidden="true" />}
          {decisionStatusText(state)}
        </span>
      </section>
      <p className="notice notice-model">
        {c.engine_name} {c.engine_version}, PROVISIONAL and not calibrated for Cambodia, runs on this computer. Every number below is returned by the server from real engine runs; nothing is
        estimated in the browser. {c.statements[1]}
      </p>
      <DecisionChallenge challenges={c.challenges} active={challenge} onLoad={loadChallenge} />
      <div className="decision-grid">
        <IrrigationStrategySelector methods={c.methods} choice={inputs.choice} onChoice={(choice: StrategyChoice) => set({ choice })} draft={inputs.draft} onDraft={(draft) => set({ draft })}
          plantingDate={planting} maxEventMm={c.limits.max_event_mm} />
        <div className="decision-grid" style={{ gridTemplateColumns: '1fr' }}>
          <section className="panel" aria-label="Weather" data-testid="weather-control">
            <h3>Weather for the season</h3>
            <select value={inputs.weather} data-testid="weather-select" onChange={(e) => set({ weather: e.target.value as ScenarioId })} aria-label="Weather scenario">
              {(Object.keys(WEATHER_LABEL) as ScenarioId[]).map((k) => <option key={k} value={k}>{WEATHER_LABEL[k]}</option>)}
            </select>
            <p className="hint">The Day 8 weather definitions. DROUGHT and EXCESS WATER are controlled stress tests of the 2021 record, not forecasts.</p>
          </section>
          <WaterBudgetControl value={inputs.budgetMm} onChange={(budgetMm) => set({ budgetMm })} max={c.limits.max_budget_mm} />
          <YieldTargetControl value={inputs.retention} onChange={(retention) => set({ retention })} />
        </div>
      </div>
      {state.phase === 'idle' && (
        <div className="state-card" data-testid="decision-idle">
          <strong>Choose a strategy, the water you have and the yield you want to keep, then run the evaluation.</strong>
          <p>
            The server runs the full-irrigation reference, the NORMAL scenario and every candidate of a bounded grid through the crop engine, then keeps the candidate that uses the least
            irrigation while meeting both constraints. If none does, it says so.
          </p>
        </div>
      )}
      {state.phase === 'loading' && (
        <div className="state-card" role="status" data-testid="decision-loading">
          <span className="spinner spinner-large" aria-hidden="true" />
          <strong>Evaluating candidates...</strong>
          <p>Each candidate is a full simulated season (a few seconds in total; repeated settings come from the cache).</p>
        </div>
      )}
      {state.phase === 'error' && (
        <div className="state-card state-error" role="alert" data-testid="decision-error" data-code={state.code}>
          <strong>The evaluation could not be completed.</strong>
          <p data-testid="decision-error-message">{state.message}</p>
          {state.details.length > 0 && (
            <ul>{state.details.slice(0, 5).map((d, i) => <li key={i} className="mono">{String(d.field ?? '')} {String(d.message ?? d.problem ?? '')}</li>)}</ul>
          )}
          <p className="mono">Error code: <span data-testid="decision-error-code">{state.code}</span></p>
          <p><strong>No data is shown.</strong> Nothing is substituted when the evaluation fails.</p>
          <button type="button" data-testid="decision-retry" onClick={() => run(state.request)}>Try again</button>
        </div>
      )}
      {state.phase === 'ready' && (
        <Results
          key={state.runId}
          report={state.report}
          request={state.request}
          runId={state.runId}
          inspect={inspect}
          onInspect={(cand) => inspectCandidate(cand, state.report.request.context, state.request)}
          onApplyEconomics={(economics, water_cost) => refresh({ ...state.request, economics, water_cost })}
          refreshing={state.refreshing}
          refreshError={state.refreshError}
        />
      )}
    </div>
  )
}
