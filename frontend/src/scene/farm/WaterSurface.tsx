import { useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { DataTexture, LinearMipmapLinearFilter, RepeatWrapping, RGBAFormat, UnsignedByteType, Vector2, type Mesh, type MeshStandardMaterial } from 'three'
import { plotProbe } from './farmTestHook'
import type { PlotLayout } from '../../viz/plots'
import { prefersReducedMotion } from '../../a11y/motion'

interface Props {
  layout: PlotLayout
  /** Scene metres above the soil surface (already includes the documented vertical exaggeration). */
  height: number
  visible: boolean
  /** Simulated depth in mm; used only to darken the colour a little with depth. */
  depthMm: number
}

/**
 * The ponded-water plane of one plot. It is exactly as wide as the plot interior (so it respects the bunds) and sits at the height the
 * adapter computed from `ponded_water_mm`. Zero ponding hides it. There is no wave simulation or fluid dynamics: the surface is flat.
 */
let ripple: DataTexture | null = null

/**
 * Day 14: a tileable ripple normal map (sum of a few sine waves, finite-difference normals), generated in code and shared by every water plane. Drifting it
 * slowly makes the paddy surface shimmer. DECORATIVE: there is no wave simulation; the plane's height is still the simulated ponding.
 */
function rippleNormals(): DataTexture {
  if (ripple) return ripple
  const n = 128
  const waves: Array<[number, number, number, number]> = [[3, 1, 0.0, 1], [-2, 4, 1.3, 0.7], [5, -3, 2.1, 0.45], [1, 7, 0.4, 0.3]]
  const h = (x: number, y: number) => waves.reduce((sum, [kx, ky, ph, a]) => sum + a * Math.sin((2 * Math.PI * (kx * x + ky * y)) / n + ph), 0)
  const d = new Uint8Array(n * n * 4)
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const dx = (h(x + 1, y) - h(x - 1, y)) * 0.5
      const dy = (h(x, y + 1) - h(x, y - 1)) * 0.5
      const nx = -dx * 0.6
      const ny = -dy * 0.6
      const len = Math.sqrt(nx * nx + ny * ny + 1)
      const i = (y * n + x) * 4
      d[i] = Math.round(((nx / len) * 0.5 + 0.5) * 255)
      d[i + 1] = Math.round(((ny / len) * 0.5 + 0.5) * 255)
      d[i + 2] = Math.round(((1 / len) * 0.5 + 0.5) * 255)
      d[i + 3] = 255
    }
  ripple = new DataTexture(d, n, n, RGBAFormat, UnsignedByteType)
  ripple.wrapS = ripple.wrapT = RepeatWrapping
  ripple.repeat.set(4, 4)
  ripple.generateMipmaps = true
  ripple.minFilter = LinearMipmapLinearFilter
  ripple.needsUpdate = true
  return ripple
}
const RIPPLE_SCALE = new Vector2(0.35, 0.35)

export function WaterSurface({ layout, height, visible, depthMm }: Props) {
  const mesh = useRef<Mesh>(null)
  const mat = useRef<MeshStandardMaterial>(null)
  useFrame(({ clock }) => {
    if (ripple && !prefersReducedMotion()) ripple.offset.set(clock.elapsedTime * 0.012, clock.elapsedTime * 0.008)
    const m = mesh.current
    if (m) {
      const p = plotProbe(layout.id)
      p.waterVisible = m.visible
      p.waterY = m.position.y
    }
  })
  const shade = Math.min(1, depthMm / 150)
  return (
    <mesh
      ref={mesh}
      name={`water-${layout.id}`}
      visible={visible}
      position={[layout.centreX, height, layout.centreZ]}
      rotation={[-Math.PI / 2, 0, 0]}
      raycast={() => null}
      receiveShadow
    >
      <planeGeometry args={[layout.widthX - 0.02, layout.depthZ - 0.02]} />
      <meshStandardMaterial
        ref={mat}
        color={`rgb(${Math.round(92 - 40 * shade)}, ${Math.round(150 - 50 * shade)}, ${Math.round(175 - 40 * shade)})`}
        transparent
        opacity={0.55}
        roughness={0.04}
        metalness={0.15}
        envMapIntensity={1.4}
        depthWrite={false}
        normalMap={rippleNormals()}
        normalScale={RIPPLE_SCALE}
      />
    </mesh>
  )
}
