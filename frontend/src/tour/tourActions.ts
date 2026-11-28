import type { TourActionStep } from './tourSteps'

/**
 * Day 17: operate the REAL controls of the page for a tour step, exactly as a visitor could: choose an option, type a date, press a button.
 * Each control is looked up by its data-testid and must exist and be enabled; otherwise the action stops with a message (nothing is faked).
 */
export class TourActionError extends Error {}

export const byTestId = (id: string): HTMLElement | null => document.querySelector<HTMLElement>(`[data-testid="${id}"]`)

const isEnabled = (el: HTMLElement) => !(el as HTMLButtonElement).disabled

function pause(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(new TourActionError('stopped'))
    const t = setTimeout(resolve, ms)
    signal?.addEventListener('abort', () => { clearTimeout(t); reject(new TourActionError('stopped')) }, { once: true })
  })
}

/** Waits until the control exists and is enabled (for example, a Run button that is disabled while the page is still loading). */
export async function waitForControl(id: string, timeoutMs: number, signal?: AbortSignal, pollMs = 100): Promise<HTMLElement> {
  const end = Date.now() + timeoutMs
  for (;;) {
    const el = byTestId(id)
    if (el && isEnabled(el)) return el
    if (Date.now() > end) throw new TourActionError(el ? `The control "${id}" stayed disabled.` : `The control "${id}" is not on this page.`)
    await pause(pollMs, signal)
  }
}

/** Sets a value the way the browser does when a person changes it, so React's onChange runs (native value setter, then the event). */
function setNativeValue(el: HTMLInputElement | HTMLSelectElement, value: string, event: 'change' | 'input') {
  const proto = el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype
  Object.getOwnPropertyDescriptor(proto, 'value')!.set!.call(el, value)
  el.dispatchEvent(new Event(event, { bubbles: true }))
  if (event === 'input') el.dispatchEvent(new Event('change', { bubbles: true }))
}

export async function runTourAction(steps: TourActionStep[], { timeoutMs = 120_000, signal }: { timeoutMs?: number; signal?: AbortSignal } = {}): Promise<void> {
  for (const s of steps) {
    const el = await waitForControl(s.target, timeoutMs, signal)
    if (s.kind === 'click') {
      el.click()
    } else if (s.kind === 'select') {
      if (!(el instanceof HTMLSelectElement)) throw new TourActionError(`"${s.target}" is not a list.`)
      const opt = Array.from(el.options).find((o) => o.value === s.value)
      if (!opt || opt.disabled) throw new TourActionError(`The option "${s.value}" is not available here.`)
      setNativeValue(el, s.value, 'change')
    } else {
      if (!(el instanceof HTMLInputElement)) throw new TourActionError(`"${s.target}" is not an input field.`)
      setNativeValue(el, s.value, 'input')
    }
    // let React render the change before the next control is used (a Run button reads the state that the previous change set)
    await pause(60, signal)
  }
}
