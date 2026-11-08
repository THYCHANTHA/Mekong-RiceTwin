import { useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import type { Mesh, MeshStandardMaterial } from 'three'
import { plotProbe } from './farmTestHook'
import type { PlotLayout } from '../../viz/plots'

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
export function WaterSurface({ layout, height, visible, depthMm }: Props) {
  const mesh = useRef<Mesh>(null)
  const mat = useRef<MeshStandardMaterial>(null)
  useFrame(() => {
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
      />
    </mesh>
  )
}
