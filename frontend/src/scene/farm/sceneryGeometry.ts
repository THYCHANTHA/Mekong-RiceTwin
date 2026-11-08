import { BufferGeometry, Color, Float32BufferAttribute } from 'three'
import { hash01 } from '../../viz/hash'

/** Unit sugar-palm crown: a ball of drooping fronds around the origin (the instance matrix puts it on top of a trunk). Procedural, no asset. */
export function buildPalmCrown(): BufferGeometry {
  const pos: number[] = []
  const col: number[] = []
  const dark = new Color('#3f5a2a')
  const light = new Color('#5f8a3a')
  const FRONDS = 13
  const RINGS = 4
  const L = 2.6
  for (let k = 0; k < FRONDS; k++) {
    const az = (2 * Math.PI * k) / FRONDS + (hash01(k, 401) - 0.5) * 0.4
    const len = L * (0.8 + 0.4 * hash01(k, 402))
    const dx = Math.cos(az)
    const dz = Math.sin(az)
    const px = -dz
    const pz = dx
    const ring = (t: number) => {
      const r = len * t
      const y = len * (0.55 * t - 0.95 * t * t) // rises, then droops
      const w = 0.42 * Math.sin(Math.PI * Math.min(0.999, t * 0.92 + 0.04)) ** 0.7
      return { c: [dx * r, y, dz * r], w }
    }
    const pts = Array.from({ length: RINGS + 1 }, (_, i) => ring(i / RINGS))
    const push = (a: number[], b: number[], c: number[], shade: Color) => {
      for (const p of [a, b, c]) {
        pos.push(p[0], p[1], p[2])
        col.push(shade.r, shade.g, shade.b)
      }
    }
    for (let i = 0; i < RINGS; i++) {
      const a = pts[i]
      const b = pts[i + 1]
      const sh = i < 2 ? dark : light
      const l = (p: typeof a, s: number) => [p.c[0] + px * p.w * s, p.c[1], p.c[2] + pz * p.w * s]
      push(l(a, -1), l(a, 1), l(b, 1), sh)
      push(l(a, -1), l(b, 1), l(b, -1), sh)
    }
  }
  const g = new BufferGeometry()
  g.setAttribute('position', new Float32BufferAttribute(pos, 3))
  g.setAttribute('color', new Float32BufferAttribute(col, 3))
  g.computeVertexNormals()
  g.computeBoundingSphere()
  return g
}
