import { describe, expect, it } from 'vitest'
import demoJson from '../fixtures/synthetic_demo_season_v1.json'
import { isoToUtcMs, validateSimulationResult } from './validate'

const clone = (): any => structuredClone(demoJson)

describe('validateSimulationResult', () => {
  it('accepts the committed synthetic season and returns the result', () => {
    const rep = validateSimulationResult(demoJson)
    expect(rep.errors).toEqual([])
    expect(rep.ok).toBe(true)
    expect(rep.result?.daily.dates.length).toBe(104)
  })

  it.each([[null], [undefined], ['text'], [42]])('rejects a non-object input (%s) without throwing', (v) => {
    const rep = validateSimulationResult(v)
    expect(rep.ok).toBe(false)
    expect(rep.result).toBeNull()
  })

  it('rejects an empty object listing the missing required fields', () => {
    const rep = validateSimulationResult({})
    expect(rep.ok).toBe(false)
    expect(rep.errors.join(' ')).toContain('missing required field')
  })

  it('rejects a missing daily series', () => {
    const d = clone()
    delete d.daily.water.ponded_water_mm
    const rep = validateSimulationResult(d)
    expect(rep.ok).toBe(false)
    expect(rep.errors.join(' ')).toContain('ponded_water_mm')
  })

  it('rejects an unknown field (the backend models forbid extras)', () => {
    const d = clone()
    d.daily.water.invented_flooding_index = d.daily.water.ponded_water_mm
    const rep = validateSimulationResult(d)
    expect(rep.ok).toBe(false)
    expect(rep.errors.join(' ')).toContain('invented_flooding_index')
  })

  it('rejects a wrong type', () => {
    const d = clone()
    d.daily.water.ponded_water_mm[3] = '40'
    expect(validateSimulationResult(d).ok).toBe(false)
  })

  it('rejects a series whose length differs from the number of dates', () => {
    const d = clone()
    d.daily.crop.biomass_g_m2.pop()
    const rep = validateSimulationResult(d)
    expect(rep.ok).toBe(false)
    expect(rep.errors.join(' ')).toMatch(/biomass_g_m2 has 103 values but there are 104 dates/)
  })

  it('rejects an empty season', () => {
    const d = clone()
    for (const g of ['weather', 'crop', 'water'] as const) for (const k of Object.keys(d.daily[g])) d.daily[g][k] = []
    d.daily.dates = []
    const rep = validateSimulationResult(d)
    expect(rep.ok).toBe(false)
    expect(rep.errors.join(' ')).toContain('no day to show')
  })

  it('rejects dates that are invalid or not consecutive', () => {
    const d = clone()
    d.daily.dates[5] = '2030-02-31'
    expect(validateSimulationResult(d).errors.join(' ')).toContain('not a valid ISO date')
    const e = clone()
    e.daily.dates[10] = e.daily.dates[12]
    expect(validateSimulationResult(e).errors.join(' ')).toContain('exactly one day')
  })

  it('rejects canopy outside 0..1 and negative ponding instead of clamping them silently', () => {
    const d = clone()
    d.daily.crop.canopy_cover_fraction[0] = 1.4
    d.daily.water.ponded_water_mm[1] = -2
    const rep = validateSimulationResult(d)
    expect(rep.ok).toBe(false)
    expect(rep.errors.join(' ')).toContain('outside 0..1')
    expect(rep.errors.join(' ')).toContain('negative')
  })

  it('rejects NaN / Infinity numbers', () => {
    const d = clone()
    d.daily.water.runoff_mm[2] = Number.NaN
    expect(validateSimulationResult(d).ok).toBe(false)
  })
})

describe('isoToUtcMs', () => {
  it('parses valid dates and rejects impossible ones', () => {
    expect(isoToUtcMs('2030-06-15')).toBe(Date.UTC(2030, 5, 15))
    expect(Number.isNaN(isoToUtcMs('2030-13-01'))).toBe(true)
    expect(Number.isNaN(isoToUtcMs('15/06/2030'))).toBe(true)
  })
})
