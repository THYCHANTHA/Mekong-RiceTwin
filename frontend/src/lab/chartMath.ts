/**
 * Pure chart geometry. Every pixel position comes from the data through these functions; no data value is typed into a component.
 * Missing values (null) are never drawn as zero and never bridged: a line breaks at a gap.
 */
export interface Scale {
  domain: [number, number]
  range: [number, number]
  map: (v: number) => number
  invert: (px: number) => number
}

export function linearScale(domain: [number, number], range: [number, number]): Scale {
  const [d0, d1] = domain
  const span = d1 - d0 || 1 // a flat domain maps to the start of the range instead of dividing by zero
  const map = (v: number) => range[0] + ((v - d0) / span) * (range[1] - range[0])
  const invert = (px: number) => d0 + ((px - range[0]) / (range[1] - range[0] || 1)) * span
  return { domain, range, map, invert }
}

/** "Nice" tick values covering [min, max] (1, 2, 5 x 10^n steps). Returns the ticks and the padded domain they span. */
export function niceTicks(min: number, max: number, target = 5): { ticks: number[]; domain: [number, number] } {
  if (!Number.isFinite(min) || !Number.isFinite(max)) return { ticks: [0, 1], domain: [0, 1] }
  if (max === min) {
    const pad = Math.abs(min) > 0 ? Math.abs(min) * 0.1 : 1
    min -= pad
    max += pad
  }
  const raw = (max - min) / Math.max(1, target)
  const mag = 10 ** Math.floor(Math.log10(raw))
  const norm = raw / mag
  const step = (norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 5 ? 5 : 10) * mag
  const lo = Math.floor(min / step) * step
  const hi = Math.ceil(max / step) * step
  const ticks: number[] = []
  for (let v = lo; v <= hi + step * 1e-9; v += step) ticks.push(Number(v.toPrecision(12)))
  return { ticks, domain: [ticks[0], ticks[ticks.length - 1]] }
}

/** Value domain of several series, ignoring nulls. `zero` forces the baseline to 0 (bars, cumulative amounts). Empty data -> `empty: true`. */
export function valueDomain(series: ReadonlyArray<ReadonlyArray<number | null>>, opts: { zero?: boolean } = {}): { min: number; max: number; empty: boolean } {
  let min = Number.POSITIVE_INFINITY
  let max = Number.NEGATIVE_INFINITY
  for (const s of series) for (const v of s) if (v !== null && Number.isFinite(v)) {
    if (v < min) min = v
    if (v > max) max = v
  }
  if (min === Number.POSITIVE_INFINITY) return { min: 0, max: 1, empty: true }
  if (opts.zero) {
    min = Math.min(min, 0)
    max = Math.max(max, 0)
  }
  return { min, max, empty: false }
}

/** SVG path of a series on an aligned axis. A null value ends the current segment: the line is broken there, never connected across and never drawn to zero. */
export function linePath(values: ReadonlyArray<number | null>, x: (i: number) => number, y: (v: number) => number): string {
  let d = ''
  let open = false
  values.forEach((v, i) => {
    if (v === null || !Number.isFinite(v)) {
      open = false
      return
    }
    d += `${open ? 'L' : 'M'}${x(i).toFixed(2)} ${y(v).toFixed(2)}`
    open = true
  })
  return d
}

/** Number of separate drawn segments (used by tests and to decide whether a lone point needs a marker). */
export function segmentCount(values: ReadonlyArray<number | null>): number {
  let n = 0
  let open = false
  for (const v of values) {
    if (v === null || !Number.isFinite(v)) open = false
    else if (!open) {
      n += 1
      open = true
    }
  }
  return n
}

export interface DateTick {
  index: number
  label: string
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** About `count` evenly spaced date ticks, labelled "15 Jun" (UTC; no time-zone drift). Always includes the first and last date. */
export function dateTicks(dates: readonly string[], count = 6): DateTick[] {
  if (dates.length === 0) return []
  const label = (iso: string) => `${Number(iso.slice(8, 10))} ${MONTHS[Number(iso.slice(5, 7)) - 1]}`
  if (dates.length <= count) return dates.map((d, i) => ({ index: i, label: label(d) }))
  const out: DateTick[] = []
  for (let k = 0; k < count; k++) {
    const i = Math.round((k * (dates.length - 1)) / (count - 1))
    if (!out.length || out[out.length - 1].index !== i) out.push({ index: i, label: label(dates[i]) })
  }
  return out
}

/** Index of the date axis position closest to a pixel x (clamped). */
export function nearestIndex(px: number, x: Scale, n: number): number {
  if (n <= 0) return 0
  return Math.min(n - 1, Math.max(0, Math.round(x.invert(px))))
}

/** Compact number formatting for tick labels and values (no scientific notation, trims trailing zeros). */
export function fmtNumber(v: number, digits = 1): string {
  if (!Number.isFinite(v)) return 'n/a'
  const a = Math.abs(v)
  const d = a >= 1000 ? 0 : a >= 100 ? 0 : a >= 10 ? 1 : digits
  return v.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: d })
}

/** Signed percent text such as "-52.3 %" or "+0.9 %". */
export function fmtPercent(v: number): string {
  const s = Math.abs(v) >= 100 ? v.toFixed(0) : v.toFixed(1)
  return `${v > 0 ? '+' : ''}${s} %`
}

/** Moves label y-positions apart so no two are closer than `minGap` (keeping their order). Used for the direct labels at the end of lines. */
export function spreadLabels(ys: readonly number[], minGap: number, lo = Number.NEGATIVE_INFINITY, hi = Number.POSITIVE_INFINITY): number[] {
  const order = ys.map((y, i) => ({ y, i })).sort((a, b) => a.y - b.y)
  for (let k = 0; k < order.length; k++) order[k].y = Math.max(lo, k === 0 ? order[k].y : Math.max(order[k].y, order[k - 1].y + minGap))
  for (let k = order.length - 1; k >= 0; k--) {
    if (order[k].y > hi) order[k].y = hi
    if (k < order.length - 1 && order[k].y > order[k + 1].y - minGap) order[k].y = order[k + 1].y - minGap
  }
  const out = new Array<number>(ys.length)
  for (const o of order) out[o.i] = o.y
  return out
}
