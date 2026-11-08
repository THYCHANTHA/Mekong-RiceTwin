import { describe, expect, it } from 'vitest'
import { buildSceneState, seasonReference } from './sceneState'
import { VISUAL_STAGES, stageBoundaries, type VisualStage } from './stage'
import { mmToSceneHeight } from './units'
import { ospyEnvelope } from '../test-utils/fakes'

/**
 * The mapping of the 3D scene state on ACTUAL AquaCrop-OSPy output (a recorded API response), whose shape differs from the synthetic fixture
 * (real phenology milestones, real ponding, real runoff). Expectations come from the recorded arrays, not from numbers typed here.
 */
const r = ospyEnvelope.result
const n = r.daily.dates.length
const states = Array.from({ length: n }, (_, i) => buildSceneState(r, i))

describe('real engine output -> scene state', () => {
  it('the recorded result is what it claims to be', () => {
    expect(ospyEnvelope.provenance.engine_name).toBe('AquaCrop-OSPy')
    expect(ospyEnvelope.provenance.is_synthetic).toBe(false)
    expect(r.warnings.some((w) => w.code === 'SYNTHETIC_FIXTURE')).toBe(false)
    expect(n).toBe(r.summary.season_length_days)
  })

  it('ponded_water_mm is copied unchanged and drives the water height by the documented factor, on every day', () => {
    states.forEach((s, i) => {
      expect(s.scientific.pondedWaterMm).toBe(r.daily.water.ponded_water_mm[i])
      expect(s.visual.waterHeight).toBeCloseTo(mmToSceneHeight(r.daily.water.ponded_water_mm[i]), 12)
      expect(s.visual.waterVisible).toBe(r.daily.water.ponded_water_mm[i] > 1e-6)
    })
  })

  it('the real initial ponding (40 mm project assumption) is what the first day shows', () => {
    expect(r.request.field.initial_ponding_mm).toBe(40)
    expect(states[0].scientific.pondedWaterMm).toBeGreaterThan(0)
    expect(states[0].visual.waterHeight).toBeGreaterThan(0)
  })

  it('canopy, biomass, Tr, Es and runoff are copied from the engine arrays', () => {
    states.forEach((s, i) => {
      expect(s.scientific.canopyCoverFraction).toBe(r.daily.crop.canopy_cover_fraction[i])
      expect(s.scientific.biomassGm2).toBe(r.daily.crop.biomass_g_m2[i])
      expect(s.scientific.transpirationMm).toBe(r.daily.water.transpiration_mm[i])
      expect(s.scientific.soilEvaporationMm).toBe(r.daily.water.soil_evaporation_mm[i])
      expect(s.scientific.runoffMm).toBe(r.daily.water.runoff_mm[i])
    })
  })

  it('the water never rises above the bund (the engine caps ponding at the bund height)', () => {
    states.forEach((s) => expect(s.visual.waterHeight).toBeLessThanOrEqual(s.visual.bundHeight + 1e-12))
    expect(Math.max(...r.daily.water.ponded_water_mm)).toBeLessThanOrEqual(r.request.field.bund_height_mm + 1e-9)
  })

  it('drainage is drawn exactly on the days the ENGINE reports runoff', () => {
    const days = states.filter((s) => s.scientific.runoffMm > 0)
    expect(days.length).toBeGreaterThan(0)
    states.forEach((s) => expect(s.visual.drainageFlow > 0).toBe(s.scientific.runoffMm > 0))
  })

  it('plant scale follows canopy cover and biomass fraction follows biomass, both within range', () => {
    const peak = r.summary.phenology.peak_canopy_cover_fraction
    states.forEach((s) => {
      expect(s.visual.plantScale).toBeGreaterThanOrEqual(0.7 - 1e-12)
      expect(s.visual.plantScale).toBeLessThanOrEqual(1 + 1e-12)
      expect(s.visual.biomassFraction).toBeCloseTo(Math.min(1, s.scientific.biomassGm2 / r.summary.peak_biomass_g_m2), 12)
    })
    const peakDay = states.reduce((a, b) => (b.scientific.canopyCoverFraction > a.scientific.canopyCoverFraction ? b : a))
    expect(peakDay.scientific.canopyCoverFraction).toBeCloseTo(peak, 12)
    expect(peakDay.visual.plantScale).toBeCloseTo(1, 9)
  })

  it('crop stages come from the real phenology milestones, in order, ending in ripening', () => {
    const order = states.map((s) => VISUAL_STAGES.indexOf(s.visual.stage as VisualStage))
    for (let i = 1; i < order.length; i++) expect(order[i]).toBeGreaterThanOrEqual(order[i - 1])
    expect(states[0].visual.stage).toBe('seedling')
    const b = stageBoundaries(r)
    const ph = r.summary.phenology
    expect(b.reproductiveFromDap).toBe(ph.harvest_index_build_start_dap)
    expect(b.ripeningFromDap).toBe(ph.senescence_start_dap)
    const dap = (i: number) => r.daily.crop.days_after_planting[i]
    expect(states.every((s, i) => (dap(i) >= b.ripeningFromDap ? s.visual.stage === 'ripening' : true))).toBe(true)
    expect(ph.senescence_start_dap).not.toBeNull()
    expect(dap(n - 1)).toBeGreaterThanOrEqual(ph.senescence_start_dap as number)
    expect(states.at(-1)?.visual.stage).toBe('ripening')
    expect(new Set(states.map((s) => s.visual.stage))).toEqual(new Set(VISUAL_STAGES)) // this real season passes through all four
  })

  it('every plot view carries the field-average values (one simulated field)', () => {
    const s = states[60]
    expect(s.plots.length).toBe(6)
    s.plots.forEach((p) => {
      expect(p.source).toBe('field-average')
      expect(p.pondedWaterMm).toBe(s.scientific.pondedWaterMm)
    })
  })

  it('season reference values are derived from the result itself', () => {
    const ref = seasonReference(r)
    expect(ref.peakBiomassGm2).toBe(r.summary.peak_biomass_g_m2)
    expect(ref.maxRunoffMm).toBe(Math.max(...r.daily.water.runoff_mm))
  })

  it('a real result for a failed crop (short season, null milestones) still maps without inventing stages', () => {
    const failed = structuredClone(r)
    failed.summary.phenology.harvest_index_build_start_dap = null
    failed.summary.phenology.senescence_start_dap = null
    const stages = new Set(Array.from({ length: n }, (_, i) => buildSceneState(failed, i).visual.stage))
    expect(stages.has('reproductive')).toBe(false)
    expect(stages.has('ripening')).toBe(false)
  })
})
