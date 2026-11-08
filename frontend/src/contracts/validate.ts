import schemaJson from './simulation_result.schema.json'
import { checkAgainstSchema, type JsonSchema } from './schemaCheck'
import type { SimulationResult } from './simulationResult'

export interface ValidationReport {
  ok: boolean
  errors: string[]
  result: SimulationResult | null
}

const SCHEMA = schemaJson as unknown as JsonSchema
const ISO = /^\d{4}-\d{2}-\d{2}$/

/** Parses an ISO date as UTC midnight (no time-zone drift). */
export function isoToUtcMs(iso: string): number {
  const m = ISO.exec(iso)
  if (!m) return Number.NaN
  const [y, mo, d] = iso.split('-').map(Number)
  const t = Date.UTC(y, mo - 1, d)
  const back = new Date(t)
  return back.getUTCFullYear() === y && back.getUTCMonth() === mo - 1 && back.getUTCDate() === d ? t : Number.NaN
}

/**
 * Structural validation (names/types/no unknown fields, from the exported backend schema) plus the cross-field rules every
 * visual component relies on: one value per date for every daily series, at least one day, ascending consecutive ISO dates.
 * It never repairs or fills data: a problem is reported, and the caller shows it.
 */
export function validateSimulationResult(input: unknown): ValidationReport {
  if (input === null || typeof input !== 'object') return { ok: false, errors: ['no simulation result (value is missing or not an object)'], result: null }
  const errors = checkAgainstSchema(input, SCHEMA)
  if (errors.length > 0) return { ok: false, errors, result: null }
  const r = input as SimulationResult
  const n = r.daily.dates.length
  if (n === 0) errors.push('daily.dates is empty: there is no day to show')
  for (const group of ['weather', 'crop', 'water'] as const) {
    for (const [name, series] of Object.entries(r.daily[group])) {
      if ((series as unknown[]).length !== n) errors.push(`daily.${group}.${name} has ${(series as unknown[]).length} values but there are ${n} dates`)
    }
  }
  let prev = Number.NaN
  r.daily.dates.forEach((d, i) => {
    const t = isoToUtcMs(d)
    if (Number.isNaN(t)) errors.push(`daily.dates[${i}] "${d}" is not a valid ISO date`)
    else if (i > 0 && t - prev !== 86_400_000) errors.push(`daily.dates[${i}] "${d}" does not follow the previous date by exactly one day`)
    prev = t
  })
  r.daily.crop.canopy_cover_fraction.forEach((v, i) => {
    if (v < 0 || v > 1) errors.push(`canopy_cover_fraction[${i}] = ${v} is outside 0..1`)
  })
  r.daily.water.ponded_water_mm.forEach((v, i) => {
    if (v < 0) errors.push(`ponded_water_mm[${i}] = ${v} is negative`)
  })
  return errors.length ? { ok: false, errors: errors.slice(0, 25), result: null } : { ok: true, errors: [], result: r }
}
