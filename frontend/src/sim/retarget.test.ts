import { describe, expect, it } from 'vitest'
import { retargetIndex } from './retarget'
import { initialTimeline, timelineReducer } from './timeline'

const days = (start: string, n: number) => Array.from({ length: n }, (_, i) => new Date(Date.parse(start) + i * 86_400_000).toISOString().slice(0, 10))

describe('retargetIndex: the selected DATE survives a scenario switch', () => {
  const a = days('2021-06-15', 104)
  it('keeps the same calendar date when both results have it', () => {
    expect(retargetIndex(a, 40, a)).toBe(40)
    expect(retargetIndex(a, 40, days('2021-06-10', 110))).toBe(45) // same date, different position: matched by date, not by index
    expect(retargetIndex(days('2021-06-10', 110), 45, a)).toBe(40)
  })
  it('uses the nearest available date when the new result does not have it (never beyond the ends)', () => {
    const shorter = a.slice(0, 90)
    expect(retargetIndex(a, 100, shorter)).toBe(89) // 14 days past the end of the shorter season -> its last day
    expect(retargetIndex(a, 3, days('2021-06-20', 50))).toBe(0) // before the new start -> its first day
  })
  it('handles an empty new result and out-of-range old indices', () => {
    expect(retargetIndex(a, 5, [])).toBe(0)
    expect(retargetIndex(a, 9999, a)).toBe(103)
    expect(retargetIndex(a, -5, a)).toBe(0)
  })
  it('a date match beats position even when the arrays have equal length', () => {
    expect(retargetIndex(days('2021-06-15', 104), 10, days('2021-06-20', 104))).toBe(5) // 25 Jun is index 5 in the shifted calendar
  })
})

describe('timeline retarget action', () => {
  it('adopts the new length, clamps the index, and keeps playback and speed', () => {
    let s = timelineReducer(initialTimeline(104), { type: 'speed', speed: 10 })
    s = timelineReducer(s, { type: 'play' })
    s = timelineReducer(s, { type: 'retarget', index: 200, dayCount: 90 })
    expect(s).toMatchObject({ dayCount: 90, index: 89, playing: true, speed: 10 })
  })
  it('an empty result stops playback', () => {
    const playing = timelineReducer(initialTimeline(104), { type: 'play' })
    expect(timelineReducer(playing, { type: 'retarget', index: 5, dayCount: 0 })).toMatchObject({ dayCount: 0, index: 0, playing: false })
  })
})
