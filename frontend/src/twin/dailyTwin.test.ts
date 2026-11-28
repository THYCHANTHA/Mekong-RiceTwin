import { describe, expect, it } from 'vitest'
import type { SimulationResult } from '../contracts/simulationResult'
import { loadDemoSeason } from '../fixtures/loadDemoSeason'
import { clone, ospyEnvelope } from '../test-utils/fakes'
import { stageBoundaries, stageForDap } from '../viz/stage'
import { cumulative, cumulativeWater, ratioToNoStress, stageBands, stageProgress, transpirationDeficit, waterDay } from './dailyTwin'

/** The REAL recorded engine run (AquaCrop-OSPy 3.1.0, NORMAL 2021) and the synthetic season. */
const real = ospyEnvelope.result as SimulationResult
const synthetic = loadDemoSeason().report.result as SimulationResult

describe('cumulative', () => {
  it('running total including the day itself; empty stays empty', () => {
    expect(cumulative([1, 2, 0, 3.5])).toEqual([1, 3, 3, 6.5])
    expect(cumulative([])).toEqual([])
  })
})

describe('waterDay on the real engine result', () => {
  it('passes every term through from the contract (nothing recomputed or filled)', () => {
    const w = real.daily.water
    for (const i of [0, 17, 52, real.daily.dates.length - 1]) {
      const d = waterDay(real, i)
      expect(d.date).toBe(real.daily.dates[i])
      expect(d.inputs.rain).toBe(real.daily.weather.rain_mm[i])
      expect(d.inputs.irrigationToField).toBe(w.irrigation_to_field_mm[i])
      expect(d.outputs.transpiration).toBe(w.transpiration_mm[i])
      expect(d.outputs.soilEvaporation).toBe(w.soil_evaporation_mm[i])
      expect(d.storage.ponded).toBe(w.ponded_water_mm[i])
      expect(d.storage.soil).toBe(w.soil_water_mm[i])
      expect(d.inputs.total).toBe(w.external_input_mm[i])
      expect(d.outputs.total).toBe(w.external_output_mm[i])
      expect(d.residual).toBe(w.water_balance_residual_mm[i])
    }
  })

  it('the displayed terms satisfy the backend balance: inputs - outputs = storage change (every day)', () => {
    for (let i = 0; i < real.daily.dates.length; i++) {
      const d = waterDay(real, i)
      const inSum = d.inputs.rain + d.inputs.irrigationToField + d.inputs.capillaryRise + d.inputs.groundwaterInflow
      const outSum = d.outputs.soilEvaporation + d.outputs.transpiration + d.outputs.runoff + d.outputs.deepPercolation + d.outputs.tileDrainage
      expect(inSum).toBeCloseTo(d.inputs.total, 9)
      expect(outSum).toBeCloseTo(d.outputs.total, 9)
      expect(inSum - outSum - d.storage.change).toBeCloseTo(d.residual, 9)
      expect(Math.abs(d.residual)).toBeLessThan(1e-6)
      expect(d.storage.total).toBeCloseTo(d.storage.ponded + d.storage.soil, 9)
    }
  })
})

describe('cumulativeWater', () => {
  it('ends at the season totals reported by the engine summary', () => {
    const c = cumulativeWater(real)
    const n = real.daily.dates.length - 1
    expect(c.rain[n]).toBeCloseTo(real.summary.rain_mm, 6)
    expect(c.evapotranspiration[n]).toBeCloseTo(real.summary.evapotranspiration_mm, 6)
    expect(c.irrigationToField[n]).toBeCloseTo(real.summary.irrigation_to_field_mm, 6)
    expect(c.runoffAndPercolation[n]).toBeCloseTo(real.summary.runoff_mm + real.summary.deep_percolation_mm + real.summary.tile_drainage_mm, 6)
    for (const k of Object.values(c)) for (let i = 1; i < k.length; i++) expect(k[i]).toBeGreaterThanOrEqual(k[i - 1] - 1e-12)
  })
})

describe('transpirationDeficit and ratioToNoStress', () => {
  it('is 1 - Tr/Trx, bounded to [0, 1], and null when there is no potential transpiration', () => {
    const r = clone(real)
    r.daily.water.transpiration_mm[5] = 1
    r.daily.water.transpiration_potential_mm[5] = 4
    expect(transpirationDeficit(r, 5)).toBeCloseTo(0.75, 12)
    r.daily.water.transpiration_potential_mm[6] = 0
    expect(transpirationDeficit(r, 6)).toBeNull()
    r.daily.water.transpiration_mm[7] = 5
    r.daily.water.transpiration_potential_mm[7] = 4
    expect(transpirationDeficit(r, 7)).toBe(0)
  })

  it('on the ponded real season the crop transpires its potential on almost every day', () => {
    const defs = real.daily.dates.map((_, i) => transpirationDeficit(real, i)).filter((v): v is number => v !== null)
    expect(defs.length).toBeGreaterThan(50)
    expect(defs.filter((v) => v < 0.005).length / defs.length).toBeGreaterThan(0.8)
  })

  it('ratio to the no-stress series; null when the no-stress value is zero', () => {
    expect(ratioToNoStress([2, 3], [4, 0], 0)).toBe(0.5)
    expect(ratioToNoStress([2, 3], [4, 0], 1)).toBeNull()
  })
})

describe('stage bands', () => {
  it('cover every day exactly once, in stage order, and agree with viz/stage.ts', () => {
    for (const r of [real, synthetic]) {
      const bands = stageBands(r)
      expect(bands[0].from).toBe(0)
      expect(bands[bands.length - 1].to).toBe(r.daily.dates.length - 1)
      for (let k = 1; k < bands.length; k++) expect(bands[k].from).toBe(bands[k - 1].to + 1)
      const b = stageBoundaries(r)
      for (const band of bands) for (let i = band.from; i <= band.to; i++) expect(stageForDap(r.daily.crop.days_after_planting[i], b)).toBe(band.stage)
    }
  })

  it('progress marks done / current / upcoming; a stage never entered is not_reached', () => {
    const last = real.daily.dates.length - 1
    const p = stageProgress(real, last)
    expect(p.find((x) => x.state === 'current')?.stage).toBe('ripening')
    expect(p.filter((x) => x.state === 'done').map((x) => x.stage)).toEqual(['seedling', 'tillering', 'reproductive'])
    expect(stageProgress(real, 0).find((x) => x.state === 'current')?.stage).toBe('seedling')
    const r = clone(real)
    r.summary.phenology.senescence_start_dap = null
    r.summary.phenology.harvest_index_build_start_dap = null
    expect(stageProgress(r, last).filter((x) => x.state === 'not_reached').map((x) => x.stage)).toEqual(['reproductive', 'ripening'])
  })
})
