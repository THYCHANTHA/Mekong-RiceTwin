import { useCallback, useEffect, useReducer, useRef } from 'react'
import { defaultDecisionApi, type DecisionApi } from '../api/decisions'
import { ApiRequestError } from '../api/simulations'
import type { CandidateEvaluation, DecisionContext, OptimizationReport, OptimizationRequestBody, StrategyEvaluation } from '../contracts/decisionApi'

/**
 * Lifecycle of the candidate search, plus the full evaluation of one inspected candidate. A failed run shows an error and NO data. An economics-only change
 * refreshes in place (the server answers from its cache; the old report stays visible until the new one is validated). One request at a time.
 */
export type DecisionState =
  | { phase: 'idle' }
  | { phase: 'loading'; request: OptimizationRequestBody }
  | { phase: 'ready'; request: OptimizationRequestBody; report: OptimizationReport; refreshing: boolean; refreshError: string | null; runId: number }
  | { phase: 'error'; request: OptimizationRequestBody; code: string; message: string; details: Array<Record<string, unknown>> }

export type InspectState =
  | { phase: 'none' }
  | { phase: 'loading'; candidateId: string }
  | { phase: 'ready'; candidateId: string; evaluation: StrategyEvaluation }
  | { phase: 'error'; candidateId: string; code: string; message: string }

type Action =
  | { type: 'start'; request: OptimizationRequestBody; fresh: boolean }
  | { type: 'succeed'; request: OptimizationRequestBody; report: OptimizationReport; fresh: boolean }
  | { type: 'fail'; request: OptimizationRequestBody; err: ApiRequestError; fresh: boolean }
  | { type: 'clear' }

let runCounter = 0

export function decisionReducer(s: DecisionState, a: Action): DecisionState {
  switch (a.type) {
    case 'start':
      if (!a.fresh && s.phase === 'ready') return { ...s, refreshing: true, refreshError: null }
      return { phase: 'loading', request: a.request }
    case 'succeed':
      if (!a.fresh && s.phase === 'ready') return { ...s, request: a.request, report: a.report, refreshing: false, refreshError: null }
      return { phase: 'ready', request: a.request, report: a.report, refreshing: false, refreshError: null, runId: ++runCounter }
    case 'fail':
      if (!a.fresh && s.phase === 'ready') return { ...s, refreshing: false, refreshError: `${a.err.code}: ${a.err.message}` }
      return { phase: 'error', request: a.request, code: a.err.code, message: a.err.message, details: a.err.details }
    case 'clear':
      return { phase: 'idle' }
  }
}

const asApiError = (e: unknown) => (e instanceof ApiRequestError ? e : new ApiRequestError('UNEXPECTED', e instanceof Error ? e.message : String(e)))

export function useDecisionRun(api: DecisionApi = defaultDecisionApi) {
  const [state, dispatch] = useReducer(decisionReducer, { phase: 'idle' } as DecisionState)
  const [inspect, setInspect] = useReducer((_: InspectState, n: InspectState) => n, { phase: 'none' } as InspectState)
  const current = useRef<AbortController | null>(null)
  const inspecting = useRef<AbortController | null>(null)
  const phase = useRef(state.phase)
  phase.current = state.phase

  const start = useCallback(
    (request: OptimizationRequestBody, fresh: boolean): boolean => {
      if (current.current) return false
      const ctl = new AbortController()
      current.current = ctl
      if (fresh) {
        inspecting.current?.abort()
        inspecting.current = null
        setInspect({ phase: 'none' })
      }
      dispatch({ type: 'start', request, fresh })
      api
        .runOptimization(request, { signal: ctl.signal })
        .then((report) => current.current === ctl && dispatch({ type: 'succeed', request, report, fresh }))
        .catch((e: unknown) => current.current === ctl && dispatch({ type: 'fail', request, err: asApiError(e), fresh }))
        .finally(() => {
          if (current.current === ctl) current.current = null
        })
      return true
    },
    [api],
  )

  const run = useCallback((r: OptimizationRequestBody) => start(r, true), [start])
  const refresh = useCallback((r: OptimizationRequestBody) => start(r, phase.current !== 'ready'), [start])
  const inspectCandidate = useCallback(
    (c: CandidateEvaluation, context: DecisionContext, request: OptimizationRequestBody) => {
      inspecting.current?.abort()
      const ctl = new AbortController()
      inspecting.current = ctl
      setInspect({ phase: 'loading', candidateId: c.candidate_id })
      api
        .evaluateStrategy({ context, strategy: c.strategy, economics: request.economics ?? null, water_cost: request.water_cost ?? null }, c.result_sha256, { signal: ctl.signal })
        .then((evaluation) => inspecting.current === ctl && setInspect({ phase: 'ready', candidateId: c.candidate_id, evaluation }))
        .catch((e: unknown) => {
          if (inspecting.current !== ctl) return
          const err = asApiError(e)
          setInspect({ phase: 'error', candidateId: c.candidate_id, code: err.code, message: err.message })
        })
    },
    [api],
  )
  const clear = useCallback(() => {
    current.current?.abort()
    current.current = null
    inspecting.current?.abort()
    inspecting.current = null
    setInspect({ phase: 'none' })
    dispatch({ type: 'clear' })
  }, [])
  useEffect(
    () => () => {
      current.current?.abort()
      inspecting.current?.abort()
    },
    [],
  )
  return { state, inspect, run, refresh, inspectCandidate, clear }
}
