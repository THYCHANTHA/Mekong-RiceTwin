import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { DecisionApi } from '../api/decisions'
import { ApiRequestError } from '../api/simulations'
import type { OptimizationReport, OptimizationRequestBody, StrategyEvaluation } from '../contracts/decisionApi'
import { buildSceneState } from '../viz/sceneState'
import { clone, decisionCapabilities as caps, decisionReport as report, deferred } from '../test-utils/fakes'
import { DecisionLab } from './DecisionLab'
import { DecisionExports } from './DecisionExports'
import { DEFAULT_DRAFT, buildRequest, dapToIso, userStrategy } from './decisionData'
import { decisionReducer } from './useDecisionRun'

// jsdom has no WebGL: the 3D scene shows its "WebGL unavailable" message; the scene STATE (HUD readouts), timeline and panels are real.
beforeEach(() => {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null as never)
})
afterEach(() => vi.restoreAllMocks())

function inspectedFrom(r: OptimizationReport, id: string): StrategyEvaluation {
  const c = r.candidates.find((x) => x.candidate_id === id)!
  // A real executed run with that candidate's numbers does not exist in the recording; reuse the baseline run relabelled, ONLY to test the wiring.
  return { api_version: '1', evaluation_id: 'eva_test', context: r.request.context, run: { ...clone(r.baseline), role: 'inspected', strategy: c.strategy },
    normal_reference_result_sha256: r.normal_reference.result.result_sha256, economics_inputs: r.economics_inputs, water_cost: r.water_cost, statements: r.statements, limitations: r.limitations,
    evaluation_sha256: 'x' } as StrategyEvaluation
}

function fakeApi(over: Partial<{ run: (b: OptimizationRequestBody) => Promise<OptimizationReport>; caps: () => Promise<typeof caps> }> = {}) {
  const runOptimization = vi.fn((b: OptimizationRequestBody) => (over.run ? over.run(b) : Promise.resolve(clone(report))))
  const evaluateStrategy = vi.fn(async (body: { strategy: { strategy_id: string } }) => inspectedFrom(report, body.strategy.strategy_id))
  const api = {
    fetchCapabilities: vi.fn(() => (over.caps ? over.caps() : Promise.resolve(clone(caps)))),
    runOptimization, evaluateStrategy, fetchDecisionExport: vi.fn(),
  } as unknown as DecisionApi
  return { api, runOptimization, evaluateStrategy }
}
const phase = () => screen.getByTestId('decision-status').getAttribute('data-phase')
const open = async (api: DecisionApi) => {
  render(<DecisionLab api={api} />)
  await screen.findByTestId('decision-bar')
}
const run = async () => {
  fireEvent.click(screen.getByTestId('decision-run'))
  await waitFor(() => expect(phase()).toBe('ready'))
}
const lastBody = (m: { mock: { calls: unknown[][] } }) => m.mock.calls[m.mock.calls.length - 1][0] as OptimizationRequestBody

describe('controls (inputs only; nothing agricultural is computed in the browser)', () => {
  it('shows exactly the methods the server says the engine supports, and the unsupported ones with reasons', async () => {
    const { api, runOptimization } = fakeApi()
    await open(api)
    for (const id of ['rainfed', 'fixed_schedule', 'threshold', 'optimized']) expect(screen.getByTestId(`strategy-${id}`)).toBeTruthy()
    expect(screen.queryByTestId('strategy-net')).toBeNull()
    const unsupported = screen.getByTestId('unsupported-methods').textContent!
    for (const m of caps.methods.filter((x) => !x.supported_in_lab)) expect(unsupported).toContain(m.label)
    expect(runOptimization).not.toHaveBeenCalled()
    expect(screen.getByTestId('decision-idle')).toBeTruthy()
  })

  it('strategy selection, schedule editing, budget and target reach the request', async () => {
    const { api, runOptimization } = fakeApi()
    await open(api)
    fireEvent.click(screen.getByTestId('strategy-fixed_schedule'))
    const editor = screen.getByTestId('schedule-editor')
    expect(within(editor).getAllByTestId('schedule-row')).toHaveLength(DEFAULT_DRAFT.events.length)
    fireEvent.click(screen.getByTestId('schedule-remove-0'))
    fireEvent.click(screen.getByTestId('schedule-add'))
    fireEvent.change(screen.getByTestId('schedule-depth-0'), { target: { value: '20' } })
    fireEvent.change(screen.getByTestId('budget-input'), { target: { value: '120' } })
    fireEvent.change(screen.getByTestId('target-input'), { target: { value: '90' } })
    fireEvent.change(screen.getByTestId('weather-select'), { target: { value: 'drought' } })
    fireEvent.click(screen.getByTestId('cap-to-budget'))
    expect(screen.getByTestId('budget-readout').textContent).toContain('1,200 m3 per hectare')
    await run()
    const b = lastBody(runOptimization)
    expect(b.season_water_budget_mm).toBe(120)
    expect(b.yield_retention_target).toBeCloseTo(0.9, 12)
    expect(b.context!.weather_scenario).toBe('drought')
    const u = b.user_strategy!
    expect(u.method).toBe('fixed_schedule')
    expect(u.season_water_budget_mm).toBe(120)
    expect(u.schedule).toHaveLength(DEFAULT_DRAFT.events.length)
    expect(u.schedule[0]).toEqual({ date: dapToIso(caps.default_planting_date, DEFAULT_DRAFT.events[1].dap), depth_mm: 20 })
    expect(u.schedule.map((e) => e.date)).toEqual([...u.schedule.map((e) => e.date)].sort())
  })

  it('threshold targets per growth stage reach the request; "optimized" sends no strategy of its own', async () => {
    const { api, runOptimization } = fakeApi()
    await open(api)
    fireEvent.click(screen.getByTestId('strategy-threshold'))
    fireEvent.change(screen.getByTestId('threshold-2'), { target: { value: '85' } })
    await run()
    expect(lastBody(runOptimization).user_strategy!.threshold!.soil_moisture_targets_pct).toEqual([60, 60, 85, 60])
    fireEvent.click(screen.getByTestId('strategy-optimized'))
    fireEvent.click(screen.getByTestId('decision-run'))
    await waitFor(() => expect(runOptimization).toHaveBeenCalledTimes(2))
    expect(lastBody(runOptimization).user_strategy).toBeNull()
  })

  it('a challenge loads its configuration into the editable controls and is labelled as an experiment', async () => {
    const { api, runOptimization } = fakeApi()
    await open(api)
    expect(screen.getByTestId('challenges').textContent).toContain('EXPERIMENT - NOT AGRICULTURAL ADVICE')
    const b = caps.challenges.find((c) => c.challenge_id === 'B')!
    fireEvent.click(screen.getByTestId('challenge-B'))
    expect(screen.getByTestId('challenge-B').getAttribute('aria-pressed')).toBe('true')
    expect((screen.getByTestId('budget-input') as HTMLInputElement).value).toBe(String(b.request.season_water_budget_mm))
    fireEvent.change(screen.getByTestId('budget-input'), { target: { value: '150' } }) // still editable
    await run()
    expect(lastBody(runOptimization)).toMatchObject({ season_water_budget_mm: 150, yield_retention_target: b.request.yield_retention_target, context: { weather_scenario: b.request.context.weather_scenario } })
  })

  it('request building is pure and complete', () => {
    const body = buildRequest(caps, { weather: 'normal', budgetMm: 0, retention: 1, search: caps.defaults.search, choice: 'rainfed', draft: DEFAULT_DRAFT, economics: null, waterCost: null })
    expect(body.user_strategy!.method).toBe('rainfed')
    expect(userStrategy('threshold', { ...DEFAULT_DRAFT, capToBudget: true }, caps.defaults.context, caps.default_planting_date, 0)!.season_water_budget_mm).toBeNull() // no cap of 0 mm
  })
})

describe('running, loading, errors', () => {
  it('shows loading while the server works, then the complete candidate set from the report', async () => {
    const d = deferred<OptimizationReport>()
    const { api, runOptimization } = fakeApi({ run: () => d.promise })
    await open(api)
    fireEvent.click(screen.getByTestId('decision-run'))
    fireEvent.click(screen.getByTestId('decision-run'))
    expect(runOptimization).toHaveBeenCalledTimes(1)
    expect(screen.getByTestId('decision-loading')).toBeTruthy()
    await act(async () => d.resolve(clone(report)))
    await waitFor(() => expect(phase()).toBe('ready'))
    expect(screen.getAllByTestId('candidate-row')).toHaveLength(report.candidates.length)
    expect(screen.getAllByTestId('pareto-point')).toHaveLength(report.candidates.filter((c) => c.status === 'EVALUATED').length)
    expect(screen.getByTestId('optimization-status').textContent).toContain('feasible strategy was found')
    const expl = screen.getByTestId('explanation').textContent!
    for (const line of report.explanation) expect(expl).toContain(line)
    expect(screen.getByTestId('baseline-yield').textContent).toContain(report.baseline_yield_t_ha.toFixed(3))
    const sel = screen.getAllByTestId('candidate-row').find((r) => r.getAttribute('data-id') === report.selected_candidate_id)!
    expect(sel.textContent).toContain('selected')
    fireEvent.click(screen.getByTestId('filter-frontier'))
    expect(screen.getAllByTestId('candidate-row').map((r) => r.getAttribute('data-id')).sort()).toEqual([...report.pareto.frontier_ids].sort())
  })

  it.each(['INVALID_CONFIGURATION', 'LOCAL_ONLY', 'SIMULATION_TIMEOUT', 'INVALID_RESULT'])('%s: an error and NO data', async (code) => {
    const { api } = fakeApi({ run: () => Promise.reject(new ApiRequestError(code, `reason for ${code}`, 422, [{ field: 'search', message: 'too many' }])) })
    await open(api)
    fireEvent.click(screen.getByTestId('decision-run'))
    const card = await screen.findByTestId('decision-error')
    expect(card.getAttribute('data-code')).toBe(code)
    expect(card.textContent).toContain(`reason for ${code}`)
    expect(screen.queryByTestId('candidate-table')).toBeNull()
    expect(screen.queryByTestId('decision-farm')).toBeNull()
  })

  it('NO_FEASIBLE_STRATEGY is shown as such, with nothing selected', async () => {
    const r = clone(report)
    r.status = 'NO_FEASIBLE_STRATEGY'
    r.selected = null
    r.selected_candidate_id = null
    r.explanation = ['NO_FEASIBLE_STRATEGY: nothing met both constraints.']
    const { api } = fakeApi({ run: async () => r })
    await open(api)
    await run()
    expect(screen.getByTestId('optimization-results').getAttribute('data-status')).toBe('NO_FEASIBLE_STRATEGY')
    expect(screen.queryByTestId('show-selected')).toBeNull()
    expect(screen.queryByTestId('pareto-selected')).toBeNull()
    expect(report.user).toBeNull() // the recording has no visitor strategy: the first available run is the baseline
    expect(screen.getByTestId('decision-farm').getAttribute('data-run')).toBe('baseline')
  })

  it('a capabilities failure is reported, not hidden', async () => {
    const { api } = fakeApi({ caps: () => Promise.reject(new ApiRequestError('NETWORK', 'unreachable')) })
    render(<DecisionLab api={api} />)
    expect((await screen.findByTestId('decision-caps-error')).textContent).toContain('NETWORK')
  })

  it('reducer: an economics refresh keeps the report; a failed refresh keeps it with an error', () => {
    const ready = decisionReducer(decisionReducer({ phase: 'idle' }, { type: 'start', request: {}, fresh: true }), { type: 'succeed', request: {}, report, fresh: true })
    const refreshing = decisionReducer(ready, { type: 'start', request: { water_cost: { cost_per_mm_per_ha_usd: 1 } }, fresh: false })
    expect(refreshing).toMatchObject({ phase: 'ready', refreshing: true })
    const failed = decisionReducer(refreshing, { type: 'fail', request: {}, err: new ApiRequestError('X', 'y'), fresh: false })
    expect(failed).toMatchObject({ phase: 'ready', refreshing: false, refreshError: 'X: y', report })
  })
})

describe('3D farm, timeline and inspector follow the selected strategy', () => {
  const readout = () => Number(screen.getByTestId('water-depth-readout').getAttribute('data-mm'))
  const setDay = (i: number) => fireEvent.change(screen.getByTestId('timeline-slider'), { target: { value: String(i) } })

  it('switching strategy swaps the result, keeps the date, and updates ponding and irrigation from the new result', async () => {
    const { api } = fakeApi()
    await open(api)
    fireEvent.click(screen.getByTestId('strategy-fixed_schedule'))
    await run()
    const sel = report.selected!
    expect(screen.getByTestId('decision-farm').getAttribute('data-run')).toBe('selected')
    const ev = sel.irrigation_events[0]
    const day = sel.result.daily.dates.indexOf(ev.date)
    setDay(day)
    expect(screen.getByTestId('irrigation-hud').getAttribute('data-mm')).toBe(String(sel.result.daily.water.irrigation_reported_mm[day]))
    expect(screen.getByTestId('irrigation-hud').hidden).toBe(false)
    expect(readout()).toBe(buildSceneState(sel.result, day).scientific.pondedWaterMm)
    expect(screen.getAllByTestId('timeline-irrigation-tick')).toHaveLength(sel.irrigation_events.length)

    fireEvent.click(screen.getByTestId('show-normal_reference'))
    const n = report.normal_reference.result
    expect(screen.getByTestId('decision-farm').getAttribute('data-run')).toBe('normal_reference')
    expect(screen.getByTestId('strategy-inspector').getAttribute('data-result')).toBe(n.result_sha256)
    const nd = n.daily.dates.indexOf(ev.date)
    expect(screen.getByTestId('inspector-day').getAttribute('data-date')).toBe(ev.date) // the date is kept across the switch
    expect(readout()).toBe(n.daily.water.ponded_water_mm[nd])
    expect(screen.getByTestId('irrigation-hud').hidden).toBe(true) // rainfed: no irrigation that day
    expect(screen.queryAllByTestId('timeline-irrigation-tick')).toHaveLength(0)
  })

  it('a candidate is executed in full on request and drives the farm; clicking an applied event moves the timeline', async () => {
    const { api, evaluateStrategy } = fakeApi()
    await open(api)
    await run()
    const c = report.candidates.find((x) => x.status === 'EVALUATED' && x.candidate_id !== report.selected_candidate_id)!
    fireEvent.click(screen.getByTestId(`inspect-${c.candidate_id}`))
    await waitFor(() => expect(screen.getByTestId('decision-farm').getAttribute('data-run')).toBe('inspected'))
    expect(evaluateStrategy).toHaveBeenCalledWith(expect.objectContaining({ strategy: c.strategy, context: report.request.context }), c.result_sha256, expect.anything())
    expect(screen.getByTestId('decision-farm').getAttribute('data-strategy')).toBe(c.candidate_id)
    const events = screen.queryAllByTestId('inspector-event')
    if (events.length) {
      fireEvent.click(events[1] ?? events[0])
      const target = report.baseline.irrigation_events[events[1] ? 1 : 0].date
      expect(screen.getByTestId('inspector-day').getAttribute('data-date')).toBe(target)
    }
  })

  it('the comparison table shows every run, NORMAL included, with the server deltas and economics', async () => {
    const { api } = fakeApi()
    await open(api)
    await run()
    for (const k of ['selected', 'baseline', 'normal_reference']) expect(screen.getByTestId(`comparison-row-${k}`)).toBeTruthy()
    const d = report.selected!.deltas_vs_normal.find((x) => x.id === 'dry_yield_t_ha')!
    expect(screen.getByTestId('comparison-row-selected').textContent).toContain(d.absolute!.toFixed(3))
    expect(screen.getByTestId('profit-selected').textContent).toContain(Math.round(Math.abs(report.selected!.economics_summary.estimated_net_profit_usd)).toLocaleString('en-US'))
  })

  it('editing the shared economic assumptions re-requests the same configuration with the new prices', async () => {
    const { api, runOptimization } = fakeApi()
    await open(api)
    await run()
    fireEvent.change(screen.getByTestId('eco-price_per_kg_usd'), { target: { value: '0.42' } })
    fireEvent.change(screen.getByTestId('eco-water'), { target: { value: '1.5' } })
    fireEvent.click(screen.getByTestId('eco-apply'))
    await waitFor(() => expect(runOptimization).toHaveBeenCalledTimes(2))
    const b = lastBody(runOptimization)
    expect(b.economics!.price_per_kg_usd).toBe(0.42)
    expect(b.water_cost).toEqual({ cost_per_mm_per_ha_usd: 1.5 })
    expect(b.season_water_budget_mm).toBe(runOptimization.mock.calls[0][0].season_water_budget_mm)
  })
})

describe('exports', () => {
  it('downloads each kind from the server with the same request; failures are reported', async () => {
    const save = vi.fn()
    const fetchImpl = vi.fn(async (kind: string, _body: OptimizationRequestBody) => ({ filename: `f_${kind}`, mediaType: 'text/plain', text: 'x' }))
    render(<DecisionExports request={{ season_water_budget_mm: 100 }} fetchImpl={fetchImpl as never} save={save} />)
    for (const k of ['strategy_json', 'candidates_csv', 'optimization_json', 'pareto_csv', 'comparison_report']) {
      fireEvent.click(screen.getByTestId(`dexport-${k}`))
      await waitFor(() => expect(screen.getByTestId('dexport-message').textContent).toBe(`Saved f_${k}`))
    }
    expect(fetchImpl.mock.calls.every((c) => c[1].season_water_budget_mm === 100)).toBe(true)
    expect(save).toHaveBeenCalledTimes(5)
    fetchImpl.mockRejectedValueOnce(new ApiRequestError('LOCAL_ONLY', 'remote'))
    fireEvent.click(screen.getByTestId('dexport-pareto_csv'))
    await waitFor(() => expect(screen.getByTestId('dexport-message').textContent).toContain('LOCAL_ONLY'))
  })
})
