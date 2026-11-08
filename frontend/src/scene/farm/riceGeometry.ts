import { BufferGeometry, Color, Float32BufferAttribute } from 'three'
import { hash01 } from '../../viz/hash'
import { VISUAL_STAGES, type VisualStage } from '../../viz/stage'

/**
 * Procedural geometry of ONE rice hill (a cluster of leaf blades and, later, panicles) per visual stage. Built from code - no external
 * model or texture, so there is no third-party asset licence. Unit scale: a hill of "height 1" is about 1 m tall; the instance matrix
 * scales it. These shapes are a drawing convention (see docs/visualization/visualization_mapping.md), NOT calibrated morphology.
 */
interface HillSpec {
  blades: number
  length: number
  lean: number // 0 = upright, 1 = strongly spreading
  droop: number // how much the tip bends over
  width: number
  leaf: string
  panicles: number
  panicleLength: number
  paniclePose: number // 0 = erect, 1 = hanging
  panicle: string
}

export const HILL_SPECS: Record<VisualStage, HillSpec> = {
  seedling: { blades: 5, length: 0.3, lean: 0.55, droop: 0.1, width: 0.02, leaf: '#9bd36b', panicles: 0, panicleLength: 0, paniclePose: 0, panicle: '#000000' },
  tillering: { blades: 9, length: 0.55, lean: 0.6, droop: 0.2, width: 0.032, leaf: '#6fba46', panicles: 0, panicleLength: 0, paniclePose: 0, panicle: '#000000' },
  reproductive: { blades: 11, length: 0.85, lean: 0.42, droop: 0.25, width: 0.034, leaf: '#4f9a35', panicles: 5, panicleLength: 0.18, paniclePose: 0.2, panicle: '#b9c75a' },
  ripening: { blades: 10, length: 0.8, lean: 0.55, droop: 0.5, width: 0.032, leaf: '#c3bf55', panicles: 6, panicleLength: 0.24, paniclePose: 0.85, panicle: '#e0b83c' },
}

const BLADE_RINGS = 3

class Builder {
  pos: number[] = []
  col: number[] = []
  private c = new Color()
  setColor(hex: string) {
    this.c.set(hex)
  }
  tri(a: number[], b: number[], c: number[]) {
    for (const p of [a, b, c]) {
      this.pos.push(p[0], p[1], p[2])
      this.col.push(this.c.r, this.c.g, this.c.b)
    }
  }
}

/** A tapering, curved strip from the hill centre outwards at azimuth `az`. */
function strip(b: Builder, az: number, length: number, lean: number, droop: number, width: number, rings: number, startY: number, widthMid = 1): void {
  const perp = [-Math.sin(az), 0, Math.cos(az)]
  const dir = [Math.cos(az), 0, Math.sin(az)]
  const ringPts: Array<{ c: number[]; w: number }> = []
  for (let i = 0; i < rings; i++) {
    const t = i / rings
    const r = length * lean * t * t
    const y = startY + length * (t - droop * 0.5 * t * t * t)
    const w = width * (1 - t) ** 0.5 * (1 + (widthMid - 1) * Math.sin(Math.PI * t))
    ringPts.push({ c: [dir[0] * r, y, dir[2] * r], w })
  }
  const tipT = 1
  const tip = [dir[0] * length * lean * tipT * tipT, startY + length * (tipT - droop * 0.5 * tipT ** 3), dir[2] * length * lean * tipT * tipT]
  const l = (p: { c: number[]; w: number }, s: number) => [p.c[0] + perp[0] * p.w * s, p.c[1], p.c[2] + perp[2] * p.w * s]
  for (let i = 0; i < rings - 1; i++) {
    const a = ringPts[i]
    const n = ringPts[i + 1]
    b.tri(l(a, -0.5), l(a, 0.5), l(n, 0.5))
    b.tri(l(a, -0.5), l(n, 0.5), l(n, -0.5))
  }
  const last = ringPts[rings - 1]
  b.tri(l(last, -0.5), l(last, 0.5), tip)
}

export function buildHillGeometry(stage: VisualStage): BufferGeometry {
  const s = HILL_SPECS[stage]
  const b = new Builder()
  b.setColor(s.leaf)
  for (let k = 0; k < s.blades; k++) {
    const az = (2 * Math.PI * k) / s.blades + (hash01(k, 11) - 0.5) * 0.5
    const len = s.length * (0.8 + 0.4 * hash01(k, 23))
    strip(b, az, len, s.lean, s.droop, s.width, BLADE_RINGS, 0)
  }
  b.setColor(s.panicle)
  for (let k = 0; k < s.panicles; k++) {
    const az = (2 * Math.PI * k) / Math.max(1, s.panicles) + 0.4
    // The panicle sits on top of an erect culm: it starts at about 75 % of the leaf height.
    const base = s.length * 0.78
    strip(b, az, s.panicleLength, 0.9 * s.paniclePose + 0.1, 1.2 * s.paniclePose, 0.03, BLADE_RINGS, base, 1.8)
  }
  const g = new BufferGeometry()
  g.setAttribute('position', new Float32BufferAttribute(b.pos, 3))
  g.setAttribute('color', new Float32BufferAttribute(b.col, 3))
  g.computeVertexNormals()
  g.computeBoundingBox()
  g.computeBoundingSphere()
  return g
}

export function triangleCount(g: BufferGeometry): number {
  return (g.getAttribute('position').count / 3) | 0
}

let shared: Record<VisualStage, BufferGeometry> | null = null

/** One geometry per stage, built once and shared by all plots (6 plots do not build 24 geometries). Lives as long as the page. */
export function sharedHillGeometries(): Record<VisualStage, BufferGeometry> {
  if (!shared) {
    shared = Object.fromEntries(
      VISUAL_STAGES.map((s) => {
        const g = buildHillGeometry(s)
        g.userData.stage = s
        return [s, g]
      }),
    ) as Record<VisualStage, BufferGeometry>
  }
  return shared
}
