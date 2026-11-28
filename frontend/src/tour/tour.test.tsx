import { act, fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { GuidedTour } from './GuidedTour'
import { TourActionError, runTourAction } from './tourActions'
import { BADGE_TEXT, TOUR_START_URL, TOUR_STEPS, stepFromSearch, tourUrl, viewOf, withoutTour, type TourStep } from './tourSteps'

/** Day 17: the guided tour points only at real elements of the application, moves between the real views and is keyboard-operable. */

// every source file of the application (tests excluded), to prove that each tour target is an element the application really renders
const sources = Object.entries(import.meta.glob(['../**/*.tsx', '!../**/*.test.tsx', '!../tour/**'], { query: '?raw', import: 'default', eager: true }) as Record<string, string>)
const rendered = (id: string) => sources.filter(([, text]) => text.includes(`data-testid="${id}"`)).map(([file]) => file)

afterEach(() => {
  vi.useRealTimers()
  window.history.replaceState(null, '', '/')
})

describe('tour steps', () => {
  it('cover the four views in order, with unique ids', () => {
    const views = TOUR_STEPS.map((s) => s.view)
    expect(new Set(TOUR_STEPS.map((s) => s.id)).size).toBe(TOUR_STEPS.length)
    expect([...new Set(views)]).toEqual(['overview', 'farm', 'lab', 'decision'])
    // each view is visited in one block (the tour never jumps back and forth between pages)
    expect(views.filter((v, i) => i === 0 || v !== views[i - 1]).length).toBe(4)
  })

  it('target and operate only elements the application renders (by data-testid)', () => {
    const ids = new Set<string>()
    for (const s of TOUR_STEPS) {
      if (s.target) ids.add(s.target)
      for (const a of s.action?.steps ?? []) ids.add(a.target)
    }
    expect(ids.size).toBeGreaterThan(15)
    for (const id of ids) expect(rendered(id), id).not.toEqual([])
  })

  it('a step about synthetic, provisional or illustrative information says so', () => {
    const badge = (id: string) => TOUR_STEPS.find((s) => s.id === id)!.badges ?? []
    expect(badge('farm-intro')).toContain('synthetic')
    expect(badge('ov-economics')).toContain('illustrative')
    expect(badge('decision-summary')).toContain('illustrative')
    for (const id of ['welcome', 'ov-production', 'farm-scene', 'lab-kpis', 'decision-summary', 'decision-limits']) expect(badge(id), id).toContain('provisional')
    expect(badge('farm-scene')).toContain('decorative')
    expect(BADGE_TEXT.provisional).toMatch(/not calibrated/)
  })

  it('show no numeric results of their own (values come from the server, on the page)', () => {
    // allowed numbers: years, dates, the planting-date range, scenario days, step sizes and unit definitions written in the text
    for (const s of TOUR_STEPS) for (const p of s.body) expect(p, s.id).not.toMatch(/\d+(\.\d+)?\s*(t\/ha|kg\/m3|USD|\$)/)
  })

  it('addresses: a step URL names its view and step; the tour parameter is validated', () => {
    expect(TOUR_START_URL).toBe('/?view=overview&tour=0')
    expect(TOUR_START_URL).toBe(tourUrl(0)) // the shell's link, defined apart from the steps, starts at step 0
    const farm = TOUR_STEPS.findIndex((s) => s.view === 'farm')
    expect(tourUrl(farm)).toBe(`/?tour=${farm}`)
    expect(viewOf(tourUrl(farm).slice(1))).toBe('farm')
    expect(viewOf('?view=lab&tour=3')).toBe('lab')
    expect(viewOf('?view=toolchain')).toBeNull()
    expect(stepFromSearch('?tour=2')).toBe(2)
    expect(stepFromSearch('?tour=999')).toBeNull()
    expect(stepFromSearch('?tour=-1')).toBeNull()
    expect(stepFromSearch('?tour=abc')).toBeNull()
    expect(stepFromSearch('?view=lab')).toBeNull()
    expect(withoutTour('?view=lab&tour=3')).toBe('?view=lab')
    expect(withoutTour('?tour=3')).toBe('')
  })
})

const STEPS: TourStep[] = [
  { id: 'a', view: 'overview', title: 'Step A', body: ['About A'], badges: ['provisional'] },
  { id: 'b', view: 'overview', target: 'thing', title: 'Step B', body: ['About B'], waitHint: 'Appears later.' },
  { id: 'c', view: 'lab', title: 'Step C', body: ['About C'] },
]

describe('GuidedTour', () => {
  it('is not shown without the tour parameter', () => {
    render(<GuidedTour view="overview" steps={STEPS} search="?view=overview" navigate={vi.fn()} />)
    expect(screen.queryByTestId('tour')).toBeNull()
  })

  it('next / previous within a view, focus on the title, page change to another view, Escape leaves', () => {
    const navigate = vi.fn()
    render(<GuidedTour view="overview" steps={STEPS} search="?view=overview&tour=0" navigate={navigate} />)
    expect(screen.getByRole('dialog', { name: 'Step A' })).toBeTruthy()
    expect(document.activeElement).toBe(screen.getByTestId('tour-title'))
    expect(screen.getByTestId('tour-progress').textContent).toContain('step 1 of 3')
    expect(screen.getByTestId('tour-badge-provisional').textContent).toBe(BADGE_TEXT.provisional)
    expect((screen.getByTestId('tour-prev') as HTMLButtonElement).disabled).toBe(true)

    fireEvent.click(screen.getByTestId('tour-next'))
    expect(screen.getByTestId('tour-title').textContent).toBe('Step B')
    expect(window.location.search).toBe('?view=overview&tour=1')
    expect(document.activeElement).toBe(screen.getByTestId('tour-title'))
    // the target is not on the page: the card says when it appears
    expect(screen.getByTestId('tour-wait').textContent).toBe('Appears later.')
    // the next step is on another page: the button says so and opens that page
    expect(screen.getByTestId('tour-next').textContent).toBe('Next: Scenario Lab')
    fireEvent.click(screen.getByTestId('tour-next'))
    expect(navigate).toHaveBeenCalledWith('/?view=lab&tour=2')

    fireEvent.click(screen.getByTestId('tour-prev'))
    expect(screen.getByTestId('tour-title').textContent).toBe('Step A')
    fireEvent.keyDown(document.body, { key: 'Escape' })
    expect(screen.queryByTestId('tour')).toBeNull()
    expect(window.location.search).toBe('?view=overview') // the tour parameter is removed, the page stays
  })

  it('highlights the real element of the step, and removes the highlight when the tour ends', () => {
    render(
      <>
        <div data-testid="thing">target</div>
        <GuidedTour view="overview" steps={STEPS} search="?view=overview&tour=1" navigate={vi.fn()} />
      </>,
    )
    expect(screen.getByTestId('thing').classList.contains('tour-highlight')).toBe(true)
    expect(screen.queryByTestId('tour-wait')).toBeNull()
    fireEvent.click(screen.getByTestId('tour-exit'))
    expect(screen.getByTestId('thing').classList.contains('tour-highlight')).toBe(false)
  })

  it('the last step finishes the tour; a step of another view opens that view', () => {
    const { unmount } = render(<GuidedTour view="lab" steps={STEPS} search="?view=lab&tour=2" navigate={vi.fn()} />)
    expect(screen.getByTestId('tour-next').textContent).toBe('Finish the tour')
    expect(screen.getByTestId('tour-prev').textContent).toBe('Previous: Overview')
    fireEvent.click(screen.getByTestId('tour-next'))
    expect(screen.queryByTestId('tour')).toBeNull()
    unmount()
    const navigate = vi.fn()
    render(<GuidedTour view="farm" steps={STEPS} search="?tour=2" navigate={navigate} />)
    expect(navigate).toHaveBeenCalledWith('/?view=lab&tour=2')
    expect(screen.queryByTestId('tour')).toBeNull()
  })
})

/** A small form like the application's: the Run button reads the state that the list's onChange set. */
function Form({ onRun }: { onRun: (source: string, date: string) => void }) {
  const [source, setSource] = useState('a')
  const [date, setDate] = useState('2021-06-15')
  return (
    <>
      <select data-testid="sel" value={source} onChange={(e) => setSource(e.target.value)}>
        <option value="a">A</option>
        <option value="b">B</option>
        <option value="c" disabled>C</option>
      </select>
      <input data-testid="date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
      <button type="button" data-testid="run" onClick={() => onRun(source, date)}>Run</button>
      <button type="button" data-testid="off" disabled>Off</button>
    </>
  )
}

describe('tour actions operate the real controls', () => {
  it('choose an option, type a date, press the button: the component sees the new values', async () => {
    const onRun = vi.fn()
    render(<Form onRun={onRun} />)
    await act(() => runTourAction([{ kind: 'select', target: 'sel', value: 'b' }, { kind: 'input', target: 'date', value: '2021-07-15' }, { kind: 'click', target: 'run' }]))
    expect(onRun).toHaveBeenCalledWith('b', '2021-07-15')
  })

  it('stop with a message when an option is unavailable or a control stays disabled or is missing', async () => {
    render(<Form onRun={vi.fn()} />)
    await expect(runTourAction([{ kind: 'select', target: 'sel', value: 'c' }])).rejects.toThrow(TourActionError)
    await expect(runTourAction([{ kind: 'click', target: 'off' }], { timeoutMs: 150 })).rejects.toThrow('stayed disabled')
    await expect(runTourAction([{ kind: 'click', target: 'nothing' }], { timeoutMs: 150 })).rejects.toThrow('not on this page')
  })

  it('the card runs an action and reports the result', async () => {
    const onRun = vi.fn()
    const steps: TourStep[] = [{ id: 'x', view: 'overview', target: 'run', title: 'X', body: ['x'], action: { label: 'Do it', steps: [{ kind: 'select', target: 'sel', value: 'b' }, { kind: 'click', target: 'run' }] } }]
    render(
      <>
        <Form onRun={onRun} />
        <GuidedTour view="overview" steps={steps} search="?view=overview&tour=0" navigate={vi.fn()} />
      </>,
    )
    fireEvent.click(screen.getByTestId('tour-action'))
    await vi.waitFor(() => expect(screen.getByTestId('tour-action-status').getAttribute('data-phase')).toBe('done'))
    expect(onRun).toHaveBeenCalledWith('b', '2021-06-15')
  })
})
