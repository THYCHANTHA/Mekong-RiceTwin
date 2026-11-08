import { useCallback, useEffect, useReducer, useRef } from 'react'
import { defaultComparisonApi, type ComparisonApi } from '../api/comparisons'
import { ApiRequestError } from '../api/simulations'
import type { ComparisonReport, ComparisonRequestBody } from '../contracts/comparisonApi'

/**
 * Lifecycle of the scenario comparison. `ready` always holds the report of the request that succeeded. An economics-only change refreshes IN PLACE (the previous report stays on screen,
 * marked `refreshing`, so the 3D scene is not rebuilt); if that refresh fails the old report stays with an explicit error. A failed first run shows an error and NO data.
 */
export type ComparisonState =
  | { phase: 'idle' }
  | { phase: 'loading'; request: ComparisonRequestBody }
  | { phase: 'ready'; request: ComparisonRequestBody; report: ComparisonReport; refreshing: boolean; refreshError: { code: string; message: string } | null; runId: number }
  | { phase: 'error'; request: ComparisonRequestBody; code: string; message: string; details: Array<Record<string, unknown>> }

type Action =
  | { type: 'start'; request: ComparisonRequestBody }
  | { type: 'refresh'; request: ComparisonRequestBody }
  | { type: 'succeed'; request: ComparisonRequestBody; report: ComparisonReport; fresh: boolean }
  | { type: 'fail'; request: ComparisonRequestBody; code: string; message: string; details: Array<Record<string, unknown>> }
  | { type: 'clear' }

let runCounter = 0

export function comparisonReducer(s: ComparisonState, a: Action): ComparisonState {
  switch (a.type) {
    case 'start':
      return s.phase === 'loading' ? s : { phase: 'loading', request: a.request }
    case 'refresh':
      return s.phase === 'ready' ? { ...s, refreshing: true, refreshError: null } : s
    case 'succeed':
      if (s.phase === 'loading') return { phase: 'ready', request: a.request, report: a.report, refreshing: false, refreshError: null, runId: ++runCounter }
      if (s.phase === 'ready' && !a.fresh) return { ...s, request: a.request, report: a.report, refreshing: false, refreshError: null }
      return s
    case 'fail':
      if (s.phase === 'loading') return { phase: 'error', request: a.request, code: a.code, message: a.message, details: a.details }
      if (s.phase === 'ready') return { ...s, refreshing: false, refreshError: { code: a.code, message: a.message } }
      return s
    case 'clear':
      return { phase: 'idle' }
  }
}

export interface ComparisonRun {
  state: ComparisonState
  /** Full run (three scenarios, loading state). Ignored while another request is in progress. */
  run: (request: ComparisonRequestBody) => boolean
  /** Re-request with other economics assumptions, keeping the current report on screen. Falls back to a full run when nothing is loaded. */
  refresh: (request: ComparisonRequestBody) => boolean
  clear: () => void
}

export function useComparisonRun(api: ComparisonApi = defaultComparisonApi): ComparisonRun {
  const [state, dispatch] = useReducer(comparisonReducer, { phase: 'idle' } as ComparisonState)
  const current = useRef<AbortController | null>(null) // doubles as the synchronous "busy" flag: one request at a time
  const phase = useRef(state.phase)
  phase.current = state.phase

  const start = useCallback(
    (request: ComparisonRequestBody, fresh: boolean): boolean => {
      if (current.current) return false
      const ctl = new AbortController()
      current.current = ctl
      dispatch(fresh ? { type: 'start', request } : { type: 'refresh', request })
      api
        .runComparison(request, { signal: ctl.signal })
        .then((report) => {
          if (current.current === ctl) dispatch({ type: 'succeed', request, report, fresh })
        })
        .catch((e: unknown) => {
          if (current.current !== ctl) return
          const err = e instanceof ApiRequestError ? e : new ApiRequestError('UNEXPECTED', e instanceof Error ? e.message : String(e))
          dispatch({ type: 'fail', request, code: err.code, message: err.message, details: err.details })
        })
        .finally(() => {
          if (current.current === ctl) current.current = null
        })
      return true
    },
    [api],
  )

  const run = useCallback((request: ComparisonRequestBody) => start(request, true), [start])
  const refresh = useCallback((request: ComparisonRequestBody) => start(request, phase.current !== 'ready'), [start])
  const clear = useCallback(() => {
    current.current?.abort()
    current.current = null
    dispatch({ type: 'clear' })
  }, [])
  useEffect(
    () => () => {
      current.current?.abort()
      current.current = null
    },
    [],
  )
  return { state, run, refresh, clear }
}
