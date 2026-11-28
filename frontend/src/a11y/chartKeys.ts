/**
 * Day 16: keyboard operation of the day charts. A focused chart moves the page's selected day like a slider:
 * ArrowRight / ArrowUp +1, ArrowLeft / ArrowDown -1, PageUp +7, PageDown -7, Home first day, End last day. Returns null for other keys.
 */
export function nextIndexForKey(key: string, index: number, count: number): number | null {
  if (count <= 0) return null
  const last = count - 1
  const from = index < 0 ? 0 : Math.min(index, last)
  const step: Record<string, number> = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1, PageUp: 7, PageDown: -7 }
  if (key === 'Home') return 0
  if (key === 'End') return last
  if (key in step) return Math.max(0, Math.min(last, from + step[key]))
  return null
}

export const CHART_KEYS_HINT = 'Use the arrow keys to change the selected day (Page Up / Page Down: one week, Home / End: first / last day).'
