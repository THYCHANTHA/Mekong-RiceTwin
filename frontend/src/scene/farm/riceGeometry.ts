import { BufferGeometry, Color, Float32BufferAttribute } from 'three'
import { hash01 } from '../../viz/hash'
import { VISUAL_STAGES, type VisualStage } from '../../viz/stage'

/**
 * Procedural geometry of ONE rice hill (a clump of tillers: leaf blades, and from heading on, culms and panicles with grain clusters) per visual stage.
 * Built from code - no external model or texture, so there is no third-party asset licence. Unit scale: a hill of "height 1" is about 1 m tall; the
 * instance matrix scales it. These shapes are a drawing convention (docs/visualization/visualization_mapping.md), NOT calibrated morphology.
 *
 * Day 14 realism pass: colour gradients from the leaf base to the tip (vertex colours), more and curved blades with a slight twist, visible culms under
 * the panicles, and panicles carrying grain clusters. Every hill stays under 150 triangles (instancing budget of the Day 6 tests).
 */
interface HillSpec {
  blades: number
  length: number
  lean: number // 0 = upright, 1 = strongly spreading
  droop: number // how much the tip bends over
  width: number
  leafBase: string
  leafTip: string
  culms: number
  panicles: number
  panicleLength: number
  paniclePose: number // 0 = erect, 1 = hanging
  panicleBase: string
  panicleTip: string
  grainsPerPanicle: number
  grain: string
}

export const HILL_SPECS: Record<VisualStage, HillSpec> = {
  // Day 20: colours retuned for the midday light of the reference photos (fresh yellow-green seedlings, deep green tillers, golden ripe crop).
  seedling: { blades: 8, length: 0.3, lean: 0.5, droop: 0.12, width: 0.02, leafBase: '#5f9a3a', leafTip: '#b9e27a', culms: 0, panicles: 0, panicleLength: 0, paniclePose: 0, panicleBase: '#000000', panicleTip: '#000000', grainsPerPanicle: 0, grain: '#000000' },
  tillering: { blades: 16, length: 0.56, lean: 0.58, droop: 0.22, width: 0.03, leafBase: '#2f7a22', leafTip: '#8ccf4e', culms: 0, panicles: 0, panicleLength: 0, paniclePose: 0, panicleBase: '#000000', panicleTip: '#000000', grainsPerPanicle: 0, grain: '#000000' },
  reproductive: { blades: 16, length: 0.86, lean: 0.42, droop: 0.28, width: 0.032, leafBase: '#2a6c20', leafTip: '#7dbd45', culms: 5, panicles: 5, panicleLength: 0.2, paniclePose: 0.25, panicleBase: '#94b043', panicleTip: '#d3da76', grainsPerPanicle: 3, grain: '#dde28e' },
  ripening: { blades: 14, length: 0.8, lean: 0.55, droop: 0.5, width: 0.03, leafBase: '#8c8a36', leafTip: '#e0c55a', culms: 6, panicles: 6, panicleLength: 0.26, paniclePose: 0.85, panicleBase: '#c49a2c', panicleTip: '#f0cd52', grainsPerPanicle: 3, grain: '#f6d867' },
}

const BLADE_RINGS = 3

class Builder {
  pos: number[] = []
  col: number[] = []
  /** One triangle with a colour per vertex. */
  tri(a: number[], b: number[], c: number[], ca: Color, cb: Color, cc: Color) {
    for (const [p, col] of [[a, ca], [b, cb], [c, cc]] as Array<[number[], Color]>) {
      this.pos.push(p[0], p[1], p[2])
      this.col.push(col.r, col.g, col.b)
    }
  }
}

const mix = (a: string, b: string, t: number) => new Color(a).lerp(new Color(b), Math.min(1, Math.max(0, t)))

/**
 * A tapering, curved strip from the hill centre outwards at azimuth `az`, coloured from `base` to `tip`. `twist` turns the blade's face slightly along its
 * length so neighbouring blades catch the light differently. Returns the curve points (for grains placed along panicles).
 */
function strip(b: Builder, az: number, length: number, lean: number, droop: number, width: number, rings: number, startY: number, base: string, tip: string, widthMid = 1, twist = 0): number[][] {
  const dir = [Math.cos(az), 0, Math.sin(az)]
  const pts: Array<{ c: number[]; w: number; perp: number[]; col: Color }> = []
  for (let i = 0; i <= rings; i++) {
    const t = i / rings
    const r = length * lean * t * t
    const y = startY + length * (t - droop * 0.5 * t * t * t)
    const w = i === rings ? 0 : width * (1 - t) ** 0.5 * (1 + (widthMid - 1) * Math.sin(Math.PI * t))
    const a = az + twist * t
    pts.push({ c: [dir[0] * r, y, dir[2] * r], w, perp: [-Math.sin(a), 0, Math.cos(a)], col: mix(base, tip, t) })
  }
  const side = (p: (typeof pts)[number], s: number) => [p.c[0] + p.perp[0] * p.w * s, p.c[1], p.c[2] + p.perp[2] * p.w * s]
  for (let i = 0; i < rings - 1; i++) {
    const a = pts[i]
    const n = pts[i + 1]
    b.tri(side(a, -0.5), side(a, 0.5), side(n, 0.5), a.col, a.col, n.col)
    b.tri(side(a, -0.5), side(n, 0.5), side(n, -0.5), a.col, n.col, n.col)
  }
  const last = pts[rings - 1]
  const end = pts[rings]
  b.tri(side(last, -0.5), side(last, 0.5), end.c, last.col, last.col, end.col)
  return pts.map((p) => p.c)
}

/** A thin upright culm (stem) from the soil to `height`: one quad. */
function culm(b: Builder, az: number, offset: number, height: number, width: number, base: string, top: string) {
  const x = Math.cos(az) * offset
  const z = Math.sin(az) * offset
  const px = -Math.sin(az) * width
  const pz = Math.cos(az) * width
  const cb = new Color(base)
  const ct = new Color(top)
  b.tri([x - px, 0, z - pz], [x + px, 0, z + pz], [x + px * 0.6, height, z + pz * 0.6], cb, cb, ct)
  b.tri([x - px, 0, z - pz], [x + px * 0.6, height, z + pz * 0.6], [x - px * 0.6, height, z - pz * 0.6], cb, ct, ct)
}

/** A grain cluster: a small diamond (two triangles) centred on `p`, facing azimuth `az`. */
function grain(b: Builder, p: number[], az: number, size: number, color: string) {
  const c = new Color(color)
  const px = -Math.sin(az) * size
  const pz = Math.cos(az) * size
  const top = [p[0], p[1] + size * 1.4, p[2]]
  const bot = [p[0], p[1] - size * 1.4, p[2]]
  b.tri([p[0] - px, p[1], p[2] - pz], [p[0] + px, p[1], p[2] + pz], top, c, c, c)
  b.tri([p[0] + px, p[1], p[2] + pz], [p[0] - px, p[1], p[2] - pz], bot, c, c, c)
}

export function buildHillGeometry(stage: VisualStage): BufferGeometry {
  const s = HILL_SPECS[stage]
  const b = new Builder()
  for (let k = 0; k < s.blades; k++) {
    const az = (2 * Math.PI * k) / s.blades + (hash01(k, 11) - 0.5) * 0.5
    const len = s.length * (0.75 + 0.45 * hash01(k, 23))
    const lean = s.lean * (0.75 + 0.5 * hash01(k, 29))
    strip(b, az, len, lean, s.droop, s.width, BLADE_RINGS, 0, s.leafBase, s.leafTip, 1, (hash01(k, 43) - 0.5) * 0.9)
  }
  const panicleBaseY = s.length * 0.78 // panicles sit on top of erect culms at about 75 % of the leaf height
  for (let k = 0; k < s.culms; k++) {
    const az = (2 * Math.PI * k) / Math.max(1, s.culms) + 0.4
    culm(b, az, 0.012, panicleBaseY, 0.006, s.leafBase, s.panicleBase)
  }
  for (let k = 0; k < s.panicles; k++) {
    const az = (2 * Math.PI * k) / Math.max(1, s.panicles) + 0.4
    const curve = strip(b, az, s.panicleLength, 0.9 * s.paniclePose + 0.1, 1.2 * s.paniclePose, 0.022, BLADE_RINGS, panicleBaseY, s.panicleBase, s.panicleTip, 1.6)
    for (let g = 0; g < s.grainsPerPanicle; g++) {
      const p = curve[Math.min(curve.length - 1, 1 + g)]
      grain(b, p, az + Math.PI / 2, 0.012, s.grain)
    }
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
