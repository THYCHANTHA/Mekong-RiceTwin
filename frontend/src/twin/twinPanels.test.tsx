import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { SimulationResult } from '../contracts/simulationResult'
import { SimulationProvider } from '../sim/SimulationContext'
import { ospyEnvelope, syntheticEnvelope, clone } from '../test-utils/fakes'
import { SimulationDateDisplay } from '../ui/SimulationDateDisplay'
import { SimulationTimeline } from '../ui/SimulationTimeline'
import { FarmView } from '../ui/FarmView'
import { CropDevelopmentPanel } from './CropDevelopmentPanel'
import { PaddyWaterPanel } from './PaddyWaterPanel'

const real = ospyEnvelope.result as SimulationResult

function Panels({ r = real }: { r?: SimulationResult }) {
  return (
    <SimulationProvider result={r}>
      <SimulationDateDisplay />
      <SimulationTimeline />
      <CropDevelopmentPanel />
      <PaddyWaterPanel />
    </SimulationProvider>
  )
}
const goTo = (i: number) => fireEvent.change(screen.getByTestId('timeline-slider'), { target: { value: String(i) } })
const iso = () => screen.getByTestId('selected-date').getAttribute('data-iso')

describe('crop development panel (real engine result)', () => {
  it('shows the selected day of the engine output and follows the timeline', () => {
    render(<Panels />)
    const c = real.daily.crop
    for (const i of [0, 40, 80]) {
      goTo(i)
      expect(screen.getByTestId('crop-dap').textContent).toBe(`${c.days_after_planting[i]} of ${real.summary.season_length_days}`)
      expect(screen.getByTestId('crop-biomass').textContent).toBe(`${c.biomass_g_m2[i].toFixed(0)} g/m²`)
      expect(screen.getByTestId('crop-canopy').textContent).toBe(`${(c.canopy_cover_fraction[i] * 100).toFixed(0)} %`)
      expect(screen.getByTestId('crop-yield').textContent).toBe(`${c.dry_yield_t_ha[i].toFixed(2)} t/ha`)
      expect(screen.getByTestId('crop-stage').textContent).toBe(screen.getByTestId('visual-stage').textContent!.replace('Visual stage: ', ''))
    }
    expect(screen.getAllByRole('listitem').filter((li) => li.getAttribute('aria-current') === 'step')).toHaveLength(1)
  })

  it('labels the stage as derived and states the model limits', () => {
    render(<Panels />)
    expect(screen.getByTestId('crop-panel').textContent).toContain('display convention')
    expect(screen.getByTestId('crop-panel').textContent).toContain('not a Cambodian yield forecast')
    expect(screen.getByTestId('crop-panel').textContent).toContain('fertilizer (nutrient) effects')
  })

  it('a click on a chart selects that day for the whole page', () => {
    render(<Panels />)
    const plot = screen.getByTestId('twin-chart-biomass-plot')
    plot.getBoundingClientRect = () => ({ left: 0, width: 580, top: 0, height: 100, right: 580, bottom: 100, x: 0, y: 0, toJSON: () => ({}) })
    fireEvent.click(plot, { clientX: 580, clientY: 10 })
    expect(iso()).toBe(real.daily.dates[real.daily.dates.length - 1])
    expect(screen.getByTestId('twin-chart-canopy-marker').getAttribute('data-index')).toBe(String(real.daily.dates.length - 1))
  })
})

describe('paddy water panel (real engine result)', () => {
  it('daily terms, storage change and balance check come from the contract', () => {
    render(<Panels />)
    const w = real.daily.water
    for (const i of [3, 52]) {
      goTo(i)
      expect(Number(screen.getByTestId('w-rain').getAttribute('data-mm'))).toBe(real.daily.weather.rain_mm[i])
      expect(Number(screen.getByTestId('w-tr').getAttribute('data-mm'))).toBe(w.transpiration_mm[i])
      expect(Number(screen.getByTestId('w-change').getAttribute('data-mm'))).toBe(w.storage_change_mm[i])
      expect(screen.getByTestId('w-balance').getAttribute('data-closes')).toBe('true')
      expect(Number(screen.getByTestId('water-status').getAttribute('data-ponded'))).toBe(w.ponded_water_mm[i])
    }
  })

  it('rainfed: says no irrigation requirement is computed, and points to the Decision Lab', () => {
    render(<Panels />)
    expect(real.request.irrigation.method).toBe('none')
    expect(screen.getByTestId('irrigation-requirement').textContent).toContain('does not compute an irrigation requirement')
  })

  it('a broken balance is shown as such, not hidden', () => {
    const r = clone(real)
    r.daily.water.water_balance_residual_mm[0] = 2.5
    render(<Panels r={r} />)
    expect(screen.getByTestId('w-balance').getAttribute('data-closes')).toBe('false')
    expect(screen.getByTestId('w-balance').textContent).toContain('DOES NOT CLOSE')
  })

  it('water stress text follows Tr / Trx', () => {
    const r = clone(real)
    r.daily.water.transpiration_mm[0] = 1
    r.daily.water.transpiration_potential_mm[0] = 4
    render(<Panels r={r} />)
    expect(screen.getByTestId('water-stress').textContent).toContain('25 % of its potential')
  })
})

describe('integration in the farm page', () => {
  it('the farm view shows the daily twin; the synthetic season keeps its synthetic notice', () => {
    render(<FarmView envelope={syntheticEnvelope} />)
    expect(screen.getByTestId('daily-twin')).toBeTruthy()
    expect(screen.getByTestId('crop-panel')).toBeTruthy()
    expect(screen.getByTestId('water-panel')).toBeTruthy()
    expect(document.body.textContent).toContain('SYNTHETIC DEMONSTRATION DATA')
  })
})
