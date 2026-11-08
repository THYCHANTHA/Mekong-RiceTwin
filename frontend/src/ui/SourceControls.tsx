import type { RunRequestBody, ScenarioId, SourceId, SourceInfo } from '../contracts/simulationApi'
import type { RunState } from '../sim/runState'

export interface Selection {
  source: SourceId
  scenario: ScenarioId
}

export const SCENARIO_LABEL: Record<ScenarioId, string> = { normal: 'Normal (observed 2021 weather)', drought: 'Drought (no rain, days 30-75)', excess_water: 'Excess water (rain x 2)' }

/** The request body for a selection. Only fields the chosen source can honour are sent (the server rejects the rest). */
export function requestFor(sel: Selection): RunRequestBody {
  return sel.source === 'synthetic_demonstration' ? { source: sel.source } : { source: sel.source, scenario: sel.scenario }
}

const sameRequest = (a: RunRequestBody, b: RunRequestBody) => a.source === b.source && (a.scenario ?? 'normal') === (b.scenario ?? 'normal')

/** One-line description of the run state; always says WHICH source it is about. */
export function statusText(state: RunState): string {
  switch (state.phase) {
    case 'idle':
      return 'No simulation loaded.'
    case 'loading':
      return state.request.source === 'local_scientific' ? 'Running the AquaCrop-OSPy simulation on this computer...' : 'Loading the synthetic demonstration...'
    case 'ready': {
      const e = state.envelope
      return `Loaded ${e.provenance.is_synthetic ? 'SYNTHETIC demonstration' : 'LOCAL SCIENTIFIC simulation'} · ${e.simulation_id} · ${e.cached ? 'from cache' : 'computed now'}`
    }
    case 'error':
      return `Failed: ${state.code}`
  }
}

interface Props {
  selection: Selection
  onSelect: (s: Selection) => void
  sources: SourceInfo[] | null
  sourcesError: string | null
  state: RunState
  onRun: () => void
  onClear: () => void
}

/** Data source selector, run / re-run, clear and status. The Run button is disabled while a run is in progress (no duplicate requests). */
export function SourceControls({ selection, onSelect, sources, sourcesError, state, onRun, onClear }: Props) {
  const busy = state.phase === 'loading'
  const sci = sources?.find((s) => s.id === 'local_scientific')
  const sciUnavailable = sci ? !sci.available : false
  const loadedRequest = state.phase === 'ready' ? state.request : null
  const wanted = requestFor(selection)
  const upToDate = loadedRequest !== null && sameRequest(loadedRequest, wanted)
  return (
    <section className="source-bar" aria-label="Simulation data source" data-testid="source-bar">
      <label>
        Data source
        <select
          data-testid="source-select"
          value={selection.source}
          disabled={busy}
          onChange={(e) => onSelect({ ...selection, source: e.target.value as SourceId })}
        >
          <option value="synthetic_demonstration">Synthetic demonstration (no crop model)</option>
          <option value="local_scientific" disabled={sciUnavailable}>
            Local scientific simulation (AquaCrop-OSPy)
          </option>
        </select>
      </label>
      {selection.source === 'local_scientific' && (
        <label>
          Scenario
          <select data-testid="scenario-select" value={selection.scenario} disabled={busy} onChange={(e) => onSelect({ ...selection, scenario: e.target.value as ScenarioId })}>
            {(sci?.scenarios ?? (['normal', 'drought', 'excess_water'] as ScenarioId[])).map((s) => (
              <option key={s} value={s}>
                {SCENARIO_LABEL[s]}
              </option>
            ))}
          </select>
        </label>
      )}
      <button type="button" data-testid="btn-run" onClick={onRun} disabled={busy}>
        {busy ? 'Running...' : upToDate ? 'Re-run simulation' : 'Run simulation'}
      </button>
      <button type="button" data-testid="btn-clear" onClick={onClear} disabled={state.phase === 'idle'}>
        Clear result
      </button>
      <span className="sim-status" role="status" data-testid="sim-status" data-phase={state.phase}>
        {busy && <span className="spinner" aria-hidden="true" />}
        {statusText(state)}
        {state.phase === 'ready' && !upToDate && <em className="hint"> &mdash; selection changed: press Run to load it</em>}
      </span>
      {sciUnavailable && (
        <span className="source-unavailable" data-testid="source-unavailable">
          Local scientific simulation unavailable: {sci?.unavailable_reason}
        </span>
      )}
      {sourcesError && (
        <span className="source-unavailable" data-testid="sources-error">
          Could not read the list of data sources ({sourcesError}). You can still try Run.
        </span>
      )}
    </section>
  )
}
