import { useEffect, useState } from 'react'
import { fetchHealth, type HealthState } from '../api/health'

export function HealthIndicator({ fetchImpl }: { fetchImpl?: typeof fetch }) {
  const [state, setState] = useState<HealthState>({ kind: 'loading' })

  useEffect(() => {
    let cancelled = false
    fetchHealth(fetchImpl)
      .then((h) => !cancelled && setState({ kind: 'ok', service: h.service, version: h.version }))
      .catch(
        (e: unknown) => !cancelled && setState({ kind: 'error', message: e instanceof Error ? e.message : String(e) }),
      )
    return () => {
      cancelled = true
    }
  }, [fetchImpl])

  const text =
    state.kind === 'loading'
      ? 'API: checking…'
      : state.kind === 'ok'
        ? `API: ok (${state.service}${state.version ? ` v${state.version}` : ''})`
        : `API: unreachable (${state.message})`
  const color = state.kind === 'ok' ? '#2e9d4f' : state.kind === 'error' ? '#c0392b' : '#999'

  return (
    <div data-testid="health-indicator" data-state={state.kind} role="status" style={{ fontFamily: 'monospace' }}>
      <span aria-hidden="true" style={{ color }}>
        ●{' '}
      </span>
      {text}
    </div>
  )
}
