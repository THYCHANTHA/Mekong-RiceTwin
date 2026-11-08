import { useMemo } from 'react'
import { BUND_WIDTH, FRINGE_LAYOUT, FIELD_DEPTH_Z, FIELD_WIDTH_X, PLOT_COLUMNS, PLOT_DEPTH_Z, PLOT_LAYOUTS, PLOT_ROWS, PLOT_WIDTH_X } from '../../viz/plots'
import type { SceneState } from '../../viz/sceneState'
import { RicePlants } from './RicePlants'
import { hiddenParts } from '../../viz/profileFlags'
import { WaterSurface } from './WaterSurface'

/** The bund lattice around and between the plots. Height = simulated bund height with the same exaggeration as the water. */
function Bunds({ height }: { height: number }) {
  const h = Math.max(height, 0.02)
  const xs = Array.from({ length: PLOT_COLUMNS + 1 }, (_, i) => -FIELD_WIDTH_X / 2 + BUND_WIDTH / 2 + i * (PLOT_WIDTH_X + BUND_WIDTH))
  const zs = Array.from({ length: PLOT_ROWS + 1 }, (_, i) => -FIELD_DEPTH_Z / 2 + BUND_WIDTH / 2 + i * (PLOT_DEPTH_Z + BUND_WIDTH))
  return (
    <group name="bunds">
      {zs.map((z, i) => (
        <mesh key={`bz${i}`} position={[0, h / 2, z]}>
          <boxGeometry args={[FIELD_WIDTH_X, h, BUND_WIDTH]} />
          <meshStandardMaterial color="#8a7447" roughness={1} />
        </mesh>
      ))}
      {xs.map((x, i) => (
        <mesh key={`bx${i}`} position={[x, h / 2, 0]}>
          <boxGeometry args={[BUND_WIDTH, h, FIELD_DEPTH_Z]} />
          <meshStandardMaterial color="#8a7447" roughness={1} />
        </mesh>
      ))}
    </group>
  )
}

interface Props {
  state: SceneState
}

/** Soil beds, bunds, water and plants of all six plots. Every plot receives the SAME selected-day state (one simulated field-average result). */
export function RicePlots({ state }: Props) {
  const v = state.visual
  const beds = useMemo(() => PLOT_LAYOUTS, [])
  return (
    <group name="rice-plots">
      {beds.map((p) => (
        <group key={p.id} name={`plot-${p.id}`}>
          <mesh position={[p.centreX, -0.05, p.centreZ]}>
            <boxGeometry args={[p.widthX, 0.1, p.depthZ]} />
            <meshStandardMaterial color="#5b4630" roughness={1} />
          </mesh>
          <RicePlants layout={p} stage={v.stage} plantScale={v.plantScale} biomassFraction={v.biomassFraction} />
          <WaterSurface layout={p} height={v.waterHeight} visible={v.waterVisible} depthMm={state.scientific.pondedWaterMm} />
        </group>
      ))}
      <Bunds height={v.bundHeight} />
      <group name="foreground-fringe" visible={!hiddenParts().has('fringe')}>
        {/* DECORATIVE: the same crop, stage and water depth as the plots, planted along the south bank. Not selectable, not a model plot. */}
        <mesh position={[FRINGE_LAYOUT.centreX, -0.05, FRINGE_LAYOUT.centreZ]} raycast={() => null}>
          <boxGeometry args={[FRINGE_LAYOUT.widthX, 0.1, FRINGE_LAYOUT.depthZ]} />
          <meshStandardMaterial color="#5b4630" roughness={1} />
        </mesh>
        {[-1, 1].map((side) => (
          <mesh key={side} position={[FRINGE_LAYOUT.centreX, Math.max(v.bundHeight, 0.02) / 2, FRINGE_LAYOUT.centreZ + (side * (FRINGE_LAYOUT.depthZ + BUND_WIDTH)) / 2]} raycast={() => null}>
            <boxGeometry args={[FRINGE_LAYOUT.widthX + BUND_WIDTH * 2, Math.max(v.bundHeight, 0.02), BUND_WIDTH]} />
            <meshStandardMaterial color="#8a7447" roughness={1} />
          </mesh>
        ))}
        <RicePlants layout={FRINGE_LAYOUT} stage={v.stage} plantScale={v.plantScale} biomassFraction={v.biomassFraction} />
        <WaterSurface layout={FRINGE_LAYOUT} height={v.waterHeight} visible={v.waterVisible} depthMm={state.scientific.pondedWaterMm} />
      </group>
    </group>
  )
}
