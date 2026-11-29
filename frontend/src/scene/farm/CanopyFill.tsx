import { useEffect, useLayoutEffect, useMemo } from 'react'
import { useFrame } from '@react-three/fiber'
import { Color, DataTexture, DoubleSide, LinearMipmapLinearFilter, MeshStandardMaterial, PlaneGeometry, RepeatWrapping, RGBAFormat, UnsignedByteType, type BufferGeometry } from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { hash01 } from '../../viz/hash'
import type { PlotLayout } from '../../viz/plots'
import type { VisualStage } from '../../viz/stage'
import { HILL_SPECS } from './riceGeometry'
import { stressTint } from './RicePlants'
import { farmState } from './farmTestHook'

/**
 * Day 20 (realism request: a ripe field is a closed carpet of leaves and panicles, not single hills standing in water). A leafy layer inside each plot,
 * halfway up the plants, whose OPACITY IS THE SIMULATED CANOPY COVER (display mapping: opacity = min(0.92, 1.1 x canopy_cover_fraction), documented in
 * docs/visualization/visualization_mapping.md). With a young crop it is almost invisible and the water shows; as the simulated canopy closes it hides the
 * water, as in a real field. Colour: the stage's leaf colour with the same biomass/stress tint as the hills. The clump pattern is decorative.
 */
export const canopyFillOpacity = (canopyCoverFraction: number) => Math.min(0.92, Math.max(0, 1.1 * canopyCoverFraction))

let clumps: DataTexture | null = null

/** Tileable clumpy alpha (value noise, 3 octaves), white = leaves. Generated in code. */
function clumpTexture(): DataTexture {
  if (clumps) return clumps
  const n = 256
  const d = new Uint8Array(n * n * 4)
  const value = (x: number, y: number, cells: number, seed: number) => {
    const fx = (x / n) * cells
    const fy = (y / n) * cells
    const x0 = Math.floor(fx)
    const y0 = Math.floor(fy)
    const tx = fx - x0
    const ty = fy - y0
    const at = (i: number, j: number) => hash01(((j % cells) + cells) % cells * cells + (((i % cells) + cells) % cells), seed)
    const sx = tx * tx * (3 - 2 * tx)
    const sy = ty * ty * (3 - 2 * ty)
    const top = at(x0, y0) * (1 - sx) + at(x0 + 1, y0) * sx
    const bottom = at(x0, y0 + 1) * (1 - sx) + at(x0 + 1, y0 + 1) * sx
    return top * (1 - sy) + bottom * sy
  }
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const v = 0.5 * value(x, y, 8, 71) + 0.3 * value(x, y, 24, 73) + 0.2 * value(x, y, 64, 79)
      const a = Math.min(1, Math.max(0, (v - 0.32) / 0.3))
      d.set([255, 255, 255, Math.round(255 * a)], (y * n + x) * 4)
    }
  clumps = new DataTexture(d, n, n, RGBAFormat, UnsignedByteType)
  clumps.wrapS = clumps.wrapT = RepeatWrapping
  clumps.generateMipmaps = true
  clumps.minFilter = LinearMipmapLinearFilter
  clumps.needsUpdate = true
  return clumps
}

function plotSheets(layouts: readonly PlotLayout[]): BufferGeometry {
  const parts = layouts.map((p) => {
    const g = new PlaneGeometry(p.widthX - 0.3, p.depthZ - 0.3).rotateX(-Math.PI / 2)
    const uv = g.getAttribute('uv')
    for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) * (p.widthX - 0.3)) / 2.5, (uv.getY(i) * (p.depthZ - 0.3)) / 2.5) // one clump tile per 2.5 m
    g.translate(p.centreX, 0, p.centreZ)
    return g
  })
  const merged = mergeGeometries(parts)
  parts.forEach((g) => g.dispose())
  if (!merged) throw new Error('canopy sheets could not be merged')
  return merged
}

interface Props {
  layouts: readonly PlotLayout[]
  stage: VisualStage
  canopyCoverFraction: number
  plantScale: number
  waterHeight: number
  biomassFraction: number
  waterStress: number
  probe?: boolean
  name: string
}

export function CanopyFill({ layouts, stage, canopyCoverFraction, plantScale, waterHeight, biomassFraction, waterStress, probe = false, name }: Props) {
  const geometry = useMemo(() => plotSheets(layouts), [layouts])
  const material = useMemo(() => new MeshStandardMaterial({ alphaMap: clumpTexture(), transparent: true, depthWrite: false, side: DoubleSide, roughness: 0.9 }), [])
  useEffect(() => () => geometry.dispose(), [geometry])
  useEffect(() => () => material.dispose(), [material])
  const opacity = canopyFillOpacity(canopyCoverFraction)
  const spec = HILL_SPECS[stage]
  const y = Math.max(waterHeight + 0.01, spec.length * plantScale * 0.45)
  useLayoutEffect(() => {
    const [r, g, b] = stressTint(waterStress, biomassFraction)
    material.color = new Color(spec.leafBase).lerp(new Color(spec.leafTip), stage === 'ripening' ? 0.55 : 0.25).multiply(new Color(r * 0.88, g * 0.88, b * 0.88))
    material.opacity = opacity
  }, [material, spec, stage, opacity, waterStress, biomassFraction])
  useFrame(() => {
    if (probe) farmState().canopyFill = { opacity: material.opacity, y }
  })
  return <mesh name={name} geometry={geometry} material={material} position={[0, y, 0]} visible={opacity > 0.01} renderOrder={1} raycast={() => null} />
}
