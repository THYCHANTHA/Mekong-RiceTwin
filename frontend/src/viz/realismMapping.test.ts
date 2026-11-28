import { describe, expect, it } from 'vitest'
import type { SimulationResult } from '../contracts/simulationResult'
import { buildHillGeometry, triangleCount } from '../scene/farm/riceGeometry'
import { stressTint } from '../scene/farm/RicePlants'
import { SOIL_DRY, SOIL_WET, soilColor } from '../scene/farm/SoilBeds'
import { clone, ospyEnvelope } from '../test-utils/fakes'
import { buildSceneState } from './sceneState'
import { VISUAL_STAGES } from './stage'
import { VISUAL } from './units'

/** Day 14: the realism pass maps model outputs onto soil colour, dry cracks and leaf colour. The REAL recorded engine run (NORMAL 2021) and controlled variants. */
const real = ospyEnvelope.result as SimulationResult
const N = real.daily.dates.length
const at = (r: SimulationResult, i: number) => buildSceneState(r, i).visual

describe('soil wetness and cracks follow the simulated soil water', () => {
  it('stay within [0, 1]; standing water means wet soil and no cracks', () => {
    for (let i = 0; i < N; i++) {
      const v = at(real, i)
      expect(v.soilWetness).toBeGreaterThanOrEqual(0)
      expect(v.soilWetness).toBeLessThanOrEqual(1)
      expect(v.soilCracks).toBeGreaterThanOrEqual(0)
      expect(v.soilCracks).toBeLessThanOrEqual(1)
      if (real.daily.water.ponded_water_mm[i] > VISUAL.PONDING_VISIBLE_MM) {
        expect(v.soilWetness).toBe(1)
        expect(v.soilCracks).toBe(0)
      }
    }
  })

  it('without standing water, the driest day of the season is the driest soil and shows full cracks', () => {
    const w = real.daily.water
    const min = Math.min(...w.soil_water_mm)
    const max = Math.max(...w.soil_water_mm)
    expect(max - min).toBeGreaterThan(VISUAL.SOIL_RANGE_MIN_MM) // the 2021 season has a real dry spell (Day 12 charts)
    const iMin = w.soil_water_mm.indexOf(min)
    expect(w.ponded_water_mm[iMin]).toBeLessThanOrEqual(VISUAL.PONDING_VISIBLE_MM)
    expect(at(real, iMin).soilWetness).toBe(0)
    expect(at(real, iMin).soilCracks).toBe(1)
    // wetness is the linear position of soil water between the season's extremes
    const i = w.soil_water_mm.findIndex((s, k) => w.ponded_water_mm[k] <= VISUAL.PONDING_VISIBLE_MM && s > min && s < max)
    if (i >= 0) expect(at(real, i).soilWetness).toBeCloseTo((w.soil_water_mm[i] - min) / (max - min), 12)
  })

  it('a season whose soil water barely changes is drawn wet (no amplified noise)', () => {
    const r = clone(real)
    r.daily.water.ponded_water_mm = r.daily.water.ponded_water_mm.map(() => 0)
    r.daily.water.soil_water_mm = r.daily.water.soil_water_mm.map((_, k) => 600 + (k % 3)) // 2 mm range
    for (const i of [0, 10, 50]) {
      expect(at(r, i).soilWetness).toBe(1)
      expect(at(r, i).soilCracks).toBe(0)
    }
  })
})

describe('water stress -> leaf colour', () => {
  it('is 1 - Tr/Trx, bounded, and 0 without potential transpiration', () => {
    const r = clone(real)
    r.daily.water.transpiration_mm[30] = 1
    r.daily.water.transpiration_potential_mm[30] = 4
    expect(at(r, 30).waterStress).toBeCloseTo(0.75, 12)
    r.daily.water.transpiration_potential_mm[31] = 0
    expect(at(r, 31).waterStress).toBe(0)
  })

  it('the tint keeps red, lowers blue most (yellow-grey), and includes the biomass darkening', () => {
    expect(stressTint(0, 0)).toEqual([1, 1, 1])
    const [r, g, b] = stressTint(1, 0)
    expect(r).toBe(1)
    expect(g).toBeLessThan(1)
    expect(b).toBeLessThan(g)
    expect(stressTint(0, 1)[0]).toBeCloseTo(0.82, 12)
    expect(stressTint(5, -1)).toEqual(stressTint(1, 0)) // clamped
  })
})

describe('soil colour and the richer rice hills', () => {
  it('soil colour runs from dry clay (wetness 0) to wet mud (wetness 1)', () => {
    expect(`#${soilColor(0).getHexString()}`).toBe(SOIL_DRY)
    expect(`#${soilColor(1).getHexString()}`).toBe(SOIL_WET)
  })

  it('heading and ripening hills carry stems, panicles and grains and stay within the 150-triangle instancing budget', () => {
    const counts = Object.fromEntries(VISUAL_STAGES.map((s) => [s, triangleCount(buildHillGeometry(s))]))
    expect(counts).toEqual({ seedling: 40, tillering: 80, reproductive: 145, ripening: 148 })
  })

  it('leaf colour runs from a darker base to a lighter tip (vertex-colour gradient)', () => {
    const g = buildHillGeometry('tillering')
    const pos = g.getAttribute('position').array
    const col = g.getAttribute('color').array
    let lowG = 0, lowN = 0, highG = 0, highN = 0
    for (let i = 0; i < pos.length / 3; i++) {
      const y = pos[i * 3 + 1]
      if (y < 0.08) { lowG += col[i * 3 + 1]; lowN++ } else if (y > 0.35) { highG += col[i * 3 + 1]; highN++ }
    }
    expect(highG / highN).toBeGreaterThan(lowG / lowN)
  })
})
