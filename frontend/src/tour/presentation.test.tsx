import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import comparison from '../test-data/comparison_report.json'
import decision from '../test-data/decision_report.json'
import { GuidedTour } from './GuidedTour'
import { DEMO10, DEMO5, SCRIPTS, SECTIONS } from './presentation'
import { PRESENT_10_URL, PRESENT_5_URL, scriptOf, withoutTour } from './tourAddress'
import { tourUrl } from './tourSteps'

/** Day 18: presenter mode. The scripts cover the ten talk sections in order and in time, point only at real elements, and quote only recorded results. */
const sources = Object.entries(import.meta.glob(['../**/*.tsx', '!../**/*.test.tsx', '!../tour/**'], { query: '?raw', import: 'default', eager: true }) as Record<string, string>)
const rendered = (id: string) => sources.some(([, t]) => t.includes(`data-testid="${id}"`)) || (id.startsWith('challenge-') && sources.some(([, t]) => t.includes('data-testid={`challenge-${')))
const allNotes = (steps: typeof DEMO10) => steps.flatMap((s) => [...(s.notes?.everyone ?? []), ...(s.notes?.technical ?? [])]).join('\n')

afterEach(() => {
  sessionStorage.clear()
  window.history.replaceState(null, '', '/')
})

describe.each([['demo5', DEMO5, 300], ['demo10', DEMO10, 600]] as const)('%s script', (_id, steps, seconds) => {
  it('covers all ten sections, in order, within its time', () => {
    const sections = steps.map((s) => s.section!)
    expect(new Set(sections)).toEqual(new Set([1, 2, 3, 5, 6, 7, 8, 9, 10, ...(steps === DEMO10 ? [4] : [])]))
    expect(sections).toEqual([...sections].sort((a, b) => a - b))
    const total = steps.reduce((a, s) => a + (s.seconds ?? 0), 0)
    expect(total).toBeLessThanOrEqual(seconds)
    expect(total).toBeGreaterThanOrEqual(seconds * 0.8)
  })

  it('every step has speaker notes and points only at real elements', () => {
    for (const s of steps) {
      expect(s.notes?.everyone.length, s.id).toBeGreaterThan(0)
      for (const id of [s.target, ...(s.action?.steps.map((a) => a.target) ?? [])].filter(Boolean) as string[]) expect(rendered(id), `${s.id}: ${id}`).toBe(true)
    }
  })
})

describe('numbers in the speaker notes are the recorded results of the default settings', () => {
  const metric = (sid: string, id: string) => {
    const o = comparison.outcomes.find((x) => x.manifest.scenario_id === sid)!
    return o.metrics.find((m) => m.id === id)!.value as number
  }
  const sel = decision.candidates.find((c) => c.candidate_id === decision.selected_candidate_id)!
  const rainfed = decision.candidates.find((c) => c.strategy.method === 'rainfed')!
  const notes = allNotes(DEMO10) + allNotes(DEMO5)

  it('Scenario Lab: yields of NORMAL, DROUGHT and EXCESS WATER, rain and evapotranspiration of NORMAL, season length', () => {
    expect(comparison.request.planting_date).toBeNull() // the recorded run used the default planting date
    for (const v of [metric('normal', 'dry_yield_t_ha'), metric('drought', 'dry_yield_t_ha'), metric('excess_water', 'dry_yield_t_ha')]) expect(notes).toContain(v.toFixed(2))
    expect(notes).toContain(`${metric('normal', 'total_rainfall_mm').toFixed(0)} mm of rain`)
    expect(notes).toContain(`${metric('normal', 'total_evapotranspiration_mm').toFixed(0)} mm`)
    expect(notes).toContain(`${comparison.outcomes[0].result.summary.season_length_days} days`)
  })

  it('Decision Lab, Challenge A: reference, selected strategy, rainfed, candidate counts', () => {
    expect(decision.request.context.weather_scenario).toBe('drought')
    expect(decision.request.season_water_budget_mm).toBe(500)
    expect(decision.request.yield_retention_target).toBe(0.95)
    expect(notes).toContain(`full irrigation gives ${decision.baseline_yield_t_ha.toFixed(2)} t/ha using ${decision.baseline.outcome.irrigation_gross_mm.toFixed(0)} mm`)
    expect(notes).toContain(`keeps ${sel.outcome.yield_t_ha.toFixed(2)} t/ha with only ${sel.outcome.irrigation_gross_mm.toFixed(0)} mm in ${sel.outcome.irrigation_event_count} irrigations`)
    expect(notes).toContain(`gives ${rainfed.outcome!.yield_t_ha.toFixed(2)} t/ha`)
    expect(notes).toContain(`${decision.candidates.filter((c) => c.feasible).length} of the ${decision.candidates.length} candidates`)
    expect(sel.strategy.name).toContain('30 %')
    expect(sel.strategy.name).toContain('25 mm')
    const kept = (sel.outcome.yield_t_ha / decision.baseline_yield_t_ha) * 100
    expect(kept).toBeGreaterThan(97.5) // "about 98 % of the harvest"
    expect(kept).toBeLessThan(98.5)
  })
})

describe('presenter mode in the tour card', () => {
  it('addresses carry the script; leaving the tour removes it', () => {
    expect(scriptOf('?tour=0&script=demo5')).toBe('demo5')
    expect(scriptOf('?tour=0&script=other')).toBe('tour')
    expect(PRESENT_5_URL).toBe(tourUrl(0, DEMO5, 'demo5'))
    expect(PRESENT_10_URL).toBe(tourUrl(0, DEMO10, 'demo10'))
    expect(tourUrl(2, DEMO5, 'demo5')).toBe('/?tour=2&script=demo5')
    expect(withoutTour('?view=lab&tour=3&script=demo10')).toBe('?view=lab')
    expect(SCRIPTS.tour.minutes).toBeNull()
    expect(SECTIONS).toHaveLength(10)
  })

  it('shows the section, the timer and the speaker notes; notes can be hidden; a clicker moves on', () => {
    render(<GuidedTour view="overview" search={PRESENT_10_URL.slice(1)} navigate={vi.fn()} />)
    expect(screen.getByTestId('tour-progress').textContent).toContain('10-minute presentation · step 1 of 16')
    expect(screen.getByTestId('tour-section').textContent).toBe('Section 1 of 10: Project introduction')
    expect(screen.getByTestId('tour-timer').textContent).toMatch(/^0:0\d of 10:00/)
    expect(screen.getByTestId('tour-notes').textContent).toContain('not yet calibrated for Cambodia')
    fireEvent.click(screen.getByTestId('tour-notes-toggle'))
    expect(screen.getByTestId('tour-notes').textContent).toBe('Show speaker notes')
    expect(sessionStorage.getItem('ricetwin-present-notes')).toBe('hidden')
    // focus is on the step title; a presentation clicker sends Page Down
    expect(document.activeElement).toBe(screen.getByTestId('tour-title'))
    fireEvent.keyDown(document.activeElement!, { key: 'PageDown' })
    expect(screen.getByTestId('tour-title').textContent).toBe(DEMO10[1].title)
    expect(window.location.search).toBe('?view=overview&tour=1&script=demo10')
    fireEvent.keyDown(screen.getByTestId('tour-title'), { key: 'PageUp' })
    expect(screen.getByTestId('tour').getAttribute('data-step')).toBe('welcome')
  })

  it('Page Down in a form field or a chart is left alone; the plain tour offers presenter mode on its first step', () => {
    const { unmount } = render(
      <>
        <input data-testid="field" />
        <GuidedTour view="overview" search={PRESENT_5_URL.slice(1)} navigate={vi.fn()} />
      </>,
    )
    screen.getByTestId('field').focus()
    fireEvent.keyDown(screen.getByTestId('field'), { key: 'PageDown' })
    expect(screen.getByTestId('tour').getAttribute('data-step')).toBe('welcome')
    unmount()
    render(<GuidedTour view="overview" search="?view=overview&tour=0" navigate={vi.fn()} />)
    expect(screen.getByTestId('tour-present-links').querySelectorAll('a')[0].getAttribute('href')).toBe(PRESENT_5_URL)
    expect(screen.queryByTestId('tour-presenter')).toBeNull()
    expect(screen.queryByTestId('tour-notes')).toBeNull()
  })
})

describe('speaking time (Day 19 rehearsal check)', () => {
  // A calm presentation pace is about 130 words per minute. The plain-language notes of each step must fit the step's planned time at that pace;
  // the technical notes are an alternative for a technical audience and, said in addition, may run at most 50 % over the step's time.
  const WPM = 130
  const words = (xs: string[] = []) => xs.join(' ').split(/\s+/).filter(Boolean).length
  const secondsFor = (n: number) => (n / WPM) * 60
  it.each([['demo5', DEMO5], ['demo10', DEMO10]] as const)('%s: notes fit the planned time', (_id, steps) => {
    const rows = steps.map((s) => ({ id: s.id, planned: s.seconds!, everyone: Math.round(secondsFor(words(s.notes?.everyone))), withTechnical: Math.round(secondsFor(words(s.notes?.everyone) + words(s.notes?.technical))) }))
    console.info(`${_id} speaking time at ${WPM} wpm (s):\n` + rows.map((r) => `  ${r.id.padEnd(18)} planned ${String(r.planned).padStart(3)}  everyone ${String(r.everyone).padStart(3)}  +technical ${String(r.withTechnical).padStart(3)}`).join('\n'))
    for (const r of rows) {
      expect(r.everyone, `${r.id}: plain-language notes take ${r.everyone} s, planned ${r.planned} s`).toBeLessThanOrEqual(r.planned)
      expect(r.withTechnical, `${r.id}: with the technical notes ${r.withTechnical} s, planned ${r.planned} s`).toBeLessThanOrEqual(r.planned * 1.5)
    }
  })
})