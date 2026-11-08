import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { DataTexture, RGBAFormat, UnsignedByteType, type Points, type PointsMaterial } from 'three'
import { hash01 } from '../../viz/hash'
import { FIELD_DEPTH_Z, FIELD_WIDTH_X, PLOT_LAYOUTS } from '../../viz/plots'
import { SOUTH_CANAL_Z } from './IrrigationCanals'

const HAZE_POINTS = 220

/** 16x16 soft round sprite generated in code, so the haze points are discs instead of squares (no image asset). */
function makeDisc(): DataTexture {
  const n = 16
  const d = new Uint8Array(n * n * 4)
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const r = Math.hypot(x - 7.5, y - 7.5) / 8
      const a = Math.max(0, 1 - r * r)
      d.set([255, 255, 255, Math.round(255 * a)], (y * n + x) * 4)
    }
  const t = new DataTexture(d, n, n, RGBAFormat, UnsignedByteType)
  t.needsUpdate = true
  return t
}

/**
 * Evapotranspiration indicator: a faint haze of points above the paddies. Its OPACITY follows (Es + Tr) of the selected day relative to the
 * season's largest value. It is an indicator, not a vapour simulation: the points drift up and recycle on a fixed loop.
 */
export function VapourHaze({ intensity }: { intensity: number }) {
  const ref = useRef<Points>(null)
  const mat = useRef<PointsMaterial>(null)
  const disc = useMemo(makeDisc, [])
  const positions = useMemo(() => {
    const a = new Float32Array(HAZE_POINTS * 3)
    for (let i = 0; i < HAZE_POINTS; i++) {
      a[i * 3] = (hash01(i, 1) - 0.5) * FIELD_WIDTH_X
      a[i * 3 + 1] = 0.5 + hash01(i, 2) * 2.5
      a[i * 3 + 2] = (hash01(i, 3) - 0.5) * FIELD_DEPTH_Z
    }
    return a
  }, [])
  useFrame(({ clock }) => {
    if (ref.current) ref.current.position.y = ((clock.elapsedTime * 0.25) % 1) * 0.6
    if (mat.current) mat.current.opacity = 0.04 + 0.5 * intensity
  })
  return (
    <points ref={ref} name="vapour-haze" raycast={() => null}>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[positions, 3]} />
      </bufferGeometry>
      <pointsMaterial ref={mat} color="#ffffff" map={disc} size={0.2} transparent opacity={0.04} depthWrite={false} sizeAttenuation />
    </points>
  )
}

/**
 * Drainage indicator: spill streams from the south bund of the three southern plots into the drainage canal. Visible ONLY on days when the
 * simulation reports overtopping runoff > 0; their width follows runoff relative to the season's largest daily runoff.
 */
export function DrainageOutlets({ flow }: { flow: number }) {
  const south = PLOT_LAYOUTS.filter((p) => p.row === 1)
  const zStart = FIELD_DEPTH_Z / 2
  const length = SOUTH_CANAL_Z - zStart
  return (
    <group name="drainage-outlets" visible={flow > 0}>
      {south.map((p) => (
        <mesh key={p.id} name={`outlet-${p.id}`} position={[p.centreX, 0.2, zStart + length / 2]} rotation={[-Math.PI / 2, 0, 0]} raycast={() => null}>
          <planeGeometry args={[0.4 + 2.2 * flow, length]} />
          <meshStandardMaterial color="#6fa8bf" transparent opacity={0.85} roughness={0.2} depthWrite={false} />
        </mesh>
      ))}
    </group>
  )
}
