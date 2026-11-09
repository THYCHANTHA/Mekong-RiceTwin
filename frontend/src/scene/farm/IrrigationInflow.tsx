import { useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import type { Mesh } from 'three'
import { farmState } from './farmTestHook'
import { BUND_WIDTH, CANAL_WIDTH, FIELD_DEPTH_Z } from '../../viz/plots'

const BANK_W = 0.5
/** Where the supply canal (north edge) meets the field: the inflow marker sits on the bund between them. */
const INLET_Z = -FIELD_DEPTH_Z / 2 - BUND_WIDTH / 2 - CANAL_WIDTH / 2 - BANK_W / 2

/**
 * Day 9: a marker that a field-average irrigation EVENT happened on the selected day (the engine applied `mm` of gross irrigation). It is a
 * symbolic gate opening + water chute at the supply canal, shown only on irrigation days. It does NOT model flow, hydraulics or where the water
 * goes inside the field: the simulated result is one field-average depth, so the plots' water level (ponding) is the only quantitative water in the scene.
 */
export function IrrigationInflow({ active, mm }: { active: boolean; mm: number }) {
  const chute = useRef<Mesh>(null)
  useFrame(() => {
    const s = farmState()
    s.irrigationInflowVisible = chute.current?.visible ?? false
    s.irrigationMm = mm
  })
  return (
    <group name="irrigation-inflow" position={[0, 0, INLET_Z]}>
      <mesh ref={chute} visible={active} position={[0, 0.22, 0]} raycast={() => null}>
        <boxGeometry args={[1.6, 0.06, CANAL_WIDTH + BANK_W]} />
        <meshStandardMaterial color="#3f9bd1" emissive="#1d5f8c" emissiveIntensity={0.6} transparent opacity={0.85} depthWrite={false} />
      </mesh>
      <mesh visible={active} position={[0, 0.9, 0]} raycast={() => null}>
        <cylinderGeometry args={[0.06, 0.06, 1.4, 8]} />
        <meshStandardMaterial color="#2a78d6" />
      </mesh>
    </group>
  )
}
