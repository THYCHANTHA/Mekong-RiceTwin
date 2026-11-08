import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ComparisonApi } from '../api/comparisons'
import { ApiRequestError } from '../api/simulations'
import type { ComparisonReport, ComparisonRequestBody } from '../contracts/comparisonApi'
import { comparisonReport as report, clone, deferred } from '../test-utils/fakes'
import { ScenarioLab } from './ScenarioLab'
import { comparisonReducer } from './useComparisonRun'

// jsdom has no WebGL: the 3D scene shows its "WebGL unavailable" message while everything else (timeline, panels, charts) is real.
beforeEach(() => {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null as never)
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

function fakeApi(over: Partial<{ run: (b: ComparisonRequestBody) => Promise<ComparisonReport> }> = {}) {
  const runComparison = vi.fn((b: ComparisonRequestBody) => (over.run ? over.run(b) : Promise.resolve(clone(report))))
  const fetchExport = vi.fn()
  const api: ComparisonApi = { runComparison: runComparison as unknown as ComparisonApi['runComparison'], fetchExport: fetchExport as unknown as ComparisonApi['fetchExport'] }
  return { api, runComparison, fetchExport }
}
const phase = () => screen.getByTestId('lab-status').getAttribute('data-phase')
const loaded = async () => waitFor(() => expect(phase()).toBe('ready'))
const openAndRun = async (api: ComparisonApi) => {
  render(<ScenarioLab api={api} />)
  fireEvent.click(screen.getByTestId('lab-run'))
  await loaded()
}
const setDay = (i: number) => fireEvent.change(screen.getByTestId('timeline-slider'), { target: { value: String(i) } })
const selectedDate = () => screen.getByTestId('selected-date').getAttribute('data-iso')

describe('the laboratory opens idle and runs the three scenarios on request', () => {
  it('shows an explanation, runs nothing by itself, and carries the model and stress-test disclosure', () => {
    const { api, runComparison } = fakeApi()
    render(<ScenarioLab api={api} />)
    expect(phase()).toBe('idle')
    expect(runComparison).not.toHaveBeenCalled()
    const idle = screen.getByTestId('lab-idle').textContent!
    expect(idle).toContain('controlled stress tests')
    expect(idle).toContain('PROVISIONAL')
    expect(idle).toContain('not forecasts')
    expect((screen.getByTestId('lab-clear') as HTMLButtonElement).disabled).toBe(true)
  })

  it('Run sends ONE request, shows a loading indicator, then the dashboard with all three scenarios', async () => {
    const d = deferred<ComparisonReport>()
    const { api, runComparison } = fakeApi({ run: () => d.promise })
    render(<ScenarioLab api={api} />)
    fireEvent.click(screen.getByTestId('lab-run'))
    fireEvent.click(screen.getByTestId('lab-run'))
    fireEvent.click(screen.getByTestId('lab-run'))
    expect(runComparison).toHaveBeenCalledTimes(1)
    expect(screen.getByTestId('lab-loading').textContent).toContain('Running the three scenarios')
    expect((screen.getByTestId('lab-run') as HTMLButtonElement).disabled).toBe(true)
    expect(phase()).toBe('loading')
    await act(async () => d.resolve(clone(report)))
    await loaded()
    expect(screen.queryByTestId('lab-loading')).toBeNull()
    for (const id of ['normal', 'drought', 'excess_water']) expect(screen.getByTestId(`scenario-${id}`)).toBeTruthy()
    expect(screen.getByTestId('lab-status').textContent).toContain(report.comparison_id)
    for (const id of ['chart-yield', 'chart-water-balance', 'chart-biomass', 'chart-canopy', 'chart-ponding', 'chart-cumulative-et', 'chart-cumulative-rain', 'chart-economics']) expect(screen.getByTestId(id), id).toBeTruthy()
    for (const id of ['lab-notices', 'comparison-table', 'economics', 'exports', 'kpis', 'lab-farm']) expect(screen.getByTestId(id), id).toBeTruthy()
  })

  it('the first run requests the default configuration (NORMAL, DROUGHT, EXCESS WATER, default economics)', async () => {
    const { api, runComparison } = fakeApi()
    await openAndRun(api)
    expect(runComparison).toHaveBeenCalledWith({}, expect.anything())
  })
})

describe('failure shows an error and NO data', () => {
  it.each([['WEATHER_DATA_UNAVAILABLE', 'the weather data cannot be used'], ['ENGINE_UNAVAILABLE', 'aquacrop could not be imported'], ['LOCAL_ONLY', 'only from this machine'], ['SIMULATION_TIMEOUT', 'did not finish within 120 s'], ['PROVENANCE_MISMATCH', 'a result is inconsistent']])('%s', async (code, message) => {
    const { api } = fakeApi({ run: async () => Promise.reject(new ApiRequestError(code, message, 503)) })
    render(<ScenarioLab api={api} />)
    fireEvent.click(screen.getByTestId('lab-run'))
    const card = await screen.findByTestId('lab-error')
    expect(card.getAttribute('data-code')).toBe(code)
    expect(screen.getByTestId('lab-error-message').textContent).toContain(message)
    expect(card.textContent).toContain('Nothing is substituted')
    for (const id of ['kpis', 'lab-farm', 'comparison-table', 'chart-yield', 'economics', 'exports', 'scenario-selector']) expect(screen.queryByTestId(id), id).toBeNull()
    expect(phase()).toBe('error')
  })

  it('Try again repeats the request and recovers', async () => {
    let n = 0
    const { api, runComparison } = fakeApi({ run: async () => (++n === 1 ? Promise.reject(new ApiRequestError('ENGINE_ERROR', 'the crop engine failed', 500)) : clone(report)) })
    render(<ScenarioLab api={api} />)
    fireEvent.click(screen.getByTestId('lab-run'))
    fireEvent.click(await screen.findByTestId('lab-retry'))
    await loaded()
    expect(runComparison).toHaveBeenCalledTimes(2)
    expect(screen.getByTestId('kpis')).toBeTruthy()
  })
})

describe('scenario switching drives ONE 3D scene and every panel from the same state', () => {
  it('starts on NORMAL; switching changes the KPIs, the 3D scenario marker and the daily values, from the returned results', async () => {
    await openAndRun(fakeApi().api)
    expect(screen.getByTestId('kpis').getAttribute('data-scenario')).toBe('normal')
    expect(screen.getByTestId('lab-farm').getAttribute('data-scenario')).toBe('normal')
    const yieldOf = (id: string) => report.outcomes.find((o) => o.manifest.scenario_id === id)!.result.summary.dry_yield_t_ha
    expect(screen.getByTestId('kpi-dry_yield_t_ha-value').getAttribute('data-raw')).toBe(String(yieldOf('normal')))
    fireEvent.click(screen.getByTestId('scenario-drought'))
    expect(screen.getByTestId('kpis').getAttribute('data-scenario')).toBe('drought')
    expect(screen.getByTestId('lab-farm').getAttribute('data-scenario')).toBe('drought')
    expect(screen.getByTestId('kpi-dry_yield_t_ha-value').getAttribute('data-raw')).toBe(String(yieldOf('drought')))
    expect(screen.getByTestId('scenario-drought').getAttribute('aria-checked')).toBe('true')
    expect(screen.getByTestId('prov-scenario').textContent).toBe('drought')
    fireEvent.click(screen.getByTestId('scenario-excess_water'))
    expect(screen.getByTestId('kpi-dry_yield_t_ha-value').getAttribute('data-raw')).toBe(String(yieldOf('excess_water')))
    expect(screen.getByTestId('prov-scenario').textContent).toBe('excess_water')
  })

  it('the selected DATE is kept when the scenario changes, and the day panel shows the NEW scenario\'s values for that date', async () => {
    await openAndRun(fakeApi().api)
    setDay(50)
    const date = report.series.dates[50]
    expect(selectedDate()).toBe(date)
    const pondedOf = (id: string) => {
      const o = report.outcomes.find((x) => x.manifest.scenario_id === id)!
      return o.result.daily.water.ponded_water_mm[o.result.daily.dates.indexOf(date)]
    }
    expect(screen.getByTestId('val-ponded').textContent).toBe(`${pondedOf('normal').toFixed(1)} mm`)
    fireEvent.click(screen.getByTestId('scenario-drought'))
    expect(selectedDate()).toBe(date) // same calendar date
    expect(screen.getByTestId('val-ponded').textContent).toBe(`${pondedOf('drought').toFixed(1)} mm`)
    expect(screen.getByTestId('water-depth-readout').getAttribute('data-mm')).toBe(String(pondedOf('drought')))
    fireEvent.click(screen.getByTestId('scenario-excess_water'))
    expect(selectedDate()).toBe(date)
    expect(screen.getByTestId('val-ponded').textContent).toBe(`${pondedOf('excess_water').toFixed(1)} mm`)
    expect(pondedOf('drought')).not.toBe(pondedOf('excess_water'))
  })

  it('the charts mark the same date as the 3D day panel, and clicking a chart changes the selected day for everything', async () => {
    await openAndRun(fakeApi().api)
    setDay(30)
    for (const id of ['chart-biomass', 'chart-canopy', 'chart-ponding', 'chart-cumulative-et']) expect(screen.getByTestId(`${id}-marker`).getAttribute('data-date'), id).toBe(report.series.dates[30])
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({ left: 0, top: 0, width: 1000, height: 400, right: 1000, bottom: 400, x: 0, y: 0, toJSON: () => ({}) })
    const plot = screen.getByTestId('chart-ponding-plot')
    fireEvent.pointerMove(plot, { clientX: 500, pointerId: 1 })
    fireEvent.click(plot, { clientX: 500 })
    const picked = screen.getByTestId('chart-ponding-tooltip').getAttribute('style') // tooltip exists while hovering
    expect(picked).toBeTruthy()
    await waitFor(() => expect(selectedDate()).not.toBe(report.series.dates[30]))
    expect(screen.getByTestId('chart-biomass-marker').getAttribute('data-date')).toBe(selectedDate())
    expect(screen.getByTestId('day-counter').textContent).toMatch(/^Day \d+ of 104$/)
  })

  it('the same-date readouts under the charts are the three scenarios\' values from the aligned series', async () => {
    await openAndRun(fakeApi().api)
    setDay(60)
    const ro = screen.getByTestId('chart-ponding-readout').textContent!
    for (const o of report.outcomes) {
      const v = o.result.daily.water.ponded_water_mm[60]
      expect(ro).toContain(`${v.toFixed(v >= 100 ? 0 : 1).replace(/\.0$/, '')} mm`)
    }
    expect(screen.getByTestId('chart-ponding-readout').getAttribute('data-date')).toBe(report.series.dates[60])
  })

  it('the timeline controls and the plot inspector keep working across scenario switches (one selected state)', async () => {
    await openAndRun(fakeApi().api)
    fireEvent.click(screen.getByTestId('plot-button-P3'))
    setDay(40)
    fireEvent.click(screen.getByTestId('scenario-drought'))
    expect(screen.getByTestId('plot-id').textContent).toBe('P3') // plot selection survives
    expect(screen.getByTestId('plot-ponded').textContent).toBe(screen.getByTestId('val-ponded').textContent)
    fireEvent.click(screen.getByTestId('btn-next'))
    expect(selectedDate()).toBe(report.series.dates[41])
    fireEvent.click(screen.getByTestId('btn-reset'))
    expect(selectedDate()).toBe(report.series.dates[0])
  })

  it('a season that ends earlier keeps the nearest valid day instead of crashing', async () => {
    const short = clone(report)
    const o = short.outcomes[1]
    const n = 90
    for (const g of ['weather', 'crop', 'water'] as const) for (const k of Object.keys(o.result.daily[g])) (o.result.daily[g] as unknown as Record<string, unknown[]>)[k] = (o.result.daily[g] as unknown as Record<string, unknown[]>)[k].slice(0, n)
    o.result.daily.dates = o.result.daily.dates.slice(0, n)
    await openAndRun(fakeApi({ run: async () => short }).api)
    setDay(100)
    fireEvent.click(screen.getByTestId('scenario-drought'))
    expect(selectedDate()).toBe(short.outcomes[1].result.daily.dates[n - 1])
    expect(screen.getByTestId('day-counter').textContent).toBe(`Day ${n} of ${n}`)
  })

  it('a NEW run starts again at day 1 while switching scenarios does not', async () => {
    const { api } = fakeApi()
    await openAndRun(api)
    setDay(70)
    fireEvent.click(screen.getByTestId('lab-clear'))
    expect(phase()).toBe('idle')
    fireEvent.click(screen.getByTestId('lab-run'))
    await loaded()
    expect(selectedDate()).toBe(report.series.dates[0])
  })
})

describe('economics refresh happens in place', () => {
  it('Apply re-requests with the new assumptions, keeps the report and the selected day on screen, and updates only the economics', async () => {
    const changed = clone(report)
    changed.economics_inputs = { ...changed.economics_inputs, price_per_kg_usd: 0.6 }
    changed.economics_inputs_are_defaults = false
    changed.outcomes.forEach((o) => {
      o.economics = { ...o.economics, price_per_kg_usd: 0.6, gross_revenue_usd: o.economics.harvest_quantity_kg * 0.6, profit_usd: o.economics.harvest_quantity_kg * 0.6 - o.economics.total_cost_usd }
    })
    const d = deferred<ComparisonReport>()
    let calls = 0
    const { api, runComparison } = fakeApi({ run: () => (++calls === 1 ? Promise.resolve(clone(report)) : d.promise) })
    await openAndRun(api)
    setDay(33)
    fireEvent.click(screen.getByTestId('scenario-drought'))
    fireEvent.change(screen.getByTestId('econ-price'), { target: { value: '0.6' } })
    fireEvent.click(screen.getByTestId('econ-apply'))
    expect(runComparison).toHaveBeenCalledTimes(2)
    expect(runComparison.mock.calls[1][0]).toMatchObject({ economics: { price_per_kg_usd: 0.6, currency: 'USD', yield_basis: 'dry' } })
    expect(screen.getByTestId('kpis')).toBeTruthy() // the dashboard stays while recalculating
    expect(screen.queryByTestId('lab-loading')).toBeNull()
    expect(screen.getByTestId('lab-status').textContent).toContain('recalculating economics')
    expect((screen.getByTestId('econ-apply') as HTMLButtonElement).disabled).toBe(true)
    await act(async () => d.resolve(changed))
    await waitFor(() => expect(screen.getByTestId('econ-revenue-normal').getAttribute('data-raw')).toBe(String(changed.outcomes[0].economics.gross_revenue_usd)))
    expect(selectedDate()).toBe(report.series.dates[33]) // not reset
    expect(screen.getByTestId('kpis').getAttribute('data-scenario')).toBe('drought') // not reset
    expect(screen.getByTestId('econ-statement').textContent).toContain('set by you')
    expect(screen.getByTestId('kpi-dry_yield_t_ha-value').getAttribute('data-raw')).toBe(String(report.outcomes[1].result.summary.dry_yield_t_ha)) // agriculture unchanged
  })

  it('a failed refresh keeps the previous report and says the economics were not recalculated', async () => {
    let calls = 0
    const { api } = fakeApi({ run: async () => (++calls === 1 ? clone(report) : Promise.reject(new ApiRequestError('NETWORK', 'The simulation server could not be reached.'))) })
    await openAndRun(api)
    fireEvent.click(screen.getByTestId('econ-apply'))
    await waitFor(() => expect(screen.getByTestId('econ-error').textContent).toContain('NETWORK'))
    expect(screen.getByTestId('kpis')).toBeTruthy()
    expect(phase()).toBe('ready')
  })
})

describe('exports from the page', () => {
  it('downloads the summary CSV through the server using the request that produced the report', async () => {
    const text = '# header\nscenario_id\nnormal\n'
    const f = vi.fn(async () => new Response(text, { status: 200, headers: { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': 'attachment; filename="mekong_ricetwin_summary_csv_cmp_1.csv"' } }))
    vi.stubGlobal('fetch', f)
    const blobs: Blob[] = []
    ;(URL as unknown as { createObjectURL: (b: Blob) => string }).createObjectURL = vi.fn((b: Blob) => (blobs.push(b), 'blob:x'))
    ;(URL as unknown as { revokeObjectURL: () => void }).revokeObjectURL = vi.fn()
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined)
    await openAndRun(fakeApi().api)
    fireEvent.click(screen.getByTestId('export-summary_csv'))
    await waitFor(() => expect(screen.getByTestId('export-message').textContent).toContain('mekong_ricetwin_summary_csv_cmp_1.csv'))
    expect(f).toHaveBeenCalledTimes(1)
    expect((f.mock.calls[0] as unknown as [string])[0]).toBe('/api/comparisons/export/summary_csv')
    expect(JSON.parse((f.mock.calls[0] as unknown as [string, RequestInit])[1].body as string)).toEqual({})
    expect(click).toHaveBeenCalledTimes(1)
    expect(await blobs[0].text()).toBe(text)
  })
})

describe('comparisonReducer', () => {
  const req = {} as ComparisonRequestBody
  it('idle -> loading -> ready; a second start is ignored; clear resets', () => {
    let s = comparisonReducer({ phase: 'idle' }, { type: 'start', request: req })
    expect(s.phase).toBe('loading')
    expect(comparisonReducer(s, { type: 'start', request: req })).toBe(s)
    s = comparisonReducer(s, { type: 'succeed', request: req, report, fresh: true })
    expect(s).toMatchObject({ phase: 'ready', refreshing: false })
    expect(comparisonReducer(s, { type: 'clear' })).toEqual({ phase: 'idle' })
  })
  it('a failed first run holds no report; a failed refresh keeps it with an error', () => {
    const failed = comparisonReducer(comparisonReducer({ phase: 'idle' }, { type: 'start', request: req }), { type: 'fail', request: req, code: 'X', message: 'm', details: [] })
    expect(failed).toMatchObject({ phase: 'error', code: 'X' })
    expect('report' in failed).toBe(false)
    const ready = comparisonReducer(comparisonReducer({ phase: 'idle' }, { type: 'start', request: req }), { type: 'succeed', request: req, report, fresh: true })
    const refreshing = comparisonReducer(ready, { type: 'refresh', request: req })
    expect(refreshing).toMatchObject({ refreshing: true })
    expect(comparisonReducer(refreshing, { type: 'fail', request: req, code: 'N', message: 'm', details: [] })).toMatchObject({ phase: 'ready', refreshing: false, refreshError: { code: 'N' } })
  })
  it('a refresh keeps the run id (the scene is not rebuilt); a new run gets a new one', () => {
    const a = comparisonReducer(comparisonReducer({ phase: 'idle' }, { type: 'start', request: req }), { type: 'succeed', request: req, report, fresh: true }) as Extract<ReturnType<typeof comparisonReducer>, { phase: 'ready' }>
    const refreshed = comparisonReducer(comparisonReducer(a, { type: 'refresh', request: req }), { type: 'succeed', request: req, report, fresh: false }) as typeof a
    expect(refreshed.runId).toBe(a.runId)
    const b = comparisonReducer(comparisonReducer({ phase: 'idle' }, { type: 'start', request: req }), { type: 'succeed', request: req, report, fresh: true }) as typeof a
    expect(b.runId).toBeGreaterThan(a.runId)
  })
})
