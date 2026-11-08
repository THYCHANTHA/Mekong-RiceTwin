/**
 * Timeline state. It holds ONE number that matters: the selected index into the already-computed immutable daily result.
 * It never reads or computes any agricultural value; the result is only needed for its length and its dates.
 */
export const SPEEDS_DAYS_PER_SECOND = [1, 2, 5, 10, 20] as const
export const DEFAULT_SPEED = 2

export interface TimelineState {
  index: number
  dayCount: number
  playing: boolean
  speed: number
  /** Fractional days accumulated while playing. */
  carry: number
}

export type TimelineAction =
  | { type: 'select'; index: number }
  | { type: 'next' }
  | { type: 'prev' }
  | { type: 'play' }
  | { type: 'pause' }
  | { type: 'toggle' }
  | { type: 'reset' }
  | { type: 'speed'; speed: number }
  | { type: 'tick'; seconds: number }
  | { type: 'load'; dayCount: number }
  | { type: 'retarget'; index: number; dayCount: number }

export function initialTimeline(dayCount: number): TimelineState {
  return { index: 0, dayCount: Math.max(0, dayCount), playing: false, speed: DEFAULT_SPEED, carry: 0 }
}

const clampIndex = (i: number, n: number): number => (n <= 0 ? 0 : Math.min(n - 1, Math.max(0, Math.trunc(i))))

export function timelineReducer(s: TimelineState, a: TimelineAction): TimelineState {
  const last = s.dayCount - 1
  switch (a.type) {
    case 'load':
      return initialTimeline(a.dayCount)
    case 'retarget': {
      // The active result was swapped (scenario switch): adopt its length and the date-matched index; keep playback state and speed.
      const n = Math.max(0, a.dayCount)
      return { ...s, dayCount: n, index: clampIndex(a.index, n), playing: n === 0 ? false : s.playing }
    }
    case 'select':
      return Number.isFinite(a.index) ? { ...s, index: clampIndex(a.index, s.dayCount), playing: false, carry: 0 } : s
    case 'next':
      return { ...s, index: clampIndex(s.index + 1, s.dayCount), playing: false, carry: 0 }
    case 'prev':
      return { ...s, index: clampIndex(s.index - 1, s.dayCount), playing: false, carry: 0 }
    case 'play':
      if (s.dayCount === 0) return s
      // Playing from the last day restarts from the first (what a video player does) - an explicit, tested rule.
      return { ...s, playing: true, index: s.index >= last ? 0 : s.index, carry: 0 }
    case 'pause':
      return { ...s, playing: false, carry: 0 }
    case 'toggle':
      return timelineReducer(s, { type: s.playing ? 'pause' : 'play' })
    case 'reset':
      return { ...s, index: 0, playing: false, carry: 0 }
    case 'speed':
      return (SPEEDS_DAYS_PER_SECOND as readonly number[]).includes(a.speed) ? { ...s, speed: a.speed } : s
    case 'tick': {
      if (!s.playing || s.dayCount === 0 || !(a.seconds > 0)) return s
      const total = s.carry + a.seconds * s.speed
      const steps = Math.floor(total)
      const carry = total - steps
      const index = s.index + steps
      if (index >= last) return { ...s, index: last, playing: false, carry: 0 } // stops on the last day, never wraps
      return { ...s, index, carry }
    }
  }
}

/** Index of an ISO date in the result's dates, or -1 when the date is not inside the simulated period. */
export function indexOfDate(dates: readonly string[], iso: string): number {
  return dates.indexOf(iso)
}
