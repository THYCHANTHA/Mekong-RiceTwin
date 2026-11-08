import { useEffect, useState } from 'react'
import { ApiRequestError, defaultApi, type SimulationApi } from '../api/simulations'
import type { SourceInfo } from '../contracts/simulationApi'
import { useSimulationRun } from '../sim/useSimulationRun'
import { FarmView } from './FarmView'
import { SourceControls, requestFor, type Selection } from './SourceControls'

function LoadingCard({ scientific }: { scientific: boolean }) {
  return (
    <div className="state-card" role="status" aria-live="polite" data-testid="sim-loading">
      <span className="spinner spinner-large" aria-hidden="true" />
      <strong>{scientific ? 'Running the crop model...' : 'Loading the demonstration...'}</strong>
      <p>
        {scientific
          ? 'The full season is calculated on this computer before anything is shown (about a second or two).'
          : 'No crop model is run for the synthetic demonstration.'}
      </p>
    </div>
  )
}

function ErrorCard({ code, message, details, onRetry }: { code: string; message: string; details: Array<Record<string, unknown>>; onRetry: () => void }) {
  return (
    <div className="state-card state-error" role="alert" data-testid="sim-error" data-code={code}>
      <strong>The simulation could not be loaded.</strong>
      <p data-testid="sim-error-message">{message}</p>
      <p className="mono">
        Error code: <span data-testid="sim-error-code">{code}</span>
      </p>
      {details.length > 0 && (
        <ul>
          {details.slice(0, 5).map((d, i) => (
            <li key={i}>{Object.values(d).join(': ')}</li>
          ))}
        </ul>
      )}
      <p>
        <strong>No data is shown.</strong> Synthetic data is never substituted when a simulation fails.
      </p>
      <button type="button" onClick={onRetry} data-testid="btn-retry">
        Try again
      </button>
    </div>
  )
}

/**
 * Owns the data source, the run lifecycle and what is on screen. The synthetic demonstration (no crop model) loads once when the page opens so there is
 * something to explore; the local scientific simulation runs only when the visitor presses Run, and a failure shows an error, never other data.
 */
export function SimulationWorkspace({ api = defaultApi, autoLoadSynthetic = true }: { api?: SimulationApi; autoLoadSynthetic?: boolean }) {
  const { state, run, clear } = useSimulationRun(api)
  const [selection, setSelection] = useState<Selection>({ source: 'synthetic_demonstration', scenario: 'normal' })
  const [sources, setSources] = useState<SourceInfo[] | null>(null)
  const [sourcesError, setSourcesError] = useState<string | null>(null)

  useEffect(() => {
    const ctl = new AbortController()
    api
      .fetchSources({ signal: ctl.signal })
      .then((r) => setSources(r.sources))
      .catch((e: unknown) => {
        if (!ctl.signal.aborted) setSourcesError(e instanceof ApiRequestError ? e.code : 'UNEXPECTED')
      })
    return () => ctl.abort()
  }, [api])

  useEffect(() => {
    if (autoLoadSynthetic) run(requestFor({ source: 'synthetic_demonstration', scenario: 'normal' }))
  }, [autoLoadSynthetic, run])

  const runSelected = () => run(requestFor(selection))
  return (
    <div className="workspace">
      <SourceControls selection={selection} onSelect={setSelection} sources={sources} sourcesError={sourcesError} state={state} onRun={runSelected} onClear={clear} />
      <div className="workspace-body">
        {state.phase === 'loading' && <LoadingCard scientific={state.request.source === 'local_scientific'} />}
        {state.phase === 'error' && <ErrorCard code={state.code} message={state.message} details={state.details} onRetry={() => run(state.request)} />}
        {state.phase === 'idle' && (
          <div className="state-card" data-testid="sim-idle">
            <strong>No simulation loaded.</strong>
            <p>Choose a data source above and press Run.</p>
          </div>
        )}
        {state.phase === 'ready' && <FarmView envelope={state.envelope} runKey={state.runId} />}
      </div>
    </div>
  )
}
