import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { ComparisonApi } from '../api/comparisons'
import type { ComparisonReport, ComparisonRequestBody } from '../contracts/comparisonApi'
import { OverviewDashboard } from '../overview/OverviewDashboard'
import { overviewAt } from '../overview/overviewData'
import { clone, comparisonReport } from '../test-utils/fakes'
import { outcomeOf } from './labData'
import { DEFAULT_SETTINGS, requestFor, sameSettings, settingsError, settingsOfReport } from './labSettings'
import { RUN_ROWS, byDap, metricValue, transpirationAchieved } from './runMetrics'
import { explainDifference } from './RunComparison'
import { ScenarioLab } from './ScenarioLab'

/** The REAL recorded comparison report (three AquaCrop-OSPy runs, 2021-06-15, PaddyRice). Variants differ only in what the test changes. */
const report = comparisonReport

function fakeApi(make: (b: ComparisonRequestBody) => ComparisonReport = () => clone(report)) {
  const runComparison = vi.fn(async (b: ComparisonRequestBody) => make(b))
  const api: ComparisonApi = { runComparison: runComparison as unknown as ComparisonApi['runComparison'], fetchExport: vi.fn() as unknown as ComparisonApi['fetchExport'] }
  return { api, runComparison }
}
/** A report as the server would echo it for another planting date / crop (only the request echo is changed; values stay the recorded ones). */
function echoed(b: ComparisonRequestBody): ComparisonReport {
  const r = clone(report)
  r.request.planting_date = b.planting_date ?? null
  r.request.engine_crop = b.engine_crop ?? 'PaddyRice'
  r.request.scenarios = b.scenarios ?? ['normal', 'drought', 'excess_water']
  r.report_sha256 = `${report.report_sha256}-${b.planting_date ?? 'd'}-${b.engine_crop ?? 'p'}`
  r.comparison_id = `cmp_${b.planting_date ?? 'default'}_${b.engine_crop ?? 'PaddyRice'}`
  return r
}

describe('lab settings -> request', () => {
  it('untouched settings send {} (server defaults), changed ones only what differs', () => {
    expect(requestFor(DEFAULT_SETTINGS)).toEqual({})
    expect(requestFor({ plantingDate: '2020-07-01', engineCrop: 'PaddyRiceGDD', scenarios: ['drought', 'normal'] })).toEqual({ planting_date: '2020-07-01', engine_crop: 'PaddyRiceGDD', scenarios: ['normal', 'drought'] })
  })

  it('rejects dates outside the frozen weather window and runs without NORMAL', () => {
    expect(settingsError({ ...DEFAULT_SETTINGS, plantingDate: '2023-07-01' })).toContain('2023-06-15')
    expect(settingsError({ ...DEFAULT_SETTINGS, plantingDate: '2018-12-31' })).toContain('2019-01-01')
    expect(settingsError({ ...DEFAULT_SETTINGS, plantingDate: '' })).toContain('Choose')
    expect(settingsError({ ...DEFAULT_SETTINGS, scenarios: ['drought'] })).toContain('NORMAL')
    expect(settingsError(DEFAULT_SETTINGS)).toBeNull()
  })

  it('the settings of a report are read from the report itself', () => {
    expect(sameSettings(settingsOfReport(report), DEFAULT_SETTINGS)).toBe(true)
    expect(sameSettings(settingsOfReport(echoed({ engine_crop: 'PaddyRiceGDD' })), DEFAULT_SETTINGS)).toBe(false)
  })
})

describe('run metrics', () => {
  const normal = outcomeOf(report, 'normal')!
  it('server metrics by id; unavailable metrics are null, never zero', () => {
    expect(metricValue(normal, 'dry_yield_t_ha')).toBe(normal.result.summary.dry_yield_t_ha)
    const o = clone(normal)
    const m = o.metrics.find((x) => x.id === 'irrigation_water_productivity_kg_m3')!
    m.available = false
    m.value = null
    expect(metricValue(o, 'irrigation_water_productivity_kg_m3')).toBeNull()
  })

  it('transpiration achieved = sum Tr / sum Tr potential', () => {
    const w = normal.result.daily.water
    const v = transpirationAchieved(normal.result)!
    expect(v).toBeCloseTo(w.transpiration_mm.reduce((a, b) => a + b, 0) / w.transpiration_potential_mm.reduce((a, b) => a + b, 0), 12)
    expect(v).toBeGreaterThan(0.9)
  })

  it('byDap aligns by days after planting and leaves gaps as null', () => {
    const r = normal.result
    const a = byDap(r, r.daily.crop.biomass_g_m2, r.daily.dates.length + 5)
    expect(a[0]).toBe(r.daily.crop.biomass_g_m2[0])
    expect(a[r.daily.dates.length - 1]).toBe(r.daily.crop.biomass_g_m2[r.daily.dates.length - 1])
    expect(a.slice(r.daily.dates.length)).toEqual([null, null, null, null, null])
  })

  it('every comparison row reads a real value for the recorded outcomes', () => {
    for (const row of RUN_ROWS) expect(row.value(normal), row.id).not.toBeNull()
    expect(RUN_ROWS.find((r) => r.id === 'profit')!.value(normal)).toBe(normal.economics.profit_per_ha_usd)
  })

  it('the explanation quotes the numbers and never claims validation', () => {
    const t = explainDifference({ label: 'NORMAL', outcome: normal }, { label: 'DROUGHT', outcome: outcomeOf(report, 'drought')! }).join(' ')
    expect(t).toContain(normal.result.summary.dry_yield_t_ha.toFixed(2))
    expect(t).toContain('not field-validated or guaranteed')
    expect(t).not.toContain('planting years differ') // same planting date
    const later = clone(outcomeOf(report, 'normal')!)
    later.manifest.planting_date = '2020-07-01'
    expect(explainDifference({ label: 'A', outcome: normal }, { label: 'B', outcome: later }).join(' ')).toContain('planting years differ (2020 vs 2021)')
  })
})

describe('Scenario Lab with settings, comparison and daily twin', () => {
  const phase = () => screen.getByTestId('lab-status').getAttribute('data-phase')

  it('planting date and crop reach the request; the result is re-runnable only when settings change', async () => {
    const { api, runComparison } = fakeApi(echoed)
    render(<ScenarioLab api={api} />)
    fireEvent.change(screen.getByTestId('setup-planting'), { target: { value: '2020-07-01' } })
    fireEvent.change(screen.getByTestId('setup-crop'), { target: { value: 'PaddyRiceGDD' } })
    fireEvent.click(screen.getByTestId('setup-scenario-excess_water'))
    fireEvent.click(screen.getByTestId('lab-run'))
    await waitFor(() => expect(phase()).toBe('ready'))
    expect(runComparison).toHaveBeenCalledWith({ planting_date: '2020-07-01', engine_crop: 'PaddyRiceGDD', scenarios: ['normal', 'drought'] }, expect.anything())
    expect((screen.getByTestId('lab-run') as HTMLButtonElement).disabled).toBe(true)
    expect(screen.getByTestId('lab-run-settings').textContent).toContain('2020-07-01')
    fireEvent.change(screen.getByTestId('setup-crop'), { target: { value: 'PaddyRice' } })
    expect((screen.getByTestId('lab-run') as HTMLButtonElement).disabled).toBe(false)
  })

  it('an invalid date blocks the run and says why', () => {
    const { api, runComparison } = fakeApi()
    render(<ScenarioLab api={api} />)
    fireEvent.change(screen.getByTestId('setup-planting'), { target: { value: '2023-09-01' } })
    expect(screen.getByTestId('setup-error').textContent).toContain('2023-06-15')
    expect((screen.getByTestId('lab-run') as HTMLButtonElement).disabled).toBe(true)
    expect(runComparison).not.toHaveBeenCalled()
  })

  it('the daily twin of the active scenario is shown in the lab and follows the scenario switch', async () => {
    const { api } = fakeApi()
    render(<ScenarioLab api={api} />)
    fireEvent.click(screen.getByTestId('lab-run'))
    await waitFor(() => expect(phase()).toBe('ready'))
    const twin = screen.getByTestId('lab-twin')
    expect(twin.getAttribute('data-scenario')).toBe('normal')
    expect(within(twin).getByTestId('crop-panel')).toBeTruthy()
    fireEvent.click(screen.getByTestId('scenario-drought'))
    expect(screen.getByTestId('lab-twin').getAttribute('data-scenario')).toBe('drought')
    const d = outcomeOf(report, 'drought')!.result
    expect(Number(within(screen.getByTestId('lab-twin')).getByTestId('water-status').getAttribute('data-ponded'))).toBe(d.daily.water.ponded_water_mm[0])
  })

  it('two kept runs are compared side by side with values from each report', async () => {
    const { api } = fakeApi(echoed)
    render(<ScenarioLab api={api} />)
    fireEvent.click(screen.getByTestId('lab-run'))
    await waitFor(() => expect(phase()).toBe('ready'))
    fireEvent.click(screen.getByTestId('lab-keep'))
    expect((screen.getByTestId('lab-keep') as HTMLButtonElement).disabled).toBe(true)
    fireEvent.change(screen.getByTestId('setup-crop'), { target: { value: 'PaddyRiceGDD' } })
    fireEvent.click(screen.getByTestId('lab-run'))
    await waitFor(() => expect(screen.getByTestId('lab-run-settings').textContent).toContain('PaddyRiceGDD'))
    fireEvent.click(screen.getByTestId('lab-keep'))
    const table = screen.getByTestId('compare-table')
    expect(within(table).getAllByRole('columnheader')).toHaveLength(3) // metric + 2 runs
    expect(table.textContent).toContain('Run A')
    expect(table.textContent).toContain('Run B')
    expect(screen.getByTestId('compare-explain').textContent).toContain('not field-validated')
    expect(screen.getByTestId('compare-canopy')).toBeTruthy()
    fireEvent.click(screen.getAllByRole('button', { name: /Remove Run A/ })[0])
    expect(within(screen.getByTestId('compare-table')).getAllByRole('columnheader')).toHaveLength(2)
  })
})

describe('Agricultural overview', () => {
  it('loads the default season once and shows server values with their sources', async () => {
    const { api, runComparison } = fakeApi()
    render(<OverviewDashboard api={api} />)
    await waitFor(() => expect(screen.getByTestId('ov-status').getAttribute('data-phase')).toBe('ready'))
    expect(runComparison).toHaveBeenCalledTimes(1)
    expect(runComparison).toHaveBeenCalledWith({ scenarios: ['normal'] }, expect.anything())
    const n = outcomeOf(report, 'normal')!
    expect(Number(screen.getByTestId('ov-revenue').getAttribute('data-value'))).toBe(n.economics.gross_revenue_usd)
    expect(Number(screen.getByTestId('ov-profit').getAttribute('data-value'))).toBe(n.economics.profit_usd)
    expect(Number(screen.getByTestId('ov-cost').getAttribute('data-value'))).toBe(n.economics.total_cost_usd)
    expect(screen.getByTestId('ov-economics').textContent).toContain('ILLUSTRATIVE')
    expect(screen.getByTestId('ov-provenance').textContent).toContain('PROVISIONAL')
    expect(screen.getByTestId('ov-dap').textContent).toBe('Day 1')
  })

  it('the selected day drives the figures; weather and water values equal the contract', async () => {
    const { api } = fakeApi()
    render(<OverviewDashboard api={api} />)
    await waitFor(() => expect(screen.getByTestId('ov-status').getAttribute('data-phase')).toBe('ready'))
    await act(async () => fireEvent.change(screen.getByTestId('timeline-slider'), { target: { value: '52' } }))
    const n = outcomeOf(report, 'normal')!
    const ov = overviewAt(n, 52)
    expect(screen.getByTestId('ov-dap').textContent).toBe(`Day ${n.result.daily.crop.days_after_planting[52]}`)
    const tmax = ov.weatherDay.find((f) => f.label === 'Max temperature')!
    expect(tmax.value).toBe(n.result.daily.weather.tmax_c[52])
    expect(ov.water.find((f) => f.label === 'Standing water')!.value).toBe(n.result.daily.water.ponded_water_mm[52])
    expect(ov.water.find((f) => f.label === 'Season water input')!.value).toBeCloseTo(n.result.summary.rain_mm + n.result.summary.irrigation_to_field_mm, 9)
    expect(ov.weatherSeason.find((f) => f.label === 'Season rainfall')!.value).toBeCloseTo(n.result.summary.rain_mm, 6)
    expect(screen.getByTestId('ov-weather-day').textContent).toContain(n.result.daily.weather.tmax_c[52].toFixed(1))
  })

  it('a weather scenario and crop are requested with NORMAL as the reference; failures show no data', async () => {
    let fail = false
    const { api, runComparison } = fakeApi((b) => {
      if (fail) throw Object.assign(new Error('engine failed'), { code: 'ENGINE_ERROR' })
      return echoed(b)
    })
    render(<OverviewDashboard api={api} />)
    await waitFor(() => expect(screen.getByTestId('ov-status').getAttribute('data-phase')).toBe('ready'))
    fireEvent.change(screen.getByTestId('ov-scenario'), { target: { value: 'drought' } })
    fireEvent.change(screen.getByTestId('ov-crop-select'), { target: { value: 'PaddyRiceGDD' } })
    fireEvent.click(screen.getByTestId('ov-run'))
    await waitFor(() => expect(runComparison).toHaveBeenLastCalledWith({ engine_crop: 'PaddyRiceGDD', scenarios: ['normal', 'drought'] }, expect.anything()))
    await waitFor(() => expect(screen.getByTestId('ov-provenance').textContent).toContain('DROUGHT'))
    expect(screen.getByTestId('ov-provenance').textContent).toContain('synthetic rainfall change')
    fail = true
    fireEvent.click(screen.getByTestId('ov-run'))
    await screen.findByTestId('ov-error')
    expect(screen.queryByTestId('ov-economics')).toBeNull()
  })
})
