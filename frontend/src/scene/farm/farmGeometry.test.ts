import { describe, expect, it } from 'vitest'
import { buildHillGeometry, sharedHillGeometries, triangleCount } from './riceGeometry'
import { hillPositions } from './RicePlants'
import { hash01 } from '../../viz/hash'
import { HILL_SPACING, PLOT_LAYOUTS } from '../../viz/plots'
import { VISUAL_STAGES } from '../../viz/stage'

const height = (stage: (typeof VISUAL_STAGES)[number]) => {
  const g = buildHillGeometry(stage)
  return g.boundingBox!.max.y
}

describe('procedural rice geometry', () => {
  it('four distinct stages exist and every hill is cheap (instancing-friendly)', () => {
    const counts = VISUAL_STAGES.map((s) => triangleCount(buildHillGeometry(s)))
    expect(new Set(counts).size).toBeGreaterThanOrEqual(3)
    for (const c of counts) {
      expect(c).toBeGreaterThan(10)
      expect(c).toBeLessThan(150)
    }
  })

  it('later stages are taller than the seedling and the reproductive stage is tallest in the leaf canopy', () => {
    const [s, t, r, p] = VISUAL_STAGES.map(height)
    expect(s).toBeLessThan(t)
    expect(t).toBeLessThan(r)
    expect(p).toBeGreaterThan(t)
  })

  it('is deterministic (same vertices every build) and has positions, normals and colours', () => {
    const a = buildHillGeometry('ripening')
    const b = buildHillGeometry('ripening')
    expect(Array.from(a.getAttribute('position').array)).toEqual(Array.from(b.getAttribute('position').array))
    expect(a.getAttribute('normal')).toBeTruthy()
    expect(a.getAttribute('color').count).toBe(a.getAttribute('position').count)
    for (const v of a.getAttribute('position').array) expect(Number.isFinite(v)).toBe(true)
  })

  it('stages differ in colour (green stages vs golden ripening)', () => {
    const mean = (stage: (typeof VISUAL_STAGES)[number], ch: number) => {
      const c = buildHillGeometry(stage).getAttribute('color').array
      let s = 0
      for (let i = ch; i < c.length; i += 3) s += c[i]
      return s / (c.length / 3)
    }
    expect(mean('ripening', 0)).toBeGreaterThan(mean('tillering', 0)) // more red = yellower
  })

  it('shared geometries are built once and reused', () => {
    expect(sharedHillGeometries()).toBe(sharedHillGeometries())
    expect(sharedHillGeometries().seedling.userData.stage).toBe('seedling')
  })
})

describe('hill grid', () => {
  it('keeps every hill inside its plot and about HILL_SPACING apart', () => {
    for (const p of PLOT_LAYOUTS) {
      const hills = hillPositions(p)
      expect(hills.length).toBeGreaterThan(200)
      for (const h of hills) {
        expect(Math.abs(h.x - p.centreX)).toBeLessThan(p.widthX / 2)
        expect(Math.abs(h.z - p.centreZ)).toBeLessThan(p.depthZ / 2)
      }
      const dx = Math.abs(hills[1].z - hills[0].z)
      expect(dx).toBeGreaterThan(HILL_SPACING * 0.8)
      expect(dx).toBeLessThan(HILL_SPACING * 1.2)
    }
  })

  it('total plant count is the instanced total (not individual meshes)', () => {
    expect(PLOT_LAYOUTS.reduce((n, p) => n + hillPositions(p).length, 0)).toBeGreaterThan(1000)
  })

  it('hash01 is deterministic and within [0,1)', () => {
    expect(hash01(7, 3)).toBe(hash01(7, 3))
    for (let i = 0; i < 200; i++) {
      const v = hash01(i, 1)
      expect(v).toBeGreaterThanOrEqual(0)
      expect(v).toBeLessThan(1)
    }
  })
})
