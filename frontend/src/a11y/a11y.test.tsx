import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import App from '../App'
import type { SimulationResult } from '../contracts/simulationResult'
import { LineChart } from '../lab/LineChart'
import { sceneDescription } from '../scene/farm/FarmScene'
import { SimulationProvider } from '../sim/SimulationContext'
import { ospyEnvelope } from '../test-utils/fakes'
import { DailyChart } from '../twin/DailyChart'
import { SimulationTimeline } from '../ui/SimulationTimeline'
import { buildSceneState } from '../viz/sceneState'
import { CHART_KEYS_HINT, nextIndexForKey } from './chartKeys'

/** Day 16 accessibility: keyboard operation of the charts, text equivalents, landmarks. */
const real = ospyEnvelope.result as SimulationResult
afterEach(() => vi.restoreAllMocks())

describe('chart keys', () => {
  it('move like a slider and stay inside the season', () => {
    expect(nextIndexForKey('ArrowRight', 5, 10)).toBe(6)
    expect(nextIndexForKey('ArrowUp', 5, 10)).toBe(6)
    expect(nextIndexForKey('ArrowLeft', 5, 10)).toBe(4)
    expect(nextIndexForKey('ArrowLeft', 0, 10)).toBe(0)
    expect(nextIndexForKey('PageUp', 5, 10)).toBe(9)
    expect(nextIndexForKey('PageDown', 5, 10)).toBe(0)
    expect(nextIndexForKey('Home', 5, 10)).toBe(0)
    expect(nextIndexForKey('End', 5, 10)).toBe(9)
    expect(nextIndexForKey('ArrowRight', -1, 10)).toBe(1) // no selection yet: start from the first day
    expect(nextIndexForKey('a', 5, 10)).toBeNull()
    expect(nextIndexForKey('ArrowRight', 0, 0)).toBeNull()
  })
})

describe('charts are keyboard-operable when they can select a day', () => {
  const dates = ['2021-06-15', '2021-06-16', '2021-06-17', '2021-06-18']
  it('DailyChart: focusable, described, arrow keys and End select a day; read-only charts are not tab stops', () => {
    const onSelect = vi.fn()
    const { rerender } = render(<DailyChart testId="c" title="T" unit="mm" description="d" dates={dates} series={[{ id: 's', label: 'S', values: [1, 2, 3, 4], color: 'red' }]} selectedIndex={1} onSelectIndex={onSelect} />)
    const fig = screen.getByTestId('c')
    expect(fig.getAttribute('tabindex')).toBe('0')
    expect(document.getElementById(fig.getAttribute('aria-describedby')!)!.textContent).toBe(CHART_KEYS_HINT)
    fireEvent.keyDown(fig, { key: 'ArrowRight' })
    expect(onSelect).toHaveBeenLastCalledWith(2)
    fireEvent.keyDown(fig, { key: 'End' })
    expect(onSelect).toHaveBeenLastCalledWith(3)
    fireEvent.keyDown(fig, { key: 'x' })
    expect(onSelect).toHaveBeenCalledTimes(2)
    rerender(<DailyChart testId="c" title="T" unit="mm" description="d" dates={dates} series={[{ id: 's', label: 'S', values: [1, 2, 3, 4], color: 'red' }]} selectedIndex={-1} />)
    expect(screen.getByTestId('c').hasAttribute('tabindex')).toBe(false)
  })

  it('LineChart (Scenario Lab): arrow keys select the neighbouring date', () => {
    const onDate = vi.fn()
    render(<LineChart testId="l" title="T" unit="mm" description="d" dates={dates} series={[{ scenario: 'normal', values: [1, 2, 3, 4] }]} selectedDate="2021-06-16" onSelectDate={onDate} />)
    fireEvent.keyDown(screen.getByTestId('l'), { key: 'ArrowLeft' })
    expect(onDate).toHaveBeenLastCalledWith('2021-06-15')
    fireEvent.keyDown(screen.getByTestId('l'), { key: 'Home' })
    expect(onDate).toHaveBeenLastCalledWith('2021-06-15')
  })
})

describe('text equivalents', () => {
  it('the 3D view is described from the same day state (date, stage, canopy, water, decorative scenery)', () => {
    const i = real.daily.water.ponded_water_mm.findIndex((p) => p > 50)
    const t = sceneDescription(buildSceneState(real, i))
    expect(t).toContain(real.daily.dates[i])
    expect(t).toContain(`${real.daily.water.ponded_water_mm[i].toFixed(1)} mm of standing water`)
    expect(t).toContain(`canopy cover ${(real.daily.crop.canopy_cover_fraction[i] * 100).toFixed(0)} %`)
    expect(t).toContain('decorative')
    const dry = real.daily.water.soil_water_mm.indexOf(Math.min(...real.daily.water.soil_water_mm))
    expect(sceneDescription(buildSceneState(real, dry))).toContain('drying soil with cracks')
  })

  it('the timeline slider announces the date, the crop age and the stage', () => {
    render(<SimulationProvider result={real}><SimulationTimeline /></SimulationProvider>)
    fireEvent.change(screen.getByTestId('timeline-slider'), { target: { value: '30' } })
    const v = screen.getByTestId('timeline-slider').getAttribute('aria-valuetext')!
    expect(v).toContain(real.daily.dates[30])
    expect(v).toContain(`day ${real.daily.crop.days_after_planting[30]} after planting`)
  })
})

describe('page structure', () => {
  it('has a skip link to the main landmark and one level-1 heading', () => {
    vi.stubGlobal('fetch', vi.fn(() => new Promise(() => {})))
    render(<App />)
    const skip = screen.getByTestId('skip-link')
    expect(skip.getAttribute('href')).toBe('#main-content')
    expect(document.getElementById('main-content')!.tagName).toBe('MAIN')
    expect(screen.getAllByRole('heading', { level: 1 }).map((h) => h.textContent)).toEqual(['Mekong RiceTwin'])
    expect(screen.getByRole('navigation', { name: 'Views' })).toBeTruthy()
    vi.unstubAllGlobals()
  })
})
