import { describe, expect, it } from 'vitest'
import { PLOT_LAYOUTS } from './plots'
import {
  BEND_RADIANS, CLEAR_X, CLEAR_Z, PALM_COUNT, TREE_COUNT, farmerPlacements, farmerPosition, hutPlacements, palmPlacements, poseForStage, showSeedlingBundles, treePlacements,
} from './scenery'
import { VISUAL_STAGES } from './stage'

const outsideClear = (p: { x: number; z: number }) => Math.abs(p.x) >= CLEAR_X || Math.abs(p.z) >= CLEAR_Z

describe('decorative scenery placement (not data)', () => {
  it('is deterministic', () => {
    expect(palmPlacements()).toEqual(palmPlacements())
    expect(treePlacements()).toEqual(treePlacements())
    expect(farmerPlacements()).toEqual(farmerPlacements())
  })

  it('has the intended counts', () => {
    expect(palmPlacements().length).toBe(PALM_COUNT)
    expect(treePlacements().length).toBe(TREE_COUNT)
    expect(hutPlacements().length).toBe(3)
    expect(farmerPlacements().length).toBe(4)
  })

  it('palms and houses never stand on the field or the canals', () => {
    for (const p of palmPlacements()) expect(outsideClear(p), `palm at ${p.x},${p.z}`).toBe(true)
    for (const h of hutPlacements()) expect(outsideClear(h), `hut at ${h.x},${h.z}`).toBe(true)
  })

  it('palms have plausible heights and tree-line trees are far away', () => {
    for (const p of palmPlacements()) {
      expect(p.height).toBeGreaterThanOrEqual(11)
      expect(p.height).toBeLessThanOrEqual(18)
    }
    for (const t of treePlacements()) expect(Math.hypot(t.x / 1.35, t.z)).toBeGreaterThanOrEqual(104)
  })

  it('every farmer stands inside the interior of a real plot', () => {
    for (const f of farmerPlacements()) {
      const plot = PLOT_LAYOUTS.find((p) => p.id === f.plotId)!
      expect(plot).toBeTruthy()
      const pos = farmerPosition(f)
      expect(Math.abs(pos.x - plot.centreX)).toBeLessThan(plot.widthX / 2 - 1)
      expect(Math.abs(pos.z - plot.centreZ)).toBeLessThan(plot.depthZ / 2 - 1)
    }
    expect(new Set(farmerPlacements().map((f) => f.id)).size).toBe(4)
  })

  it('farmer pose depends only on the visual stage: bending while young, upright later', () => {
    expect(VISUAL_STAGES.map(poseForStage)).toEqual(['bending', 'bending', 'upright', 'upright'])
    expect(BEND_RADIANS.bending).toBeGreaterThan(BEND_RADIANS.upright)
  })

  it('seedling bundles are shown only at the seedling stage', () => {
    expect(VISUAL_STAGES.map(showSeedlingBundles)).toEqual([true, false, false, false])
  })

  it('farmerPosition rejects an unknown plot', () => {
    expect(() => farmerPosition({ ...farmerPlacements()[0], plotId: 'P99' })).toThrow(/unknown plot/)
  })
})
