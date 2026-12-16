import { useState } from 'react'
import { Html } from '@react-three/drei'
import { PLOT_LAYOUTS } from '../../viz/plots'

interface Props {
  selected: string | null
  onSelect: (id: string | null) => void
  /** Height (scene metres) at which the outline and label float; just above the bunds. */
  lift: number
}

/**
 * Invisible click targets (one flat plane per plot) + a visible outline for the selected plot + a small id label.
 * Selection changes only which plot the inspector shows; it never changes any simulated value.
 */
export function PlotSelector({ selected, onSelect, lift }: Props) {
  const [hover, setHover] = useState<string | null>(null)
  const y = lift + 0.03
  return (
    <group name="plot-selector">
      {PLOT_LAYOUTS.map((p) => {
        const hw = p.widthX / 2
        const hd = p.depthZ / 2
        const isSel = selected === p.id
        const active = isSel || hover === p.id
        return (
          <group key={p.id} position={[p.centreX, 0, p.centreZ]}>
            <mesh
              name={`pick-${p.id}`}
              position={[0, y - 0.01, 0]}
              rotation={[-Math.PI / 2, 0, 0]}
              onClick={(e) => {
                e.stopPropagation()
                onSelect(isSel ? null : p.id)
              }}
              onPointerOver={(e) => {
                e.stopPropagation()
                setHover(p.id)
                document.body.style.cursor = 'pointer'
              }}
              onPointerOut={() => {
                setHover((h) => (h === p.id ? null : h))
                document.body.style.cursor = ''
              }}
            >
              <planeGeometry args={[p.widthX, p.depthZ]} />
              <meshBasicMaterial transparent opacity={isSel ? 0.12 : hover === p.id ? 0.07 : 0} color="#ffe27a" depthWrite={false} />
            </mesh>
            {active && (
              <lineLoop position={[0, y, 0]} rotation={[0, 0, 0]} raycast={() => null}>
                <bufferGeometry>
                  <bufferAttribute attach="attributes-position" args={[new Float32Array([-hw, 0, -hd, hw, 0, -hd, hw, 0, hd, -hw, 0, hd]), 3]} />
                </bufferGeometry>
                <lineBasicMaterial color={isSel ? '#ffd23a' : '#ffffff'} />
              </lineLoop>
            )}
            {active && (
              <Html position={[-hw + 0.9, y + 0.4, -hd + 0.7]} center zIndexRange={[5, 0]} style={{ pointerEvents: 'none' }}>
                <span className={`plot-label${isSel ? ' plot-label-selected' : ''}`} data-testid={`plot-label-${p.id}`}>
                  {p.id}
                </span>
              </Html>
            )}
          </group>
        )
      })}
    </group>
  )
}
