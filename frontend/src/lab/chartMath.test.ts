import { describe, expect, it } from 'vitest'
import { dateTicks, fmtNumber, fmtPercent, linePath, linearScale, nearestIndex, niceTicks, segmentCount, valueDomain } from './chartMath'

describe('linearScale', () => {
  it('maps domain ends to range ends, linearly, and inverts', () => {
    const s = linearScale([0, 200], [10, 110])
    expect([s.map(0), s.map(100), s.map(200)]).toEqual([10, 60, 110])
    expect(s.invert(60)).toBe(100)
  })
  it('supports an inverted range (SVG y axis) and a flat domain without NaN', () => {
    expect(linearScale([0, 10], [100, 0]).map(10)).toBe(0)
    expect(Number.isFinite(linearScale([5, 5], [0, 100]).map(5))).toBe(true)
  })
})

describe('niceTicks', () => {
  it('covers the data with round steps', () => {
    const t = niceTicks(0, 7.3, 5)
    expect(t.ticks).toEqual([0, 2, 4, 6, 8])
    expect(t.domain).toEqual([0, 8])
  })
  it('handles negative ranges, tiny ranges and a flat value', () => {
    expect(niceTicks(-3.2, 4.1, 4).ticks[0]).toBeLessThanOrEqual(-3.2)
    expect(niceTicks(0, 0.0123, 5).ticks.at(-1)).toBeGreaterThanOrEqual(0.0123)
    const flat = niceTicks(5, 5)
    expect(flat.domain[0]).toBeLessThan(5)
    expect(flat.domain[1]).toBeGreaterThan(5)
  })
  it('never returns NaN ticks for non-finite input', () => {
    expect(niceTicks(Number.NaN, 1).ticks.every(Number.isFinite)).toBe(true)
  })
})

describe('valueDomain', () => {
  it('ignores nulls and can force a zero baseline', () => {
    expect(valueDomain([[null, 3, 9], [2, null]])).toEqual({ min: 2, max: 9, empty: false })
    expect(valueDomain([[4, 9]], { zero: true })).toEqual({ min: 0, max: 9, empty: false })
  })
  it('reports empty data explicitly (no invented domain)', () => {
    expect(valueDomain([[null, null], []]).empty).toBe(true)
  })
})

describe('linePath: gaps are gaps', () => {
  const x = (i: number) => i * 10
  const y = (v: number) => 100 - v
  it('draws one connected segment for complete data', () => {
    expect(linePath([1, 2, 3], x, y)).toBe('M0.00 99.00L10.00 98.00L20.00 97.00')
    expect(segmentCount([1, 2, 3])).toBe(1)
  })
  it('breaks the line at a null instead of bridging or drawing zero', () => {
    const d = linePath([1, 2, null, 4, 5], x, y)
    expect(d).toBe('M0.00 99.00L10.00 98.00M30.00 96.00L40.00 95.00')
    expect(segmentCount([1, 2, null, 4, 5])).toBe(2)
  })
  it('a series that ends early (trailing nulls) is simply shorter, with no tail', () => {
    const d = linePath([5, 6, null, null], x, y)
    expect(d).toBe('M0.00 95.00L10.00 94.00')
    expect(d).not.toContain('100.00')
  })
  it('returns an empty path when there is no data', () => {
    expect(linePath([null, null], x, y)).toBe('')
    expect(segmentCount([])).toBe(0)
  })
})

describe('dateTicks and nearestIndex', () => {
  const dates = Array.from({ length: 104 }, (_, i) => new Date(Date.UTC(2021, 5, 15) + i * 86_400_000).toISOString().slice(0, 10))
  it('labels evenly spaced dates including both ends, in UTC', () => {
    const t = dateTicks(dates, 6)
    expect(t[0]).toEqual({ index: 0, label: '15 Jun' })
    expect(t.at(-1)?.index).toBe(103)
    expect(t.length).toBe(6)
    expect(dateTicks(['2021-12-31'])).toEqual([{ index: 0, label: '31 Dec' }])
    expect(dateTicks([])).toEqual([])
  })
  it('finds the nearest date index from a pixel and clamps', () => {
    const s = linearScale([0, 103], [0, 1030])
    expect(nearestIndex(500, s, 104)).toBe(50)
    expect(nearestIndex(-50, s, 104)).toBe(0)
    expect(nearestIndex(5000, s, 104)).toBe(103)
    expect(nearestIndex(10, s, 0)).toBe(0)
  })
})

describe('formatting', () => {
  it('formats numbers compactly and percentages with sign', () => {
    expect(fmtNumber(7.32283)).toBe('7.3')
    expect(fmtNumber(1796)).toBe('1,796')
    expect(fmtNumber(Number.NaN)).toBe('n/a')
    expect(fmtPercent(-52.305)).toBe('-52.3 %')
    expect(fmtPercent(0.9058)).toBe('+0.9 %')
    expect(fmtPercent(470.77)).toBe('+471 %')
  })
})

import { spreadLabels } from './chartMath'

describe('spreadLabels', () => {
  it('keeps well separated labels where they are', () => {
    expect(spreadLabels([10, 50, 90], 12)).toEqual([10, 50, 90])
  })
  it('pushes colliding labels apart by at least the gap, preserving order', () => {
    const out = spreadLabels([50, 51, 52], 12)
    expect(out[1] - out[0]).toBeGreaterThanOrEqual(12 - 1e-9)
    expect(out[2] - out[1]).toBeGreaterThanOrEqual(12 - 1e-9)
    expect(out[0]).toBeLessThan(out[1])
  })
  it('respects the bounds and returns labels in the input order', () => {
    const out = spreadLabels([95, 94, 10], 12, 0, 100)
    expect(Math.max(...out)).toBeLessThanOrEqual(100)
    expect(out[2]).toBe(10)
    expect(Math.abs(out[0] - out[1])).toBeGreaterThanOrEqual(12 - 1e-9)
  })
})
