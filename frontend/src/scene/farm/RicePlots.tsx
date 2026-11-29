import { useEffect, useMemo } from 'react'
import { useLoader } from '@react-three/fiber'
import { BoxGeometry, MeshStandardMaterial, RepeatWrapping, SRGBColorSpace, TextureLoader, type BufferGeometry, type Texture } from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { BUND_WIDTH, FRINGE_LAYOUT, FIELD_DEPTH_Z, FIELD_WIDTH_X, PLOT_COLUMNS, PLOT_DEPTH_Z, PLOT_LAYOUTS, PLOT_ROWS, PLOT_WIDTH_X } from '../../viz/plots'
import type { SceneState } from '../../viz/sceneState'
import { RicePlants } from './RicePlants'
import { hiddenParts } from '../../viz/profileFlags'
import { WaterSurface } from './WaterSurface'
import { SoilBeds } from './SoilBeds'
import { AssetBoundary, CC0 } from './cc0Assets'
import { CanopyFill } from './CanopyFill'

type Box = { x: number; z: number; w: number; d: number }

/** Day 20: all bunds of a group as ONE merged mesh (was one mesh per bund: 13 draw calls, 26 with shadows). Box UVs are scaled to metres for the grass. */
function mergedBunds(boxes: Box[], h: number): BufferGeometry {
  const parts = boxes.map((b) => {
    const g = new BoxGeometry(b.w, h, b.d)
    const uv = g.getAttribute('uv')
    const pos = g.getAttribute('position')
    const nrm = g.getAttribute('normal')
    for (let i = 0; i < uv.count; i++) {
      // planar UVs in metres: top/bottom from x,z; sides from the long horizontal axis and y
      const ax = Math.abs(nrm.getX(i))
      const ay = Math.abs(nrm.getY(i))
      uv.setXY(i, ay > 0.5 ? pos.getX(i) + b.x : ax > 0.5 ? pos.getZ(i) + b.z : pos.getX(i) + b.x, ay > 0.5 ? pos.getZ(i) + b.z : pos.getY(i))
    }
    g.translate(b.x, h / 2, b.z)
    return g
  })
  const merged = mergeGeometries(parts)
  parts.forEach((g) => g.dispose())
  if (!merged) throw new Error('bund geometry could not be merged')
  return merged
}

function fieldBundBoxes(): Box[] {
  const xs = Array.from({ length: PLOT_COLUMNS + 1 }, (_, i) => -FIELD_WIDTH_X / 2 + BUND_WIDTH / 2 + i * (PLOT_WIDTH_X + BUND_WIDTH))
  const zs = Array.from({ length: PLOT_ROWS + 1 }, (_, i) => -FIELD_DEPTH_Z / 2 + BUND_WIDTH / 2 + i * (PLOT_DEPTH_Z + BUND_WIDTH))
  return [...zs.map((z) => ({ x: 0, z, w: FIELD_WIDTH_X, d: BUND_WIDTH })), ...xs.map((x) => ({ x, z: 0, w: BUND_WIDTH, d: FIELD_DEPTH_Z }))]
}

function fringeBundBoxes(): Box[] {
  return [-1, 1].map((side) => ({ x: FRINGE_LAYOUT.centreX, z: FRINGE_LAYOUT.centreZ + (side * (FRINGE_LAYOUT.depthZ + BUND_WIDTH)) / 2, w: FRINGE_LAYOUT.widthX + BUND_WIDTH * 2, d: BUND_WIDTH }))
}

function BundMesh({ boxes, height, grass, name }: { boxes: Box[]; height: number; grass: Texture | null; name: string }) {
  const h = Math.max(height, 0.02)
  const geometry = useMemo(() => mergedBunds(boxes, h), [boxes, h])
  const material = useMemo(() => {
    if (!grass) return new MeshStandardMaterial({ color: '#8a7447', roughness: 1 })
    const t = grass.clone()
    t.wrapS = t.wrapT = RepeatWrapping
    t.repeat.set(0.5, 0.5)
    t.colorSpace = SRGBColorSpace
    t.needsUpdate = true
    // grass on the bund, a little lighter and browner than the meadow (trodden earth shows through)
    return new MeshStandardMaterial({ map: t, color: '#d9cfa8', roughness: 1 })
  }, [grass])
  useEffect(() => () => geometry.dispose(), [geometry])
  useEffect(
    () => () => {
      material.map?.dispose()
      material.dispose()
    },
    [material],
  )
  return <mesh name={name} geometry={geometry} material={material} castShadow receiveShadow raycast={() => null} />
}

function GrassBunds(props: { boxes: Box[]; height: number; name: string }) {
  const grass = useLoader(TextureLoader, CC0.grass)
  return <BundMesh {...props} grass={grass} />
}

/** The bund lattice around and between the plots. Height = simulated bund height with the same exaggeration as the water. */
function Bunds({ boxes, height, name }: { boxes: Box[]; height: number; name: string }) {
  return (
    <AssetBoundary name={`bunds-${name}`} fallback={<BundMesh boxes={boxes} height={height} grass={null} name={name} />}>
      <GrassBunds boxes={boxes} height={height} name={name} />
    </AssetBoundary>
  )
}

const FIELD_BUNDS = fieldBundBoxes()
const FRINGE_BUNDS = fringeBundBoxes()
const FRINGE_ONLY = [FRINGE_LAYOUT]

interface Props {
  state: SceneState
}

/** Soil beds, bunds, water and plants of all six plots. Every plot receives the SAME selected-day state (one simulated field-average result). */
export function RicePlots({ state }: Props) {
  const v = state.visual
  const beds = useMemo(() => PLOT_LAYOUTS, [])
  const canopyProps = {
    stage: v.stage,
    canopyCoverFraction: state.scientific.canopyCoverFraction,
    plantScale: v.plantScale,
    waterHeight: v.waterVisible ? v.waterHeight : 0,
    biomassFraction: v.biomassFraction,
    waterStress: v.waterStress,
  }
  return (
    <group name="rice-plots">
      <SoilBeds layouts={beds} wetness={v.soilWetness} cracks={v.soilCracks} probe />
      {beds.map((p) => (
        <group key={p.id} name={`plot-${p.id}`}>
          <RicePlants layout={p} stage={v.stage} plantScale={v.plantScale} biomassFraction={v.biomassFraction} waterStress={v.waterStress} />
          <WaterSurface layout={p} height={v.waterHeight} visible={v.waterVisible} depthMm={state.scientific.pondedWaterMm} />
        </group>
      ))}
      <Bunds boxes={FIELD_BUNDS} height={v.bundHeight} name="bunds" />
      {!hiddenParts().has('plants') && <CanopyFill layouts={beds} name="canopy-fill" probe {...canopyProps} />}
      <group name="foreground-fringe" visible={!hiddenParts().has('fringe')}>
        {/* DECORATIVE: the same crop, stage and water depth as the plots, planted along the south bank. Not selectable, not a model plot. */}
        <SoilBeds layouts={[FRINGE_LAYOUT]} wetness={v.soilWetness} cracks={v.soilCracks} />
        <Bunds boxes={FRINGE_BUNDS} height={v.bundHeight} name="fringe-bunds" />
        {!hiddenParts().has('plants') && <CanopyFill layouts={FRINGE_ONLY} name="fringe-canopy-fill" {...canopyProps} />}
        <RicePlants layout={FRINGE_LAYOUT} stage={v.stage} plantScale={v.plantScale} biomassFraction={v.biomassFraction} waterStress={v.waterStress} />
        <WaterSurface layout={FRINGE_LAYOUT} height={v.waterHeight} visible={v.waterVisible} depthMm={state.scientific.pondedWaterMm} />
      </group>
    </group>
  )
}
