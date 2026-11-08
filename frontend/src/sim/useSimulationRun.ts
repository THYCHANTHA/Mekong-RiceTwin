import { useCallback, useEffect, useReducer, useRef } from 'react'
import { ApiRequestError, defaultApi, type SimulationApi } from '../api/simulations'
import type { RunRequestBody } from '../contracts/simulationApi'
import { initialRunState, runReducer, type RunState } from './runState'

export interface SimulationRun {
  state: RunState
  /** Starts a run. Ignored (returns false) while another run is in progress, so repeated clicks cannot start duplicate requests. */
  run: (request: RunRequestBody) => boolean
  /** Forgets the current result/error and cancels a run in progress. */
  clear: () => void
}

export function useSimulationRun(api: SimulationApi = defaultApi): SimulationRun {
  const [state, dispatch] = useReducer(runReducer, initialRunState)
  // The controller of the request in flight doubles as the "busy" flag. It is set synchronously, so two clicks in the same tick cannot both pass,
  // and only the request that owns it may release it (a cancelled request finishing late must not free the slot of a newer one).
  const current = useRef<AbortController | null>(null)

  const run = useCallback(
    (request: RunRequestBody): boolean => {
      if (current.current) return false
      const ctl = new AbortController()
      current.current = ctl
      dispatch({ type: 'start', request, at: Date.now() })
      api
        .runSimulation(request, { signal: ctl.signal })
        .then((envelope) => {
          if (current.current === ctl) dispatch({ type: 'succeed', request, envelope })
        })
        .catch((e: unknown) => {
          if (current.current !== ctl) return // cancelled (cleared, or React re-mounted the component): nothing to report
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
  return { state, run, clear }
}
