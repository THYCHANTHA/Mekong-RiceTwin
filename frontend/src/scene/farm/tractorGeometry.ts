import { BoxGeometry, Color, CylinderGeometry, Float32BufferAttribute, type BufferGeometry } from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

/**
 * Day 20: a two-wheel walking tractor ("hand tractor") of the kind in the owner's reference photo and video, puddling a flooded field. Code-drawn (no
 * asset), one merged geometry with vertex colours (one draw call). Local frame: drives towards +x, axle at x = 0, handles towards -x. Metres.
 */
function part(g: BufferGeometry, colour: string): BufferGeometry {
  const ng = g.index ? g.toNonIndexed() : g
  const c = new Color(colour)
  const n = ng.getAttribute('position').count
  const col = new Float32Array(n * 3)
  for (let i = 0; i < n; i++) col.set([c.r, c.g, c.b], i * 3)
  ng.setAttribute('color', new Float32BufferAttribute(col, 3))
  ng.deleteAttribute('uv')
  if (ng !== g) g.dispose()
  return ng
}

const ORANGE = '#c8471f'
const DARK = '#2b2b2e'
const STEEL = '#7d8084'
const CREAM = '#d8d2c2'

export function buildTractorGeometry(): BufferGeometry {
  const parts: BufferGeometry[] = []
  // engine block and hood (orange), radiator (cream), fuel tank
  parts.push(part(new BoxGeometry(0.62, 0.36, 0.42).translate(0.42, 0.78, 0), ORANGE))
  parts.push(part(new BoxGeometry(0.1, 0.3, 0.38).translate(0.76, 0.76, 0), CREAM))
  parts.push(part(new CylinderGeometry(0.11, 0.11, 0.34, 10).rotateX(Math.PI / 2).translate(0.32, 1.02, 0), ORANGE))
  // gearbox and frame down to the axle
  parts.push(part(new BoxGeometry(0.34, 0.5, 0.26).translate(0.05, 0.5, 0), DARK))
  // axle and two iron paddy wheels with lugs
  parts.push(part(new CylinderGeometry(0.035, 0.035, 0.86, 8).rotateX(Math.PI / 2).translate(0, 0.38, 0), STEEL))
  for (const zs of [-1, 1]) {
    parts.push(part(new CylinderGeometry(0.38, 0.38, 0.1, 18).rotateX(Math.PI / 2).translate(0, 0.38, zs * 0.4), DARK))
    for (let k = 0; k < 10; k++) {
      const a = (k / 10) * Math.PI * 2
      parts.push(part(new BoxGeometry(0.06, 0.06, 0.16).translate(Math.cos(a) * 0.41, 0.38 + Math.sin(a) * 0.41, zs * 0.4), STEEL))
    }
  }
  // two long handles rising backwards
  for (const zs of [-1, 1]) {
    const h = new CylinderGeometry(0.022, 0.022, 1.75, 6).rotateZ(Math.PI / 2 - 0.28).translate(-0.85, 0.92, zs * 0.27)
    parts.push(part(h, STEEL))
    parts.push(part(new CylinderGeometry(0.03, 0.03, 0.14, 6).rotateX(Math.PI / 2).translate(-1.68, 1.16, zs * 0.31), DARK))
  }
  // puddler / harrow frame dragging behind the wheels
  parts.push(part(new BoxGeometry(0.08, 0.08, 0.9).translate(-0.55, 0.12, 0), STEEL))
  parts.push(part(new BoxGeometry(0.5, 0.05, 0.05).translate(-0.3, 0.2, 0), STEEL))
  const g = mergeGeometries(parts)
  parts.forEach((p) => p.dispose())
  if (!g) throw new Error('tractor geometry could not be merged')
  g.computeVertexNormals()
  g.computeBoundingSphere()
  return g
}

/** Where the operator walks, holding the handle grips, in the tractor's frame. */
export const OPERATOR_OFFSET_X = -1.95
