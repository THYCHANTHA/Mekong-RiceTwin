import { useCallback, useEffect, useRef, useState } from 'react'
import { prefersReducedMotion } from '../a11y/motion'
import { TourActionError, byTestId, runTourAction } from './tourActions'
import { BADGE_TEXT, TOUR_STEPS, VIEW_NAME, stepFromSearch, tourUrl, withoutTour, type TourStep, type TourView } from './tourSteps'

type ActionState = { phase: 'idle' } | { phase: 'running' } | { phase: 'done' } | { phase: 'error'; message: string }

interface Props {
  view: TourView
  steps?: TourStep[]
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
export function GuidedTour({ view, steps = TOUR_STEPS, navigate = (url) => window.location.assign(url), search = window.location.search }: Props) {
  const [index, setIndex] = useState<number | null>(() => stepFromSearch(search, steps.length))
  const [found, setFound] = useState(false)
  const [action, setAction] = useState<ActionState>({ phase: 'idle' })
  const [side, setSide] = useState<'left' | 'right'>('right')
  const titleRef = useRef<HTMLHeadingElement>(null)
  const step = index === null ? null : steps[index]
  const wrongView = step !== null && step.view !== view

  // a step of another view (for example an edited address): open that view
  useEffect(() => {
    if (index !== null && wrongView) navigate(tourUrl(index, steps))
  }, [index, wrongView, navigate, steps])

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
        navigate(tourUrl(i, steps))
        return
      }
      setIndex(i)
      window.history.replaceState(null, '', tourUrl(i, steps))
    },
    [steps, view, navigate],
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
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [index, exit])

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
          Guided tour · step {index + 1} of {steps.length} · {VIEW_NAME[step.view]}
        </p>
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
      <p className="tour-keys">Tab moves between the buttons · Escape leaves the tour</p>
    </section>
  )
}
