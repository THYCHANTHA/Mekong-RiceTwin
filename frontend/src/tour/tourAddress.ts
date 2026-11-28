/**
 * Day 17: the address of the guided tour, kept apart from the step texts so that the application shell can find out whether a tour is requested without
 * downloading the tour (it is loaded only when the address asks for it).
 */
export type TourView = 'overview' | 'farm' | 'lab' | 'decision'

export const TOUR_PARAM = 'tour'

/** First step of the tour (the Overview). Kept equal to tourUrl(0) by a unit test. */
export const TOUR_START_URL = '/?view=overview&tour=0'

/** The view of a page from its query string (`null` for the toolchain shell, which has no tour). */
export function viewOf(search: string): TourView | null {
  const v = new URLSearchParams(search).get('view')
  if (v === 'toolchain') return null
  return v === 'overview' || v === 'lab' || v === 'decision' ? v : 'farm'
}

/** The step number in the address (a non-negative integer below `count`), or null when no tour is requested. */
export function requestedStep(search: string, count = Number.POSITIVE_INFINITY): number | null {
  const raw = new URLSearchParams(search).get(TOUR_PARAM)
  if (raw === null || !/^\d+$/.test(raw)) return null
  const i = Number(raw)
  return i < count ? i : null
}

/** The current address without the tour parameter (used when the tour ends). */
export function withoutTour(search: string): string {
  const p = new URLSearchParams(search)
  p.delete(TOUR_PARAM)
  const s = p.toString()
  return s ? `?${s}` : ''
}
