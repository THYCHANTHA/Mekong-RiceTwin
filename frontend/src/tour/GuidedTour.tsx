import { useCallback, useEffect, useRef, useState } from 'react'
import { prefersReducedMotion } from '../a11y/motion'
import { TourActionError, byTestId, runTourAction } from './tourActions'
import { SECTIONS as TALK_SECTIONS, SCRIPTS } from './presentation'
import { PRESENT_10_URL, PRESENT_5_URL, scriptOf, type ScriptId } from './tourAddress'
import { BADGE_TEXT, VIEW_NAME, stepFromSearch, tourUrl, withoutTour, type TourStep, type TourView } from './tourSteps'

type ActionState = { phase: 'idle' } | { phase: 'running' } | { phase: 'done' } | { phase: 'error'; message: string }

interface Props {
  view: TourView
  /** Defaults to the step list of the script named in the address (guided tour, or a presenter script). */
  steps?: TourStep[]
  script?: ScriptId
  /** Injected in tests; the application changes page with a normal navigation (each view is its own page). */
  navigate?: (url: string) => void
  search?: string
}

const HIGHLIGHT = 'tour-highlight'
const SECTIONS: TourView[] = ['overview', 'farm', 'lab', 'decision']

/**
 * Day 17: the guided product tour. A non-modal card that walks through the real pages; the current step lives in the address (`?tour=<n>`), so the tour
 * survives the page change between views and can be linked to. It highlights the real element of each step and never shows numbers of its own.
 * Keyboard: the card's buttons are ordinary Tab stops, focus moves to the step title on every step, Escape leaves the tour.
 */
const fmtTime = (secs: number) => `${Math.floor(secs / 60)}:${String(Math.floor(secs % 60)).padStart(2, '0')}`
const startKey = (script: ScriptId) => `ricetwin-present-start-${script}`

export function GuidedTour({ view, search = window.location.search, script = scriptOf(search), steps = SCRIPTS[script].steps, navigate = (url) => window.location.assign(url) }: Props) {
  const presenting = script !== 'tour'
  const [index, setIndex] = useState<number | null>(() => stepFromSearch(search, steps.length))
  const [showNotes, setShowNotes] = useState(() => sessionStorage.getItem('ricetwin-present-notes') !== 'hidden')
  const [now, setNow] = useState(() => Date.now())
  const [found, setFound] = useState(false)
  const [action, setAction] = useState<ActionState>({ phase: 'idle' })
  const [side, setSide] = useState<'left' | 'right'>('right')
  const titleRef = useRef<HTMLHeadingElement>(null)
  const step = index === null ? null : steps[index]
  const wrongView = step !== null && step.view !== view

  // a step of another view (for example an edited address): open that view
  useEffect(() => {
    if (index !== null && wrongView) navigate(tourUrl(index, steps, script))
  }, [index, wrongView, navigate, steps, script])

  // presenter mode: the clock starts at the first step and survives the page changes between views (sessionStorage)
  const active = index !== null
  useEffect(() => {
    if (!presenting || !active) return
    if (index === 0 || !sessionStorage.getItem(startKey(script))) sessionStorage.setItem(startKey(script), String(Date.now()))
    setNow(Date.now())
    const t = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the clock (re)starts only when presenting starts
  }, [presenting, script, active])

  // highlight the real element of the step as soon as it exists (results appear only after a run), and keep the card on the other side of the screen
  useEffect(() => {
    setFound(false)
    setAction({ phase: 'idle' })
    if (!step || wrongView || !step.target) return
    let current: HTMLElement | null = null
    let scrolled = false
    const place = () => {
      const el = byTestId(step.target!)
      if (el !== current) {
        current?.classList.remove(HIGHLIGHT)
        current = el
        current?.classList.add(HIGHLIGHT)
        setFound(current !== null)
      }
      if (current && !scrolled) {
        scrolled = true
        // a panel taller than the window is shown from its top (its title), a smaller one in the middle of the window
        const tall = current.getBoundingClientRect().height > window.innerHeight * 0.7
        current.scrollIntoView?.({ block: tall ? 'start' : 'center', behavior: prefersReducedMotion() ? 'auto' : 'smooth' })
      }
      if (current) {
        const r = current.getBoundingClientRect()
        setSide(r.left + r.width / 2 > window.innerWidth / 2 && r.width < window.innerWidth * 0.6 ? 'left' : 'right')
      }
    }
    place()
    const timer = setInterval(place, 300)
    return () => {
      clearInterval(timer)
      current?.classList.remove(HIGHLIGHT)
    }
  }, [step, wrongView])

  useEffect(() => {
    if (step && !wrongView) titleRef.current?.focus({ preventScroll: true })
  }, [step, wrongView])

  const goTo = useCallback(
    (i: number) => {
      if (steps[i].view !== view) {
        navigate(tourUrl(i, steps, script))
        return
      }
      setIndex(i)
      window.history.replaceState(null, '', tourUrl(i, steps, script))
    },
    [steps, view, navigate, script],
  )

  const exit = useCallback(() => {
    setIndex(null)
    window.history.replaceState(null, '', `${window.location.pathname}${withoutTour(window.location.search)}`)
    document.getElementById('main-content')?.focus({ preventScroll: true })
  }, [])

  useEffect(() => {
    if (index === null) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !e.defaultPrevented) exit()
      // presenter mode: a presentation clicker sends Page Down / Page Up. Only when the focus is on the tour card or nowhere in particular, so a focused
      // chart (which uses Page Up / Page Down to move a week) or a form field keeps its keys.
      if (presenting && (e.key === 'PageDown' || e.key === 'PageUp') && !e.defaultPrevented) {
        const a = document.activeElement
        const card = document.querySelector('[data-testid="tour"]')
        if (a === document.body || a === null || (card && card.contains(a))) {
          e.preventDefault()
          document.querySelector<HTMLButtonElement>(`[data-testid="${e.key === 'PageDown' ? 'tour-next' : 'tour-prev'}"]`)?.click()
        }
      }
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [index, exit, presenting])

  // stop an action that is still running when the visitor moves on
  const abortRef = useRef<AbortController | null>(null)
  useEffect(() => () => abortRef.current?.abort(), [index])

  if (index === null || !step || wrongView) return null
  const last = index === steps.length - 1
  const next = last ? null : steps[index + 1]
  const prev = index === 0 ? null : steps[index - 1]

  const doAction = async () => {
    if (!step.action) return
    abortRef.current?.abort()
    const ctl = new AbortController()
    abortRef.current = ctl
    setAction({ phase: 'running' })
    try {
      await runTourAction(step.action.steps, { signal: ctl.signal })
      if (!ctl.signal.aborted) setAction({ phase: 'done' })
    } catch (e) {
      if (ctl.signal.aborted) return
      setAction({ phase: 'error', message: e instanceof TourActionError ? e.message : String(e) })
    }
  }

  return (
    <section className={`tour-card tour-${side}`} role="dialog" aria-modal="false" aria-labelledby="tour-title" aria-describedby="tour-body" data-testid="tour" data-step={step.id} data-index={index}>
      <div className="tour-head">
        <p className="tour-progress" data-testid="tour-progress">
          {SCRIPTS[script].title} · step {index + 1} of {steps.length} · {VIEW_NAME[step.view]}
        </p>
        {presenting && step.section && (
          <PresenterBar steps={steps} index={index} elapsed={(now - Number(sessionStorage.getItem(startKey(script)) ?? now)) / 1000} minutes={SCRIPTS[script].minutes ?? 0} />
        )}
        <ol className="tour-sections" aria-label="Tour parts">
          {SECTIONS.map((s) => (
            <li key={s} aria-current={s === step.view ? 'step' : undefined} className={s === step.view ? 'tour-section-current' : undefined}>
              {VIEW_NAME[s]}
            </li>
          ))}
        </ol>
      </div>
      <h2 id="tour-title" className="tour-title" tabIndex={-1} ref={titleRef} data-testid="tour-title">
        {step.title}
      </h2>
      {step.badges && step.badges.length > 0 && (
        <ul className="tour-badges" aria-label="About this information">
          {step.badges.map((b) => (
            <li key={b} className={`tour-badge tour-badge-${b}`} data-testid={`tour-badge-${b}`}>
              {BADGE_TEXT[b]}
            </li>
          ))}
        </ul>
      )}
      <div id="tour-body" className="tour-body">
        {step.body.map((p) => (
          <p key={p.slice(0, 40)}>{p}</p>
        ))}
      </div>
      {presenting && step.notes && (
        <div className="tour-notes" data-testid="tour-notes">
          <button type="button" className="tour-notes-toggle" aria-expanded={showNotes} data-testid="tour-notes-toggle"
            onClick={() => { const v = !showNotes; setShowNotes(v); sessionStorage.setItem('ricetwin-present-notes', v ? 'shown' : 'hidden') }}>
            {showNotes ? 'Hide speaker notes' : 'Show speaker notes'}
          </button>
          {showNotes && (
            <>
              <p className="tour-notes-head">Say (everyone)</p>
              <ul>{step.notes.everyone.map((n) => <li key={n.slice(0, 40)}>{n}</li>)}</ul>
              {step.notes.technical && (
                <>
                  <p className="tour-notes-head">Technical audience</p>
                  <ul>{step.notes.technical.map((n) => <li key={n.slice(0, 40)}>{n}</li>)}</ul>
                </>
              )}
            </>
          )}
        </div>
      )}
      {!presenting && index === 0 && (
        <p className="tour-present-links" data-testid="tour-present-links">
          Presenting to an audience? Use presenter mode, with speaker notes and a timer: <a href={PRESENT_5_URL}>5-minute demonstration</a> or{' '}
          <a href={PRESENT_10_URL}>10-minute presentation</a>.
        </p>
      )}
      {step.target && !found && step.waitHint && (
        <p className="tour-wait" role="status" data-testid="tour-wait">
          {step.waitHint}
        </p>
      )}
      {step.action && (
        <div className="tour-action">
          <button type="button" onClick={doAction} disabled={action.phase === 'running'} data-testid="tour-action">
            {action.phase === 'running' ? 'Working...' : step.action.label}
          </button>
          <span role="status" data-testid="tour-action-status" data-phase={action.phase}>
            {action.phase === 'running' && 'Using the controls on the page...'}
            {action.phase === 'done' && 'Done: the controls were used. Results appear when the server has finished.'}
            {action.phase === 'error' && `Could not complete: ${action.message}`}
          </span>
        </div>
      )}
      <div className="tour-nav">
        <button type="button" onClick={() => prev && goTo(index - 1)} disabled={!prev} data-testid="tour-prev">
          {prev && prev.view !== step.view ? `Previous: ${VIEW_NAME[prev.view]}` : 'Previous'}
        </button>
        <button type="button" onClick={() => (last ? exit() : goTo(index + 1))} className="tour-primary" data-testid="tour-next">
          {last ? 'Finish the tour' : next && next.view !== step.view ? `Next: ${VIEW_NAME[next.view]}` : 'Next'}
        </button>
        <button type="button" onClick={exit} data-testid="tour-exit">
          Exit tour
        </button>
      </div>
      <p className="tour-keys">Tab moves between the buttons · Escape leaves the tour{presenting ? ' · a clicker: Page Down / Page Up = Next / Previous' : ''}</p>
    </section>
  )
}

/** Presenter mode: section of the talk, elapsed time and the planned time at this step, so the presenter can see whether they are on schedule. */
function PresenterBar({ steps, index, elapsed, minutes }: { steps: TourStep[]; index: number; elapsed: number; minutes: number }) {
  const section = steps[index].section!
  const planned = steps.slice(0, index).reduce((a, s) => a + (s.seconds ?? 0), 0)
  const late = elapsed - planned
  return (
    <div className="tour-presenter" data-testid="tour-presenter">
      <span data-testid="tour-section">
        Section {section} of {TALK_SECTIONS.length}: {TALK_SECTIONS[section - 1]}
      </span>
      <span data-testid="tour-timer" aria-live="off">
        {fmtTime(Math.max(0, elapsed))} of {minutes}:00 · plan at this step {fmtTime(planned)}
        {late > 30 ? ` (${fmtTime(late)} behind)` : ''} · about {steps[index].seconds ?? 0} s here
      </span>
    </div>
  )
}
