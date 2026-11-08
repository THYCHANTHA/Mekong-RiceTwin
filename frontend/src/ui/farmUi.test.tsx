import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ReactNode } from 'react'
import type { SimulationResult } from '../contracts/simulationResult'
import { SYNTHETIC_NOTICE, loadDemoSeason } from '../fixtures/loadDemoSeason'
import { SimulationProvider, useSimulation } from '../sim/SimulationContext'
import { PLOT_IDS } from '../viz/plots'
import { syntheticEnvelope } from '../test-utils/fakes'
import { DataError, FarmView } from './FarmView'
import { PlotInspector } from './PlotInspector'
import { SelectedDaySummary } from './SelectedDaySummary'
import { SimulationControls } from './SimulationControls'
import { SimulationDateDisplay } from './SimulationDateDisplay'
import { SimulationTimeline } from './SimulationTimeline'
import { SyntheticNotice } from './SyntheticNotice'

const result = loadDemoSeason().report.result as SimulationResult
const N = result.daily.dates.length

function Everything() {
  return (
    <>
      <SimulationDateDisplay />
      <SimulationControls />
      <SimulationTimeline />
      <SelectedDaySummary />
      <PlotInspector />
    </>
  )
}
const wrap = (ui: ReactNode, r: SimulationResult = result) => render(<SimulationProvider result={r}>{ui}</SimulationProvider>)
const date = () => screen.getByTestId('selected-date').getAttribute('data-iso')

describe('timeline UI selects an index in the computed result', () => {
  it('starts on the first day with the correct date and crop age', () => {
    wrap(<Everything />)
    expect(date()).toBe(result.daily.dates[0])
    expect(screen.getByTestId('day-counter').textContent).toBe(`Day 1 of ${N}`)
    expect(screen.getByTestId('crop-age').textContent).toContain('1 days after planting')
  })

  it('slider moves to the chosen day and every readout follows it', () => {
    wrap(<Everything />)
    fireEvent.change(screen.getByTestId('timeline-slider'), { target: { value: '60' } })
    expect(date()).toBe(result.daily.dates[60])
    expect(screen.getByTestId('crop-age').textContent).toContain(`${result.daily.crop.days_after_planting[60]} days after planting`)
    expect(screen.getByTestId('val-ponded').textContent).toBe(`${result.daily.water.ponded_water_mm[60].toFixed(1)} mm`)
    expect(screen.getByTestId('val-canopy').textContent).toBe(`${(result.daily.crop.canopy_cover_fraction[60] * 100).toFixed(0)} %`)
    expect(screen.getByTestId('val-biomass').textContent).toBe(`${result.daily.crop.biomass_g_m2[60].toFixed(0)} g/m²`)
  })

  it('previous / next move by one day and are disabled at the ends', () => {
    wrap(<Everything />)
    expect((screen.getByTestId('btn-prev') as HTMLButtonElement).disabled).toBe(true)
    fireEvent.click(screen.getByTestId('btn-next'))
    expect(date()).toBe(result.daily.dates[1])
    fireEvent.click(screen.getByTestId('btn-prev'))
    expect(date()).toBe(result.daily.dates[0])
    fireEvent.change(screen.getByTestId('timeline-slider'), { target: { value: String(N - 1) } })
    expect((screen.getByTestId('btn-next') as HTMLButtonElement).disabled).toBe(true)
    expect(date()).toBe(result.daily.dates[N - 1])
  })

  it('date picker jumps to a simulated date and ignores a date outside the season', () => {
    wrap(<Everything />)
    const input = screen.getByTestId('date-input')
    fireEvent.change(input, { target: { value: result.daily.dates[33] } })
    expect(date()).toBe(result.daily.dates[33])
    fireEvent.change(input, { target: { value: '2031-01-01' } })
    expect(date()).toBe(result.daily.dates[33])
    expect(input.getAttribute('min')).toBe(result.daily.dates[0])
    expect(input.getAttribute('max')).toBe(result.daily.dates[N - 1])
  })

  it('reset returns to the first day', () => {
    wrap(<Everything />)
    fireEvent.change(screen.getByTestId('timeline-slider'), { target: { value: '70' } })
    fireEvent.click(screen.getByTestId('btn-reset'))
    expect(date()).toBe(result.daily.dates[0])
  })

  it('offers the documented playback speeds', () => {
    wrap(<Everything />)
    const sel = screen.getByTestId('speed-select') as HTMLSelectElement
    expect([...sel.options].map((o) => o.value)).toEqual(['1', '2', '5', '10', '20'])
    fireEvent.change(sel, { target: { value: '10' } })
    expect(sel.value).toBe('10')
  })
})

describe('playback', () => {
  let now = 0
  let queue: FrameRequestCallback[] = []
  beforeEach(() => {
    now = 0
    queue = []
    vi.spyOn(performance, 'now').mockImplementation(() => now)
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
      queue.push(cb)
      return queue.length
    })
    vi.stubGlobal('cancelAnimationFrame', () => undefined)
  })
  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })
  const advance = (ms: number) => {
    act(() => {
      now += ms
      const cbs = queue
      queue = []
      cbs.forEach((cb) => cb(now))
    })
  }

  it('play advances the day by speed x elapsed time, pause stops it', () => {
    wrap(<Everything />)
    fireEvent.change(screen.getByTestId('speed-select'), { target: { value: '5' } })
    fireEvent.click(screen.getByTestId('btn-play'))
    expect(screen.getByTestId('btn-play').textContent).toBe('Pause')
    advance(200) // 0.2 s x 5 days/s = 1 day
    expect(date()).toBe(result.daily.dates[1])
    advance(200)
    expect(date()).toBe(result.daily.dates[2])
    fireEvent.click(screen.getByTestId('btn-play'))
    expect(screen.getByTestId('btn-play').textContent).toBe('Play')
    advance(1000)
    expect(date()).toBe(result.daily.dates[2])
  })

  it('stops on the last day instead of wrapping', () => {
    wrap(<Everything />)
    fireEvent.change(screen.getByTestId('timeline-slider'), { target: { value: String(N - 2) } })
    fireEvent.change(screen.getByTestId('speed-select'), { target: { value: '20' } })
    fireEvent.click(screen.getByTestId('btn-play'))
    advance(250)
    advance(250)
    expect(date()).toBe(result.daily.dates[N - 1])
    expect(screen.getByTestId('btn-play').textContent).toBe('Play')
  })
})

describe('selected-day summary shows contract values and their source fields', () => {
  it('each row names the contract field it reads', () => {
    wrap(<SelectedDaySummary />)
    const rows = screen.getByTestId('day-summary').querySelectorAll('tr')
    const fields = [...rows].map((r) => r.getAttribute('title'))
    expect(fields).toContain('contract field: daily.water.ponded_water_mm')
    expect(fields).toContain('contract field: daily.water.runoff_mm')
    expect(fields).toContain('contract field: daily.crop.canopy_cover_fraction')
  })

  it('shows the exact simulated ponded depth on a known day (no rescaling)', () => {
    const r = structuredClone(result)
    r.daily.water.ponded_water_mm[5] = 40
    wrap(<><SimulationControls /><SelectedDaySummary /></>, r)
    for (let i = 0; i < 5; i++) fireEvent.click(screen.getByTestId('btn-next'))
    expect(screen.getByTestId('val-ponded').textContent).toBe('40.0 mm')
  })
})

describe('plot inspection', () => {
  it('lists six plots and shows a hint until one is chosen', () => {
    wrap(<PlotInspector />)
    expect(PLOT_IDS.every((id) => screen.getByTestId(`plot-button-${id}`))).toBe(true)
    expect(screen.getByTestId('plot-none')).toBeTruthy()
  })

  it('selecting a plot shows its id, stage, ponding, canopy and biomass, and says it is a subdivision of one field', () => {
    wrap(<Everything />)
    fireEvent.change(screen.getByTestId('timeline-slider'), { target: { value: '70' } })
    fireEvent.click(screen.getByTestId('plot-button-P4'))
    const d = within(screen.getByTestId('plot-details'))
    expect(d.getByTestId('plot-id').textContent).toBe('P4')
    expect(d.getByTestId('plot-ponded').textContent).toBe(screen.getByTestId('val-ponded').textContent)
    expect(d.getByTestId('plot-canopy').textContent).toBe(screen.getByTestId('val-canopy').textContent)
    expect(d.getByTestId('plot-biomass').textContent).toBe(screen.getByTestId('val-biomass').textContent)
    expect(d.getByTestId('plot-stage').textContent).toBe(screen.getByTestId('visual-stage').textContent?.replace('Visual stage: ', ''))
    expect(d.getByTestId('plot-note').textContent).toMatch(/ONE simulated field/)
    expect(d.getByTestId('plot-note').textContent).toMatch(/no separate model output/)
  })

  it('clicking the selected plot again clears the selection; another plot replaces it', () => {
    wrap(<PlotInspector />)
    fireEvent.click(screen.getByTestId('plot-button-P1'))
    fireEvent.click(screen.getByTestId('plot-button-P3'))
    expect(screen.getByTestId('plot-id').textContent).toBe('P3')
    fireEvent.click(screen.getByTestId('plot-button-P3'))
    expect(screen.getByTestId('plot-none')).toBeTruthy()
  })

  it('a selected plot keeps tracking the timeline', () => {
    wrap(<Everything />)
    fireEvent.click(screen.getByTestId('plot-button-P2'))
    const before = screen.getByTestId('plot-ponded').textContent
    fireEvent.change(screen.getByTestId('timeline-slider'), { target: { value: '45' } })
    expect(screen.getByTestId('plot-ponded').textContent).not.toBe(before)
    expect(screen.getByTestId('plot-ponded').textContent).toBe(screen.getByTestId('val-ponded').textContent)
  })
})

describe('notice, errors and missing data', () => {
  it('the synthetic notice carries the exact required wording', () => {
    render(<SyntheticNotice />)
    expect(screen.getByTestId('synthetic-notice').textContent).toBe(SYNTHETIC_NOTICE)
  })

  it('DataError lists the problems and does not render a farm', () => {
    render(<DataError errors={['daily.dates is empty: there is no day to show']} />)
    expect(screen.getByRole('alert').textContent).toContain('no day to show')
  })

  it('useSimulation outside a provider fails loudly instead of returning empty data', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    function Bad() {
      useSimulation()
      return null
    }
    expect(() => render(<Bad />)).toThrow(/SimulationProvider/)
    spy.mockRestore()
  })
})

describe('FarmView without WebGL (the page stays usable and honest)', () => {
  beforeEach(() => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null as never)
  })
  afterEach(() => vi.restoreAllMocks())

  it('shows the synthetic notice, a clear WebGL message, and a working timeline', () => {
    render(<FarmView envelope={syntheticEnvelope} />)
    expect(screen.getByTestId('synthetic-notice').textContent).toContain(SYNTHETIC_NOTICE)
    expect(screen.getByTestId('webgl-unavailable')).toBeTruthy()
    fireEvent.click(screen.getByTestId('btn-next'))
    expect(date()).toBe(result.daily.dates[1])
  })
})
