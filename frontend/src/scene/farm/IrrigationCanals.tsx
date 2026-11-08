import { BUND_WIDTH, CANAL_WIDTH, FIELD_DEPTH_Z, FIELD_WIDTH_X } from '../../viz/plots'

const BANK_H = 0.3
const BANK_W = 0.5
const CANAL_WATER_Y = 0.12 // fixed, decorative

interface CanalProps {
  centre: [number, number]
  length: number
  alongX: boolean
}

function Canal({ centre, length, alongX }: CanalProps) {
  const [cx, cz] = centre
  const sx = alongX ? length : CANAL_WIDTH
  const sz = alongX ? CANAL_WIDTH : length
  const off = (CANAL_WIDTH + BANK_W) / 2
  return (
    <group>
      <mesh position={[cx, 0.02, cz]}>
        <boxGeometry args={[sx, 0.04, sz]} />
        <meshStandardMaterial color="#4a3b28" roughness={1} />
      </mesh>
      {/* Decorative canal water: its level is a fixed drawing choice, NOT a simulated quantity (only plot ponding is simulated). */}
      <mesh position={[cx, CANAL_WATER_Y, cz]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[sx, sz]} />
        <meshStandardMaterial color="#3f7f9a" transparent opacity={0.8} roughness={0.2} depthWrite={false} />
      </mesh>
      {[-1, 1].map((side) => (
        <mesh key={side} position={[cx + (alongX ? 0 : side * off), BANK_H / 2, cz + (alongX ? side * off : 0)]}>
          <boxGeometry args={[alongX ? length : BANK_W, BANK_H, alongX ? BANK_W : length]} />
          <meshStandardMaterial color="#7a6540" roughness={1} />
        </mesh>
      ))}
    </group>
  )
}

/** Perimeter irrigation canals: a supply canal along the north edge, a drainage canal along the south edge and a west feeder. */
export function IrrigationCanals() {
  const zN = -FIELD_DEPTH_Z / 2 - BUND_WIDTH / 2 - CANAL_WIDTH / 2 - BANK_W
  const zS = FIELD_DEPTH_Z / 2 + BUND_WIDTH / 2 + CANAL_WIDTH / 2 + BANK_W
  const xW = -FIELD_WIDTH_X / 2 - BUND_WIDTH / 2 - CANAL_WIDTH / 2 - BANK_W
  const length = FIELD_WIDTH_X + 12
  return (
    <group name="irrigation-canals">
      <Canal centre={[0, zN]} length={length} alongX />
      <Canal centre={[0, zS]} length={length} alongX />
      <Canal centre={[xW, 0]} length={zS - zN} alongX={false} />
    </group>
  )
}

export const SOUTH_CANAL_Z = FIELD_DEPTH_Z / 2 + BUND_WIDTH / 2 + CANAL_WIDTH / 2 + BANK_W
