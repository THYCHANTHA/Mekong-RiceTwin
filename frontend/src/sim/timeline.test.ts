import { describe, expect, it } from 'vitest'
import { DEFAULT_SPEED, indexOfDate, initialTimeline, timelineReducer, type TimelineAction, type TimelineState } from './timeline'

const run = (s: TimelineState, ...a: TimelineAction[]): TimelineState => a.reduce(timelineReducer, s)
const N = 104

describe('timeline reducer: selects an index, computes nothing agricultural', () => {
  it('starts paused on the first day', () => {
    const s = initialTimeline(N)
    expect(s).toMatchObject({ index: 0, playing: false, speed: DEFAULT_SPEED, dayCount: N })
  })

  it('select clamps to the first and last day and truncates fractions', () => {
    const s = initialTimeline(N)
    expect(run(s, { type: 'select', index: -5 }).index).toBe(0)
    expect(run(s, { type: 'select', index: 999 }).index).toBe(N - 1)
    expect(run(s, { type: 'select', index: 41.9 }).index).toBe(41)
    expect(run(s, { type: 'select', index: Number.NaN }).index).toBe(0)
  })

  it('next / prev move by one day and stop at the boundaries', () => {
    let s = run(initialTimeline(N), { type: 'select', index: N - 1 }, { type: 'next' })
    expect(s.index).toBe(N - 1)
    s = run(s, { type: 'prev' })
    expect(s.index).toBe(N - 2)
    s = run(initialTimeline(N), { type: 'prev' })
    expect(s.index).toBe(0)
  })

  it('manual navigation pauses playback', () => {
    const s = run(initialTimeline(N), { type: 'play' }, { type: 'next' })
    expect(s.playing).toBe(false)
  })

  it('play / pause / toggle', () => {
    let s = run(initialTimeline(N), { type: 'play' })
    expect(s.playing).toBe(true)
    s = run(s, { type: 'pause' })
    expect(s.playing).toBe(false)
    s = run(s, { type: 'toggle' })
    expect(s.playing).toBe(true)
    s = run(s, { type: 'toggle' })
    expect(s.playing).toBe(false)
  })

  it('tick advances by speed x seconds, carrying fractions exactly', () => {
    let s = run(initialTimeline(N), { type: 'speed', speed: 2 }, { type: 'play' })
    s = run(s, { type: 'tick', seconds: 0.25 })
    expect(s.index).toBe(0)
    s = run(s, { type: 'tick', seconds: 0.25 })
    expect(s.index).toBe(1)
    s = run(s, { type: 'tick', seconds: 1 })
    expect(s.index).toBe(3)
  })

  it('does nothing on tick while paused or for non-positive time', () => {
    const s = initialTimeline(N)
    expect(run(s, { type: 'tick', seconds: 5 }).index).toBe(0)
    const p = run(s, { type: 'play' })
    expect(run(p, { type: 'tick', seconds: 0 }).index).toBe(0)
    expect(run(p, { type: 'tick', seconds: -1 }).index).toBe(0)
  })

  it('stops (does not wrap) on the last day when playback reaches the end', () => {
    let s = run(initialTimeline(N), { type: 'select', index: N - 3 }, { type: 'speed', speed: 20 }, { type: 'play' })
    s = run(s, { type: 'tick', seconds: 5 })
    expect(s.index).toBe(N - 1)
    expect(s.playing).toBe(false)
  })

  it('pressing play on the last day restarts from the first day', () => {
    const s = run(initialTimeline(N), { type: 'select', index: N - 1 }, { type: 'play' })
    expect(s).toMatchObject({ index: 0, playing: true })
  })

  it('reset returns to the first day and stops, keeping the chosen speed', () => {
    const s = run(initialTimeline(N), { type: 'speed', speed: 10 }, { type: 'select', index: 50 }, { type: 'play' }, { type: 'reset' })
    expect(s).toMatchObject({ index: 0, playing: false, speed: 10 })
  })

  it('only offers the documented speeds', () => {
    const s = initialTimeline(N)
    expect(run(s, { type: 'speed', speed: 5 }).speed).toBe(5)
    expect(run(s, { type: 'speed', speed: 3 }).speed).toBe(DEFAULT_SPEED)
  })

  it('an empty result cannot be played or navigated', () => {
    const s = initialTimeline(0)
    expect(run(s, { type: 'play' }).playing).toBe(false)
    expect(run(s, { type: 'next' }).index).toBe(0)
    expect(run(s, { type: 'select', index: 3 }).index).toBe(0)
  })

  it('a single-day result stays on day 0', () => {
    const s = run(initialTimeline(1), { type: 'next' }, { type: 'play' }, { type: 'tick', seconds: 3 })
    expect(s.index).toBe(0)
  })

  it('load resets everything for a new result', () => {
    expect(run(initialTimeline(N), { type: 'select', index: 9 }, { type: 'load', dayCount: 30 })).toMatchObject({ index: 0, dayCount: 30 })
  })

  it('finds the index of a date and -1 outside the period', () => {
    const dates = ['2030-06-15', '2030-06-16', '2030-06-17']
    expect(indexOfDate(dates, '2030-06-16')).toBe(1)
    expect(indexOfDate(dates, '2030-06-14')).toBe(-1)
  })
})
