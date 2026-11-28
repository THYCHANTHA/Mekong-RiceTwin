import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ExportFile } from '../api/comparisons'
import { ApiRequestError } from '../api/simulations'
import { comparisonReport as r, clone, deferred } from '../test-utils/fakes'
import { AgriculturalKPIs, formatDelta, formatMetric } from './AgriculturalKPIs'
import { EconomicsComparison, parseEconomicsForm } from './EconomicsComparison'
import { ExportButtons } from './ExportButtons'
import { GroupedBarChart } from './GroupedBarChart'
import { LabNotices } from './LabNotices'
import { LineChart } from './LineChart'
import { ScenarioComparison } from './ScenarioComparison'
import { ScenarioSelector } from './ScenarioSelector'
import { WATER_BALANCE_IDS, economicsGroups, metricGroups, metricOf } from './labData'

afterEach(() => vi.restoreAllMocks())

describe('LineChart', () => {
  const dates = ['2021-06-15', '2021-06-16', '2021-06-17', '2021-06-18']
  const series = [
    { scenario: 'normal' as const, values: [1, 2, 3, 4] },
    { scenario: 'drought' as const, values: [1, 2, null, null] },
    { scenario: 'excess_water' as const, values: [1, 3, 5, 6] },
  ]
  const base = { testId: 'c', title: 'Test', unit: 'mm', description: 'd', dates, series }

  it('draws one line per scenario, with a distinct dash, a legend and a readout for the selected date', () => {
    render(<LineChart {...base} selectedDate="2021-06-16" />)
    for (const s of ['normal', 'drought', 'excess_water']) expect(screen.getByTestId(`c-line-${s}`)).toBeTruthy()
    expect(screen.getByTestId('c-line-normal').getAttribute('stroke-dasharray')).toBeNull()
    expect(screen.getByTestId('c-line-drought').getAttribute('stroke-dasharray')).toBeTruthy()
    expect(screen.getByTestId('c-line-excess_water').getAttribute('stroke-dasharray')).not.toBe(screen.getByTestId('c-line-drought').getAttribute('stroke-dasharray'))
    expect(screen.getAllByRole('list', { name: /Legend/ })[0].querySelectorAll('li').length).toBe(3)
    expect(screen.getByTestId('c-marker').getAttribute('data-date')).toBe('2021-06-16')
    expect(screen.getByTestId('c-readout').textContent).toContain('Normal 2 mm')
    expect(screen.getByTestId('c-readout').textContent).toContain('Excess water 3 mm')
  })

  it('a series that ends early is shorter (gap), and the readout says "no record" instead of 0', () => {
    render(<LineChart {...base} selectedDate="2021-06-18" />)
    const d = screen.getByTestId('c-line-drought').getAttribute('d') ?? ''
    expect((d.match(/M/g) ?? []).length).toBe(1)
    expect(d.split('L').length).toBe(2) // only the two real points
    expect(screen.getByTestId('c-readout').textContent).toContain('Drought no record')
    expect(screen.getByTestId('c-readout').textContent).not.toContain('Drought 0')
  })

  it('shows an explicit message when there is nothing to draw', () => {
    render(<LineChart {...base} series={[{ scenario: 'normal', values: [null, null, null, null] }]} selectedDate={null} />)
    expect(screen.getByTestId('c-empty').textContent).toContain('No data available')
  })

  it('hover shows a same-date tooltip and a click selects that date', () => {
    const select = vi.fn()
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({ left: 0, top: 0, width: 1000, height: 400, right: 1000, bottom: 400, x: 0, y: 0, toJSON: () => ({}) })
    render(<LineChart {...base} selectedDate={null} onSelectDate={select} />)
    const plot = screen.getByTestId('c-plot')
    fireEvent.pointerMove(plot, { clientX: 1000, pointerId: 1 }) // far right -> last date
    expect(screen.getByTestId('c-tooltip').textContent).toContain('2021-06-18')
    expect(screen.getByTestId('c-tooltip').textContent).toContain('Drought: no record')
    fireEvent.click(plot, { clientX: 1000 })
    expect(select).toHaveBeenCalledWith('2021-06-18')
    fireEvent.click(plot, { clientX: 0 })
    expect(select).toHaveBeenLastCalledWith('2021-06-15') // a click uses its own position, with or without a preceding hover
    fireEvent.pointerLeave(plot)
    expect(screen.queryByTestId('c-tooltip')).toBeNull()
  })

  it('direct end labels never collide even when the final values are almost identical', () => {
    const close = [{ scenario: 'normal' as const, values: [5, 5.0] }, { scenario: 'drought' as const, values: [5, 5.01] }, { scenario: 'excess_water' as const, values: [5, 5.02] }]
    const { container } = render(<LineChart {...base} dates={['a', 'b']} series={close} selectedDate={null} />)
    const ys = [...container.querySelectorAll('text.endlabel')].map((t) => Number(/,([\d.]+)\)/.exec(t.parentElement!.getAttribute('transform') ?? '')?.[1]))
    expect(ys.length).toBe(3)
    const sorted = [...ys].sort((a, b) => a - b)
    expect(sorted[1] - sorted[0]).toBeGreaterThanOrEqual(12.9)
    expect(sorted[2] - sorted[1]).toBeGreaterThanOrEqual(12.9)
  })

  it('the value axis starts at zero when asked (amounts), with a reference line', () => {
    const { container } = render(<LineChart {...base} zero referenceLines={[{ value: 150, label: 'bund 150 mm' }]} selectedDate={null} />)
    const ticks = [...container.querySelectorAll('text.tick')].map((t) => t.textContent)
    expect(ticks).toContain('0')
    expect(container.textContent).toContain('bund 150 mm')
  })
})

describe('GroupedBarChart', () => {
  it('draws one bar per scenario with its value, and the differences from NORMAL only on stress-test bars', () => {
    render(<GroupedBarChart testId="b" title="Yield" description="d" groups={metricGroups(r, ['dry_yield_t_ha'])} digits={2} showDeltas />)
    for (const o of r.outcomes) expect(Number(screen.getByTestId(`b-dry_yield_t_ha-${o.manifest.scenario_id}`).getAttribute('data-value'))).toBe(o.result.summary.dry_yield_t_ha)
    expect(screen.queryByTestId('b-dry_yield_t_ha-normal-delta')).toBeNull()
    expect(screen.getByTestId('b-dry_yield_t_ha-drought-delta').textContent).toMatch(/^-5\d\.\d %$/)
    expect(screen.getByTestId('b-dry_yield_t_ha-excess_water-delta').textContent).toMatch(/^\+0\.\d %$/)
  })

  it('bar heights are proportional to the values on a zero baseline', () => {
    const { container } = render(<GroupedBarChart testId="b" title="Water" description="d" groups={metricGroups(r, WATER_BALANCE_IDS)} digits={0} />)
    const hOf = (id: string) => Number(container.querySelector(`[data-testid="b-total_rainfall_mm-${id}"]`)!.getAttribute('height'))
    const rain = (id: string) => metricOf(r.outcomes.find((o) => o.manifest.scenario_id === id)!, 'total_rainfall_mm')!.value!
    expect(hOf('excess_water') / hOf('normal')).toBeCloseTo(rain('excess_water') / rain('normal'), 2)
    expect(hOf('drought') / hOf('normal')).toBeCloseTo(rain('drought') / rain('normal'), 2)
  })

  it('an unavailable value is "n/a" with no bar (never a zero bar)', () => {
    const { container } = render(<GroupedBarChart testId="b" title="Irr" description="d" groups={metricGroups(r, ['irrigation_water_productivity_kg_m3'])} />)
    expect(screen.getByTestId('b-empty').textContent).toContain('No data available')
    expect(container.querySelectorAll('rect').length).toBe(0)
    const mixed = metricGroups(r, ['dry_yield_t_ha'])
    mixed[0].bars[1] = { ...mixed[0].bars[1], value: null, reason: 'x' }
    const { container: c2 } = render(<GroupedBarChart testId="m" title="Mixed" description="d" groups={mixed} />)
    expect(c2.querySelector('[data-testid="m-dry_yield_t_ha-drought"]')?.tagName.toLowerCase()).toBe('text')
    expect(c2.querySelector('[data-testid="m-dry_yield_t_ha-drought"]')?.textContent).toBe('n/a')
    expect(c2.querySelectorAll('rect').length).toBe(2)
  })

  it('negative values (a loss) extend below the zero baseline', () => {
    const groups = economicsGroups(r)
    groups[2].bars[1] = { ...groups[2].bars[1], value: -250 }
    const { container } = render(<GroupedBarChart testId="e" title="USD" description="d" groups={groups} digits={0} />)
    const neg = container.querySelector('[data-testid="e-profit_usd-drought"]')!
    const pos = container.querySelector('[data-testid="e-profit_usd-normal"]')!
    expect(Number(neg.getAttribute('y'))).toBeGreaterThan(Number(pos.getAttribute('y')) + Number(pos.getAttribute('height')) - 1)
    expect(container.querySelector('line.baseline')).toBeTruthy()
  })

  it('has a legend naming all three scenarios', () => {
    render(<GroupedBarChart testId="b" title="Yield" description="d" groups={metricGroups(r, ['dry_yield_t_ha'])} />)
    const items = within(screen.getByRole('list', { name: /Legend/ })).getAllByRole('listitem').map((l) => l.textContent)
    expect(items).toEqual(['NORMAL', 'DROUGHT', 'EXCESS WATER'])
  })
})

describe('ScenarioSelector', () => {
  it('is a radio group with the active scenario checked, and clicking selects without running anything', () => {
    const onSelect = vi.fn()
    render(<ScenarioSelector report={r} active="drought" onSelect={onSelect} />)
    expect(screen.getByRole('radiogroup')).toBeTruthy()
    expect(screen.getByTestId('scenario-drought').getAttribute('aria-checked')).toBe('true')
    expect(screen.getByTestId('scenario-normal').getAttribute('aria-checked')).toBe('false')
    fireEvent.click(screen.getByTestId('scenario-excess_water'))
    expect(onSelect).toHaveBeenCalledWith('excess_water')
  })

  it('shows each scenario\'s returned yield and its difference from NORMAL', () => {
    render(<ScenarioSelector report={r} active="normal" onSelect={() => undefined} />)
    for (const o of r.outcomes) expect(screen.getByTestId(`scenario-${o.manifest.scenario_id}-yield`).textContent).toContain(o.result.summary.dry_yield_t_ha.toFixed(2))
    expect(screen.getByTestId('scenario-drought-yield').textContent).toMatch(/-5\d\.\d % vs NORMAL/)
    expect(screen.getByTestId('scenario-normal-yield').textContent).not.toContain('vs NORMAL')
    expect(screen.getByTestId('scenario-drought').textContent).toContain('Stress test')
    expect(screen.getByTestId('scenario-normal').textContent).toContain('Baseline reference')
  })
})

describe('AgriculturalKPIs', () => {
  it('shows the returned values with the baseline-relative differences', () => {
    render(<AgriculturalKPIs outcome={r.outcomes[1]} />)
    const y = r.outcomes[1].result.summary.dry_yield_t_ha
    expect(screen.getByTestId('kpi-dry_yield_t_ha-value').getAttribute('data-raw')).toBe(String(y))
    expect(screen.getByTestId('kpi-dry_yield_t_ha-value').textContent).toBe(`${y.toFixed(2)} t/ha`)
    expect(screen.getByTestId('kpi-dry_yield_t_ha-delta').textContent).toMatch(/-5\d\.\d % vs NORMAL/)
    expect(screen.getByTestId('kpi-total_runoff_mm-delta').textContent).toBe('-100 % vs NORMAL')
    expect(screen.getByTestId('kpis').getAttribute('data-scenario')).toBe('drought')
  })

  it('NORMAL is the reference; an unavailable indicator is shown as unavailable with its reason', () => {
    render(<AgriculturalKPIs outcome={r.outcomes[0]} />)
    expect(screen.getByTestId('kpi-dry_yield_t_ha-delta').textContent).toBe('reference')
    expect(screen.getByTestId('kpi-irrigation_water_productivity_kg_m3-value').textContent).toBe('unavailable')
    expect(screen.getByTestId('kpi-irrigation_water_productivity_kg_m3-value').getAttribute('data-available')).toBe('false')
    expect(screen.getByTestId('kpi-irrigation_water_productivity_kg_m3-reason').textContent).toContain('no irrigation was applied')
  })

  it('formatters never invent a value', () => {
    const m = metricOf(r.outcomes[0], 'dry_yield_t_ha')!
    expect(formatMetric({ ...m, available: false, value: null })).toBe('unavailable')
    expect(formatDelta({ id: 'x', absolute: 3, absolute_unavailable_reason: null, percent: null, percent_unavailable_reason: 'zero' }, false)).toContain('percent n/a')
    expect(formatDelta(undefined, false)).toBe('n/a')
  })
})

describe('ScenarioComparison', () => {
  it('lists every metric for every scenario from the report and flags unavailable cells', () => {
    render(<ScenarioComparison report={r} />)
    expect(screen.getByTestId('comparison-table').querySelectorAll('tbody tr').length).toBeGreaterThanOrEqual(12)
    expect(screen.getByTestId('cmp-dry_yield_t_ha-drought').textContent).toContain('t/ha')
    expect(screen.getByTestId('cmp-total_rainfall_mm-excess_water').textContent).toContain('1,796')
    expect(screen.getByTestId('cmp-irrigation_water_productivity_kg_m3-normal').getAttribute('data-available')).toBe('false')
    expect(screen.getByTestId('cmp-irrigation_water_productivity_kg_m3-normal').textContent).toContain('unavailable')
  })

  it('the manifest panel shows the transformation, weather hashes and result hashes per scenario', () => {
    render(<ScenarioComparison report={r} />)
    for (const e of r.manifest.entries) {
      const row = screen.getByTestId(`manifest-${e.scenario_id}`)
      expect(row.textContent).toContain(e.original_weather_sha256.slice(0, 10))
      expect(row.textContent).toContain(e.result_sha256.slice(0, 10))
      expect(row.textContent).toContain(e.planting_date)
    }
    expect(screen.getByTestId('manifest-drought').textContent).toContain('2021-07-14 to 2021-08-28')
    expect(screen.getByTestId('manifest-panel').textContent).toContain('AquaCrop-OSPy 3.1.0')
    expect(screen.getByTestId('manifest-drought-transformed').getAttribute('title')).toBe(r.manifest.entries[1].transformed_weather_sha256)
  })
})

describe('LabNotices', () => {
  it('keeps the stress-test, PROVISIONAL and no-flood-damage statements visible', () => {
    render(<LabNotices report={r} />)
    expect(screen.getByTestId('notice-stress').textContent).toContain('CONTROLLED STRESS-TEST SCENARIOS')
    expect(screen.getByTestId('notice-stress').textContent).toContain('not weather forecasts')
    expect(screen.getByTestId('notice-model').textContent).toContain('PROVISIONAL')
    expect(screen.getByTestId('notice-model').textContent).toContain('AquaCrop-OSPy 3.1.0')
    expect(screen.getByTestId('notice-flood').textContent).toContain('Flood damage is NOT simulated and NOT claimed')
    // Day 11: the measured limitation of the engine is visible next to the scenario comparison
    const weather = screen.getByTestId('notice-weather')
    expect(weather.getAttribute('role')).toBe('note')
    expect(weather.textContent).toContain('only through water stress')
    expect(weather.textContent).toContain('same simulated yield')
  })
})

describe('EconomicsComparison', () => {
  it('shows the server-calculated values and labels them as illustrative placeholders', () => {
    render(<EconomicsComparison report={r} onApply={() => undefined} busy={false} error={null} />)
    for (const o of r.outcomes) {
      expect(screen.getByTestId(`econ-revenue-${o.manifest.scenario_id}`).getAttribute('data-raw')).toBe(String(o.economics.gross_revenue_usd))
      expect(screen.getByTestId(`econ-profit-${o.manifest.scenario_id}`).getAttribute('data-raw')).toBe(String(o.economics.profit_usd))
    }
    const s = screen.getByTestId('econ-statement').textContent!
    expect(s).toContain('Not real Cambodian farm profit')
    expect(s).toContain('not measured farmer income')
    expect(s).toContain('ILLUSTRATIVE PLACEHOLDERS')
  })

  it('every assumption is an editable input initialised from the report, and Apply sends numbers', () => {
    const onApply = vi.fn()
    render(<EconomicsComparison report={r} onApply={onApply} busy={false} error={null} />)
    expect((screen.getByTestId('econ-price') as HTMLInputElement).value).toBe(String(r.economics_inputs.price_per_kg_usd))
    fireEvent.change(screen.getByTestId('econ-price'), { target: { value: '0.55' } })
    fireEvent.change(screen.getByTestId('econ-labor'), { target: { value: '120' } })
    fireEvent.change(screen.getByTestId('econ-basis'), { target: { value: 'fresh' } })
    fireEvent.click(screen.getByTestId('econ-apply'))
    expect(onApply).toHaveBeenCalledTimes(1)
    expect(onApply.mock.calls[0][0]).toMatchObject({ currency: 'USD', price_per_kg_usd: 0.55, labor_cost_per_ha_usd: 120, yield_basis: 'fresh', seed_cost_per_ha_usd: 60, area_ha: 1 })
  })

  it('invalid assumptions are refused with a message and no request', () => {
    const onApply = vi.fn()
    render(<EconomicsComparison report={r} onApply={onApply} busy={false} error={null} />)
    fireEvent.change(screen.getByTestId('econ-price'), { target: { value: '-1' } })
    fireEvent.click(screen.getByTestId('econ-apply'))
    expect(onApply).not.toHaveBeenCalled()
    expect(screen.getByTestId('econ-error').textContent).toContain('Selling price')
    fireEvent.change(screen.getByTestId('econ-price'), { target: { value: '0.3' } })
    fireEvent.change(screen.getByTestId('econ-area'), { target: { value: '0' } })
    fireEvent.click(screen.getByTestId('econ-apply'))
    expect(screen.getByTestId('econ-error').textContent).toContain('Area')
    expect(onApply).not.toHaveBeenCalled()
  })

  it('parseEconomicsForm rejects blanks and non-numbers, and a busy form is disabled', () => {
    const ok = Object.fromEntries(['price_per_kg_usd', 'seed_cost_per_ha_usd', 'fertilizer_cost_per_ha_usd', 'labor_cost_per_ha_usd', 'irrigation_cost_per_ha_usd', 'other_cost_per_ha_usd', 'area_ha'].map((k) => [k, '1']))
    expect(parseEconomicsForm(ok, 'dry').error).toBeNull()
    expect(parseEconomicsForm({ ...ok, labor_cost_per_ha_usd: '' }, 'dry').error).toContain('Labor cost')
    expect(parseEconomicsForm({ ...ok, seed_cost_per_ha_usd: 'abc' }, 'dry').error).toContain('Seed cost')
    render(<EconomicsComparison report={r} onApply={() => undefined} busy error="X: failed" />)
    expect((screen.getByTestId('econ-apply') as HTMLButtonElement).disabled).toBe(true)
    expect(screen.getByTestId('econ-error').textContent).toBe('X: failed')
  })
})

describe('ExportButtons', () => {
  const file: ExportFile = { filename: 'f.csv', mediaType: 'text/csv', text: 'x' }

  it('requests the chosen export with the current request and saves the returned file', async () => {
    const fetchImpl = vi.fn(async () => file)
    const save = vi.fn()
    render(<ExportButtons request={{ engine_crop: 'PaddyRice' }} fetchImpl={fetchImpl} save={save} />)
    fireEvent.click(screen.getByTestId('export-daily_csv'))
    await waitFor(() => expect(save).toHaveBeenCalledWith(file))
    expect(fetchImpl).toHaveBeenCalledWith('daily_csv', { engine_crop: 'PaddyRice' })
    expect(screen.getByTestId('export-message').textContent).toBe('Saved f.csv')
  })

  it('offers all four exports, disables them while one is running, and ignores repeated clicks', async () => {
    const d = deferred<ExportFile>()
    const fetchImpl = vi.fn(() => d.promise)
    render(<ExportButtons request={{}} fetchImpl={fetchImpl} save={vi.fn()} />)
    expect(['summary_csv', 'daily_csv', 'manifest_json', 'report_json'].every((k) => screen.getByTestId(`export-${k}`))).toBe(true)
    fireEvent.click(screen.getByTestId('export-summary_csv'))
    fireEvent.click(screen.getByTestId('export-summary_csv'))
    fireEvent.click(screen.getByTestId('export-report_json'))
    expect(fetchImpl).toHaveBeenCalledTimes(1)
    expect((screen.getByTestId('export-report_json') as HTMLButtonElement).disabled).toBe(true)
    d.resolve(file)
    await waitFor(() => expect((screen.getByTestId('export-report_json') as HTMLButtonElement).disabled).toBe(false))
  })

  it('a failed export is reported with its code and nothing is saved', async () => {
    const save = vi.fn()
    render(<ExportButtons request={{}} fetchImpl={async () => Promise.reject(new ApiRequestError('LOCAL_ONLY', 'only from this machine'))} save={save} />)
    fireEvent.click(screen.getByTestId('export-manifest_json'))
    await waitFor(() => expect(screen.getByTestId('export-message').textContent).toContain('LOCAL_ONLY'))
    expect(save).not.toHaveBeenCalled()
    expect(clone(r)).toBeTruthy()
  })
})
