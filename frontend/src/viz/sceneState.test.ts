import { describe, expect, it } from 'vitest'
import type { SimulationResult } from '../contracts/simulationResult'
import { loadDemoSeason } from '../fixtures/loadDemoSeason'
import { FRINGE_LAYOUT, PLOT_IDS, PLOT_LAYOUTS } from './plots'
import { SceneStateError, buildSceneState, seasonReference } from './sceneState'
import { VISUAL_STAGES, stageBoundaries, stageForDap } from './stage'
import { VISUAL, mmToSceneHeight, sceneHeightToMm } from './units'
import { fmtDate, fmtMm } from './format'

const base = loadDemoSeason().report.result as SimulationResult
const clone = (): SimulationResult => structuredClone(base)
const n = base.daily.dates.length

describe('ponded water -> water height', () => {
  it('keeps the scientific value untouched and exaggerates only the scene height, by the documented factor', () => {
    const r = clone()
    r.daily.water.ponded_water_mm[10] = 40
    const s = buildSceneState(r, 10)
    expect(s.scientific.pondedWaterMm).toBe(40)
    expect(s.visual.waterHeight).toBeCloseTo((40 / 1000) * VISUAL.WATER_VERTICAL_EXAGGERATION, 12)
    expect(sceneHeightToMm(s.visual.waterHeight)).toBeCloseTo(40, 9)
  })

  it('is exactly metres x exaggeration for several depths and round-trips back to the simulated mm', () => {
    for (const mm of [0, 0.5, 10, 40, 100, 150]) {
      expect(mmToSceneHeight(mm)).toBeCloseTo((mm / 1000) * 3, 12)
      expect(sceneHeightToMm(mmToSceneHeight(mm))).toBeCloseTo(mm, 9)
    }
  })

  it('the bund uses the same factor, so depth / bund ratio is geometrically true', () => {
    const r = clone()
    r.daily.water.ponded_water_mm[0] = 75
    const s = buildSceneState(r, 0)
    expect(s.visual.waterHeight / s.visual.bundHeight).toBeCloseTo(75 / base.request.field.bund_height_mm, 12)
    expect(s.bundHeightMm).toBe(150)
  })

  it('zero ponding is "no water" (hidden), not a thin sheet', () => {
    const r = clone()
    r.daily.water.ponded_water_mm[3] = 0
    const s = buildSceneState(r, 3)
    expect(s.visual.waterVisible).toBe(false)
    expect(s.visual.waterHeight).toBe(0)
    expect(s.scientific.pondedWaterMm).toBe(0)
  })

  it('the demonstration season contains zero-ponding days and every one is rendered as no water', () => {
    let zero = 0
    for (let i = 0; i < n; i++) {
      const s = buildSceneState(base, i)
      if (s.scientific.pondedWaterMm === 0) {
        zero++
        expect(s.visual.waterVisible).toBe(false)
      }
    }
    expect(zero).toBeGreaterThan(0)
  })

  it('never shows more water than the bund holds (no artificial flooding)', () => {
    for (let i = 0; i < n; i++) {
      const s = buildSceneState(base, i)
      expect(s.visual.waterHeight).toBeLessThanOrEqual(s.visual.bundHeight + 1e-12)
    }
  })

  it('without bunds the engine keeps no ponding, so no water is drawn even if a value were present', () => {
    const r = clone()
    r.request.field.bunds = false
    r.daily.water.ponded_water_mm[2] = 20
    const s = buildSceneState(r, 2)
    expect(s.visual.waterVisible).toBe(false)
    expect(s.visual.bundHeight).toBe(0)
  })
})

describe('canopy / biomass / transpiration / evaporation / runoff -> visuals', () => {
  it('plant scale grows monotonically with canopy cover and stays inside the documented range', () => {
    let prevCc = -1
    const pairs = Array.from({ length: n }, (_, i) => buildSceneState(base, i)).map((s) => [s.scientific.canopyCoverFraction, s.visual.plantScale] as const)
    pairs.sort((a, b) => a[0] - b[0])
    for (const [cc, sc] of pairs) {
      expect(cc).toBeGreaterThanOrEqual(prevCc)
      expect(sc).toBeGreaterThanOrEqual(VISUAL.PLANT_SCALE_MIN - 1e-12)
      expect(sc).toBeLessThanOrEqual(VISUAL.PLANT_SCALE_MAX + 1e-12)
      prevCc = cc
    }
    for (let k = 1; k < pairs.length; k++) expect(pairs[k][1]).toBeGreaterThanOrEqual(pairs[k - 1][1] - 1e-12)
  })

  it('the peak-canopy day shows full scale; copies the canopy value unchanged', () => {
    const peakIdx = base.daily.crop.canopy_cover_fraction.indexOf(Math.max(...base.daily.crop.canopy_cover_fraction))
    const s = buildSceneState(base, peakIdx)
    expect(s.visual.plantScale).toBeCloseTo(1, 9)
    expect(s.scientific.canopyCoverFraction).toBe(base.daily.crop.canopy_cover_fraction[peakIdx])
  })

  it('biomass fraction is biomass / peak biomass and reaches 1 on the last day of the demo season', () => {
    expect(buildSceneState(base, n - 1).visual.biomassFraction).toBeCloseTo(1, 6)
    const mid = buildSceneState(base, 40)
    expect(mid.visual.biomassFraction).toBeCloseTo(base.daily.crop.biomass_g_m2[40] / base.summary.peak_biomass_g_m2, 12)
  })

  it('vapour intensity follows (Es + Tr) and is 0..1', () => {
    for (let i = 0; i < n; i++) {
      const v = buildSceneState(base, i).visual.vapourIntensity
      expect(v).toBeGreaterThanOrEqual(0)
      expect(v).toBeLessThanOrEqual(1)
    }
    const r = clone()
    r.daily.water.transpiration_mm.fill(0)
    r.daily.water.soil_evaporation_mm.fill(0)
    expect(buildSceneState(r, 5).visual.vapourIntensity).toBe(0)
  })

  it('drainage flow is zero when runoff is zero and positive only on overtopping days', () => {
    for (let i = 0; i < n; i++) {
      const s = buildSceneState(base, i)
      expect(s.visual.drainageFlow > 0).toBe(s.scientific.runoffMm > 0)
    }
    expect(Array.from({ length: n }, (_, i) => buildSceneState(base, i).visual.drainageFlow).some((v) => v > 0)).toBe(true)
  })
})

describe('growth-stage selection (visual classification)', () => {
  const stages = Array.from({ length: n }, (_, i) => buildSceneState(base, i).visual.stage)

  it('all four stages occur, in order, and never go backwards', () => {
    expect(new Set(stages)).toEqual(new Set(VISUAL_STAGES))
    const order = stages.map((s) => VISUAL_STAGES.indexOf(s))
    for (let i = 1; i < order.length; i++) expect(order[i]).toBeGreaterThanOrEqual(order[i - 1])
    expect(stages[0]).toBe('seedling')
    expect(stages.at(-1)).toBe('ripening')
  })

  it('boundaries come from the result: reproductive starts at harvest-index build, ripening at senescence', () => {
    const b = stageBoundaries(base)
    expect(b.reproductiveFromDap).toBe(base.summary.phenology.harvest_index_build_start_dap)
    expect(b.ripeningFromDap).toBe(base.summary.phenology.senescence_start_dap)
    expect(b.tilleringFromDap).toBeLessThan(b.reproductiveFromDap)
  })

  it('stageForDap switches exactly on the boundary day', () => {
    const b = { tilleringFromDap: 10, reproductiveFromDap: 50, ripeningFromDap: 70 }
    expect([9, 10, 49, 50, 69, 70].map((d) => stageForDap(d, b))).toEqual(['seedling', 'tillering', 'tillering', 'reproductive', 'reproductive', 'ripening'])
  })

  it('missing milestones (null) mean the later stages are never entered; no stage appears from nowhere', () => {
    const r = clone()
    r.summary.phenology.harvest_index_build_start_dap = null
    r.summary.phenology.senescence_start_dap = null
    const out = new Set(Array.from({ length: n }, (_, i) => buildSceneState(r, i).visual.stage))
    expect(out.has('reproductive')).toBe(false)
    expect(out.has('ripening')).toBe(false)
    expect(out.has('tillering')).toBe(true)
  })

  it('only senescence known: tillering until senescence, then ripening', () => {
    const r = clone()
    r.summary.phenology.harvest_index_build_start_dap = null
    const out = new Set(Array.from({ length: n }, (_, i) => buildSceneState(r, i).visual.stage))
    expect(out.has('reproductive')).toBe(false)
    expect(out.has('ripening')).toBe(true)
  })

  it('a flat zero-canopy season never leaves the seedling stage', () => {
    const r = clone()
    r.daily.crop.canopy_cover_fraction.fill(0)
    r.summary.phenology.peak_canopy_cover_fraction = 0
    r.summary.phenology.harvest_index_build_start_dap = null
    r.summary.phenology.senescence_start_dap = null
    expect(new Set(Array.from({ length: n }, (_, i) => buildSceneState(r, i).visual.stage))).toEqual(new Set(['seedling']))
  })
})

describe('indexing, boundaries and missing data', () => {
  it('first and last day are valid', () => {
    expect(buildSceneState(base, 0).scientific.date).toBe(base.daily.dates[0])
    expect(buildSceneState(base, n - 1).scientific.date).toBe(base.daily.dates[n - 1])
  })

  it.each([[-1], [n], [1.5], [Number.NaN]])('rejects day index %s with a typed error', (i) => {
    expect(() => buildSceneState(base, i as number)).toThrow(SceneStateError)
  })

  it('rejects an empty season', () => {
    const r = clone()
    r.daily.dates = []
    expect(() => buildSceneState(r, 0)).toThrow(/no days/)
  })

  it('the adapter does not mutate the immutable result', () => {
    const before = JSON.stringify(base)
    for (let i = 0; i < n; i += 7) buildSceneState(base, i)
    expect(JSON.stringify(base)).toBe(before)
  })

  it('is deterministic: the same day gives the same state', () => {
    expect(buildSceneState(base, 33)).toEqual(buildSceneState(base, 33))
    expect(seasonReference(base)).toBe(seasonReference(base))
  })
})

describe('plots are visualization subdivisions of ONE field-average result', () => {
  it('six plots with unique ids and non-overlapping rectangles', () => {
    expect(PLOT_IDS).toEqual(['P1', 'P2', 'P3', 'P4', 'P5', 'P6'])
    for (const a of PLOT_LAYOUTS)
      for (const b of PLOT_LAYOUTS) {
        if (a.id === b.id) continue
        const overlapX = Math.abs(a.centreX - b.centreX) < (a.widthX + b.widthX) / 2
        const overlapZ = Math.abs(a.centreZ - b.centreZ) < (a.depthZ + b.depthZ) / 2
        expect(overlapX && overlapZ, `${a.id} overlaps ${b.id}`).toBe(false)
      }
  })

  it('every plot view carries the field-average values and says so', () => {
    const s = buildSceneState(base, 60)
    expect(s.plots.length).toBe(6)
    for (const p of s.plots) {
      expect(p.source).toBe('field-average')
      expect(p.pondedWaterMm).toBe(s.scientific.pondedWaterMm)
      expect(p.canopyCoverFraction).toBe(s.scientific.canopyCoverFraction)
      expect(p.biomassGm2).toBe(s.scientific.biomassGm2)
    }
  })
})

describe('display formatting', () => {
  it('formats mm and ISO dates without time-zone drift', () => {
    expect(fmtMm(40)).toBe('40.0 mm')
    expect(fmtDate('2030-06-15')).toBe('15 Jun 2030')
    expect(fmtDate('2030-12-31')).toBe('31 Dec 2030')
  })
})

describe('decorative foreground fringe', () => {
  it('is not one of the simulated plots, and does not overlap any of them', () => {
    expect(PLOT_IDS).not.toContain(FRINGE_LAYOUT.id)
    for (const p of PLOT_LAYOUTS) {
      const overlapX = Math.abs(p.centreX - FRINGE_LAYOUT.centreX) < (p.widthX + FRINGE_LAYOUT.widthX) / 2
      const overlapZ = Math.abs(p.centreZ - FRINGE_LAYOUT.centreZ) < (p.depthZ + FRINGE_LAYOUT.depthZ) / 2
      expect(overlapX && overlapZ, `fringe overlaps ${p.id}`).toBe(false)
    }
  })
})
