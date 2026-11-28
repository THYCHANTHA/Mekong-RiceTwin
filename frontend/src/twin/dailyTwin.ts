/**
 * Day 12: the daily crop and paddy-water twin. PURE functions over ONE SimulationResult: every number here is a contract field, or a sum / ratio of contract
 * fields named next to it. Nothing is estimated, filled or smoothed. A missing or undefined value is returned as null and shown as "not available".
 *
 * The water accounting is the same equation the backend checks (crop_engine/water_balance.py):
 *   storage change = rain + irrigation entering the field + capillary rise + groundwater inflow
 *                    - runoff - deep percolation - tile drainage - soil evaporation - transpiration
 * with storage = soil water + ponded water. The engine's own residual (daily.water.water_balance_residual_mm) is passed through, never recomputed to hide it.
 */
import type { SimulationResult } from '../contracts/simulationResult'
import { stageBoundaries, stageForDap, type VisualStage, VISUAL_STAGES } from '../viz/stage'

/** Running total; the value on day i includes day i. */
export function cumulative(values: readonly number[]): number[] {
  const out: number[] = []
  let s = 0
  for (const v of values) {
    s += v
    out.push(s)
  }
  return out
}

export interface WaterDay {
  date: string
  /** Water entering the field on this day (mm). */
  inputs: { rain: number; irrigationToField: number; capillaryRise: number; groundwaterInflow: number; total: number }
  /** Water leaving the field on this day (mm). */
  outputs: { soilEvaporation: number; transpiration: number; runoff: number; deepPercolation: number; tileDrainage: number; total: number }
  /** End-of-day storage (mm). */
  storage: { ponded: number; soil: number; total: number; change: number }
  /** Gross irrigation as reported by the engine (before application losses). */
  irrigationGross: number
  /** Engine-reported residual of the balance (mm); about 1e-13 when the accounting closes. */
  residual: number
}

export function waterDay(r: SimulationResult, i: number): WaterDay {
  const w = r.daily.water
  const rain = r.daily.weather.rain_mm[i]
  const inputs = { rain, irrigationToField: w.irrigation_to_field_mm[i], capillaryRise: w.capillary_rise_mm[i], groundwaterInflow: w.groundwater_inflow_mm[i], total: w.external_input_mm[i] }
  const outputs = { soilEvaporation: w.soil_evaporation_mm[i], transpiration: w.transpiration_mm[i], runoff: w.runoff_mm[i], deepPercolation: w.deep_percolation_mm[i], tileDrainage: w.tile_drainage_mm[i], total: w.external_output_mm[i] }
  return {
    date: r.daily.dates[i],
    inputs,
    outputs,
    storage: { ponded: w.ponded_water_mm[i], soil: w.soil_water_mm[i], total: w.total_storage_mm[i], change: w.storage_change_mm[i] },
    irrigationGross: w.irrigation_reported_mm[i],
    residual: w.water_balance_residual_mm[i],
  }
}

/**
 * Transpiration deficit = 1 - Tr / Tr,potential (engine fields transpiration_mm and transpiration_potential_mm). It is the share of the day's potential crop
 * transpiration the crop could NOT achieve, an indicator of water stress derived from two engine outputs. null when the potential is zero (no canopy).
 */
export function transpirationDeficit(r: SimulationResult, i: number): number | null {
  const tr = r.daily.water.transpiration_mm[i]
  const trx = r.daily.water.transpiration_potential_mm[i]
  if (!(trx > 1e-9)) return null
  return Math.min(1, Math.max(0, 1 - tr / trx))
}

/** Ratio of an actual to its no-stress engine series on day i (biomass, canopy). null when the no-stress value is zero. */
export function ratioToNoStress(actual: readonly number[], noStress: readonly number[], i: number): number | null {
  const d = noStress[i]
  if (!(d > 1e-9)) return null
  return actual[i] / d
}

export interface CumulativeWater {
  rain: number[]
  irrigationToField: number[]
  evapotranspiration: number[]
  runoffAndPercolation: number[]
}

/** Season-to-date totals (mm), one value per day. Evapotranspiration = soil evaporation + transpiration. */
export function cumulativeWater(r: SimulationResult): CumulativeWater {
  const w = r.daily.water
  return {
    rain: cumulative(r.daily.weather.rain_mm),
    irrigationToField: cumulative(w.irrigation_to_field_mm),
    evapotranspiration: cumulative(w.soil_evaporation_mm.map((e, i) => e + w.transpiration_mm[i])),
    runoffAndPercolation: cumulative(w.runoff_mm.map((q, i) => q + w.deep_percolation_mm[i] + w.tile_drainage_mm[i])),
  }
}

export interface StageBand {
  stage: VisualStage
  /** First and last day INDEX of the band (inclusive). */
  from: number
  to: number
}

/** Contiguous day ranges of the derived visual stage (viz/stage.ts: a drawing convention from the engine's phenology milestones, not a simulated variable). */
export function stageBands(r: SimulationResult): StageBand[] {
  const b = stageBoundaries(r)
  const dap = r.daily.crop.days_after_planting
  const out: StageBand[] = []
  dap.forEach((d, i) => {
    const s = stageForDap(d, b)
    const last = out[out.length - 1]
    if (last && last.stage === s) last.to = i
    else out.push({ stage: s, from: i, to: i })
  })
  return out
}

/** Order of the stages for a progress display; stages that the season never entered are reported as such. */
export function stageProgress(r: SimulationResult, i: number): Array<{ stage: VisualStage; state: 'done' | 'current' | 'upcoming' | 'not_reached' }> {
  const bands = stageBands(r)
  const current = bands.find((b) => i >= b.from && i <= b.to)?.stage
  const reached = new Set(bands.map((b) => b.stage))
  const ci = current ? VISUAL_STAGES.indexOf(current) : -1
  return VISUAL_STAGES.map((stage, k) => ({
    stage,
    state: !reached.has(stage) ? 'not_reached' : stage === current ? 'current' : k < ci ? 'done' : 'upcoming',
  }))
}
