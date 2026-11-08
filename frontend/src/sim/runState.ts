import type { RunRequestBody, SimulationEnvelope } from '../contracts/simulationApi'

/**
 * State of "the simulation the visitor asked for". There is no state in which a different source's data is shown:
 * `ready` always holds the envelope of exactly the request that succeeded, and a failure moves to `error` with NO envelope.
 */
export type RunState =
  | { phase: 'idle' }
  | { phase: 'loading'; request: RunRequestBody; startedAt: number }
  | { phase: 'ready'; request: RunRequestBody; envelope: SimulationEnvelope; runId: number }
  | { phase: 'error'; request: RunRequestBody; code: string; message: string; details: Array<Record<string, unknown>> }

export type RunAction =
  | { type: 'start'; request: RunRequestBody; at: number }
  | { type: 'succeed'; request: RunRequestBody; envelope: SimulationEnvelope }
  | { type: 'fail'; request: RunRequestBody; code: string; message: string; details?: Array<Record<string, unknown>> }
  | { type: 'clear' }

export const initialRunState: RunState = { phase: 'idle' }

let runCounter = 0

export function runReducer(s: RunState, a: RunAction): RunState {
  switch (a.type) {
    case 'start':
      return s.phase === 'loading' ? s : { phase: 'loading', request: a.request, startedAt: a.at } // a second start while loading is ignored (no duplicate run)
    case 'succeed':
      return s.phase === 'loading' ? { phase: 'ready', request: a.request, envelope: a.envelope, runId: ++runCounter } : s
    case 'fail':
      return s.phase === 'loading' ? { phase: 'error', request: a.request, code: a.code, message: a.message, details: a.details ?? [] } : s
    case 'clear':
      return initialRunState
  }
}
