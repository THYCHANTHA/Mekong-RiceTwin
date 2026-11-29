import { describe, expect, it } from 'vitest'
import { PLOT_LAYOUTS } from './plots'
import {
  BEND_RADIANS, CLEAR_X, CLEAR_Z, PALM_COUNT, TREE_COUNT, farmerPlacements, farmerPosition, hutPlacements, palmPlacements, activityFor, poseForActivity, showSheaves, showTractor, HARVEST_WINDOW_DAYS, showSeedlingBundles, treePlacements,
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

  it('the activity of the workers follows the season: transplanting, weeding, inspecting, and harvesting only in the last days', () => {
    const far = HARVEST_WINDOW_DAYS + 30
    expect(VISUAL_STAGES.map((st) => activityFor(st, far))).toEqual(['transplanting', 'weeding', 'inspecting', 'inspecting'])
    expect(activityFor('ripening', HARVEST_WINDOW_DAYS)).toBe('harvesting')
    expect(activityFor('ripening', HARVEST_WINDOW_DAYS + 1)).toBe('inspecting')
    expect(activityFor('ripening', 0)).toBe('harvesting')
    // the harvest window never applies before the crop ripens (a short season must not show harvesting green rice)
    expect(activityFor('reproductive', 0)).toBe('inspecting')
    expect(activityFor('seedling', 0)).toBe('transplanting')
  })

  it('posture follows the activity: bent over for field work, upright for inspecting', () => {
    expect((['transplanting', 'weeding', 'inspecting', 'harvesting'] as const).map(poseForActivity)).toEqual(['bending', 'bending', 'upright', 'bending'])
    expect(BEND_RADIANS.bending).toBeGreaterThan(BEND_RADIANS.upright)
  })

  it('sheaves appear only during the harvest, the tractor only at the seedling stage', () => {
    expect((['transplanting', 'weeding', 'inspecting', 'harvesting'] as const).map(showSheaves)).toEqual([false, false, false, true])
    expect(VISUAL_STAGES.map(showTractor)).toEqual([true, false, false, false])
  })

  it('seedling bundles are shown only at the seedling stage', () => {
    expect(VISUAL_STAGES.map(showSeedlingBundles)).toEqual([true, false, false, false])
  })

  it('farmerPosition rejects an unknown plot', () => {
    expect(() => farmerPosition({ ...farmerPlacements()[0], plotId: 'P99' })).toThrow(/unknown plot/)
  })
})
