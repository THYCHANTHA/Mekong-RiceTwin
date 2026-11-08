import { StrictMode, type ReactNode } from 'react'
import { act, renderHook, waitFor } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { ApiRequestError } from '../api/simulations'
import type { SimulationEnvelope } from '../contracts/simulationApi'
import { deferred, envelopeFor, fakeApi, ospyEnvelope } from '../test-utils/fakes'
import { initialRunState, runReducer, type RunState } from './runState'
import { useSimulationRun } from './useSimulationRun'

const SCI = { source: 'local_scientific' as const }
const SYN = { source: 'synthetic_demonstration' as const }

describe('runReducer', () => {
  it('moves idle -> loading -> ready and issues a new run id every time', () => {
    const s1 = runReducer(initialRunState, { type: 'start', request: SCI, at: 1 })
    expect(s1.phase).toBe('loading')
    const s2 = runReducer(s1, { type: 'succeed', request: SCI, envelope: ospyEnvelope })
    expect(s2).toMatchObject({ phase: 'ready' })
    const s3 = runReducer(runReducer(s2, { type: 'start', request: SCI, at: 2 }), { type: 'succeed', request: SCI, envelope: ospyEnvelope })
    expect((s3 as Extract<RunState, { phase: 'ready' }>).runId).toBeGreaterThan((s2 as Extract<RunState, { phase: 'ready' }>).runId)
  })

  it('a failure holds NO envelope (nothing to show)', () => {
    const s = runReducer(runReducer(initialRunState, { type: 'start', request: SCI, at: 1 }), { type: 'fail', request: SCI, code: 'ENGINE_ERROR', message: 'm' })
    expect(s).toEqual({ phase: 'error', request: SCI, code: 'ENGINE_ERROR', message: 'm', details: [] })
    expect('envelope' in s).toBe(false)
  })

  it('ignores a second start while loading, and results that arrive when nothing is loading', () => {
    const loading = runReducer(initialRunState, { type: 'start', request: SCI, at: 1 })
    expect(runReducer(loading, { type: 'start', request: SYN, at: 2 })).toBe(loading)
    expect(runReducer(initialRunState, { type: 'succeed', request: SCI, envelope: ospyEnvelope })).toBe(initialRunState)
    expect(runReducer(initialRunState, { type: 'fail', request: SCI, code: 'X', message: 'm' })).toBe(initialRunState)
  })

  it('clear returns to idle from any state', () => {
    expect(runReducer(runReducer(initialRunState, { type: 'start', request: SCI, at: 1 }), { type: 'clear' })).toBe(initialRunState)
  })
})

describe('useSimulationRun', () => {
  it('runs once, becomes ready, and exposes the envelope of exactly that request', async () => {
    const { api, runSimulation } = fakeApi()
    const { result } = renderHook(() => useSimulationRun(api))
    expect(result.current.state.phase).toBe('idle')
    act(() => void result.current.run(SYN))
    await waitFor(() => expect(result.current.state.phase).toBe('ready'))
    expect(runSimulation).toHaveBeenCalledTimes(1)
    const st = result.current.state as Extract<RunState, { phase: 'ready' }>
    expect(st.envelope.provenance.source).toBe('synthetic_demonstration')
  })

  it('repeated clicks while a run is in progress start ONE request', async () => {
    const d = deferred<SimulationEnvelope>()
    const { api, runSimulation } = fakeApi({ run: () => d.promise })
    const { result } = renderHook(() => useSimulationRun(api))
    let accepted: boolean[] = []
    act(() => {
      accepted = [result.current.run(SCI), result.current.run(SCI), result.current.run(SYN)] // same tick, even a different source
    })
    expect(accepted).toEqual([true, false, false])
    expect(runSimulation).toHaveBeenCalledTimes(1)
    expect(result.current.state.phase).toBe('loading')
    await act(async () => d.resolve(envelopeFor(SCI)))
    await waitFor(() => expect(result.current.state.phase).toBe('ready'))
    expect(runSimulation).toHaveBeenCalledTimes(1)
    expect(result.current.run(SCI)).toBe(true) // free again after completion
  })

  it('a failure becomes an error state with the code, and a retry is allowed', async () => {
    let n = 0
    const { api } = fakeApi({
      run: async (b) => {
        if (++n === 1) throw new ApiRequestError('ENGINE_ERROR', 'the crop engine failed', 500)
        return envelopeFor(b)
      },
    })
    const { result } = renderHook(() => useSimulationRun(api))
    act(() => void result.current.run(SCI))
    await waitFor(() => expect(result.current.state.phase).toBe('error'))
    expect(result.current.state).toMatchObject({ code: 'ENGINE_ERROR', message: 'the crop engine failed' })
    act(() => void result.current.run(SCI))
    await waitFor(() => expect(result.current.state.phase).toBe('ready'))
  })

  it('an unexpected exception is still reported as an error, not swallowed', async () => {
    const { api } = fakeApi({ run: async () => Promise.reject(new Error('kaboom')) })
    const { result } = renderHook(() => useSimulationRun(api))
    act(() => void result.current.run(SCI))
    await waitFor(() => expect(result.current.state.phase).toBe('error'))
    expect(result.current.state).toMatchObject({ code: 'UNEXPECTED', message: 'kaboom' })
  })

  it('clear cancels the request in flight; a late answer is ignored', async () => {
    const d = deferred<SimulationEnvelope>()
    let signal: AbortSignal | undefined
    const { api } = fakeApi({ run: () => d.promise })
    const real = api.runSimulation
    api.runSimulation = ((b: Parameters<typeof real>[0], o: Parameters<typeof real>[1]) => {
      signal = o?.signal
      return real(b, o)
    }) as typeof real
    const { result } = renderHook(() => useSimulationRun(api))
    act(() => void result.current.run(SCI))
    act(() => result.current.clear())
    expect(signal?.aborted).toBe(true)
    expect(result.current.state.phase).toBe('idle')
    await act(async () => d.resolve(envelopeFor(SCI))) // answer arrives late
    expect(result.current.state.phase).toBe('idle')
    expect(result.current.run(SCI)).toBe(true) // and the slot is free
  })

  it('survives React StrictMode re-mounting (dev): exactly one request is sent and the result arrives', async () => {
    const { api, runSimulation } = fakeApi()
    const wrapper = ({ children }: { children: ReactNode }) => <StrictMode>{children}</StrictMode>
    const { result } = renderHook(
      () => {
        const r = useSimulationRun(api)
        return r
      },
      { wrapper },
    )
    act(() => void result.current.run(SYN))
    await waitFor(() => expect(result.current.state.phase).toBe('ready'))
    expect(runSimulation.mock.calls.length).toBeLessThanOrEqual(1)
  })
})
