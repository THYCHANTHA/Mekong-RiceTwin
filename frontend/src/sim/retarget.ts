import { isoToUtcMs } from '../contracts/validate'

/**
 * Where the timeline should be after the active result is swapped (scenario switching). The selected CALENDAR DATE is kept when the new result has that date;
 * otherwise the nearest date in the new result is used (never a raw array position, never beyond the ends). Returns 0 for an empty result.
 */
export function retargetIndex(oldDates: readonly string[], oldIndex: number, newDates: readonly string[]): number {
  if (newDates.length === 0) return 0
  const date = oldDates[Math.min(Math.max(oldIndex, 0), oldDates.length - 1)]
  if (date === undefined) return Math.min(Math.max(oldIndex, 0), newDates.length - 1)
  const exact = newDates.indexOf(date)
  if (exact >= 0) return exact
  const target = isoToUtcMs(date)
  if (Number.isNaN(target)) return Math.min(Math.max(oldIndex, 0), newDates.length - 1)
  let best = 0
  let bestDist = Number.POSITIVE_INFINITY
  newDates.forEach((d, i) => {
    const dist = Math.abs(isoToUtcMs(d) - target)
    if (dist < bestDist) {
      best = i
      bestDist = dist
    }
  })
  return best
}
