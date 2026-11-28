import { useEffect, useLayoutEffect, useMemo } from 'react'
import { useFrame } from '@react-three/fiber'
import { Color, DataTexture, LinearMipmapLinearFilter, MeshStandardMaterial, RepeatWrapping, RGBAFormat, SRGBColorSpace, UnsignedByteType } from 'three'
import { hash01 } from '../../viz/hash'
import type { PlotLayout } from '../../viz/plots'
import { farmState } from './farmTestHook'

/**
 * Day 14: the soil of the paddy beds. Its colour follows the simulated soil water (`soilWetness`: dark puddled mud when wet or flooded, lighter dry clay
 * when the profile has drained toward the season's minimum), and dry-season cracks fade in with `soilCracks` (only when no water stands on the field).
 * Both are DISPLAY MAPPINGS of `daily.water.soil_water_mm` / `ponded_water_mm` (viz/units.ts VISUAL, docs/visualization/visualization_mapping.md);
 * the crack pattern itself is decorative. Textures are generated in code (no image files, no licence).
 */
export const SOIL_WET = '#3e2d1c'
export const SOIL_DRY = '#a58a63'

let mudTex: DataTexture | null = null
let crackTex: DataTexture | null = null

/** Brightness noise for the mud (grey, so the material colour sets the hue). */
function mudTexture(): DataTexture {
  if (mudTex) return mudTex
  const n = 128
  const d = new Uint8Array(n * n * 4)
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const i = (y * n + x) * 4
      const fine = hash01(y * n + x, 17)
      const coarse = hash01(((y >> 3) * 16 + (x >> 3)) | 0, 19)
      const v = Math.round(255 * (0.72 + 0.16 * coarse + 0.12 * fine))
      d[i] = d[i + 1] = d[i + 2] = v
      d[i + 3] = 255
    }
  mudTex = new DataTexture(d, n, n, RGBAFormat, UnsignedByteType)
  mudTex.wrapS = mudTex.wrapT = RepeatWrapping
  mudTex.colorSpace = SRGBColorSpace
  mudTex.generateMipmaps = true
  mudTex.minFilter = LinearMipmapLinearFilter
  mudTex.needsUpdate = true
  return mudTex
}

/** Polygonal shrinkage cracks: the edges of a jittered Voronoi pattern (alpha = crack). Tileable, deterministic. */
function crackTexture(): DataTexture {
  if (crackTex) return crackTex
  const n = 256
  const cells = 9
  // One jittered point per grid cell; a pixel only needs the points of its own and the 8 neighbouring cells (wrapped, so the texture tiles).
  const pt = (i: number, j: number): [number, number] => {
    const ci = ((i % cells) + cells) % cells
    const cj = ((j % cells) + cells) % cells
    return [(i + 0.15 + 0.7 * hash01(cj * cells + ci, 61)) / cells, (j + 0.15 + 0.7 * hash01(cj * cells + ci, 67)) / cells]
  }
  const d = new Uint8Array(n * n * 4)
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const u = x / n
      const v = y / n
      const ci = Math.floor(u * cells)
      const cj = Math.floor(v * cells)
      let d1 = 9
      let d2 = 9
      for (let oj = -1; oj <= 1; oj++)
        for (let oi = -1; oi <= 1; oi++) {
          const [px, py] = pt(ci + oi, cj + oj)
          const dx = u - px
          const dy = v - py
          const dist = Math.sqrt(dx * dx + dy * dy)
          if (dist < d1) {
            d2 = d1
            d1 = dist
          } else if (dist < d2) d2 = dist
        }
      const edge = d2 - d1 // ~0 on a cell boundary
      const a = edge < 0.006 ? 1 : edge < 0.012 ? (0.012 - edge) / 0.006 : 0
      const i = (y * n + x) * 4
      d[i] = 40
      d[i + 1] = 28
      d[i + 2] = 18
      d[i + 3] = Math.round(255 * a)
    }
  crackTex = new DataTexture(d, n, n, RGBAFormat, UnsignedByteType)
  crackTex.wrapS = crackTex.wrapT = RepeatWrapping
  crackTex.colorSpace = SRGBColorSpace
  crackTex.generateMipmaps = true
  crackTex.minFilter = LinearMipmapLinearFilter
  crackTex.needsUpdate = true
  return crackTex
}

export function soilColor(wetness: number): Color {
  return new Color(SOIL_DRY).lerp(new Color(SOIL_WET), Math.min(1, Math.max(0, wetness)))
}

interface Props {
  layouts: readonly PlotLayout[]
  wetness: number
  cracks: number
  /** Only the model plots report to the test hook (the decorative fringe does not). */
  probe?: boolean
}

export function SoilBeds({ layouts, wetness, cracks, probe = false }: Props) {
  const soil = useMemo(() => {
    const m = new MeshStandardMaterial({ map: mudTexture(), roughness: 0.95, metalness: 0 })
    m.map = mudTexture().clone()
    m.map.repeat.set(3, 3)
    m.map.needsUpdate = true
    return m
  }, [])
  const crackMat = useMemo(() => {
    const t = crackTexture().clone()
    t.repeat.set(2, 2)
    t.needsUpdate = true
    return new MeshStandardMaterial({ map: t, transparent: true, depthWrite: false, roughness: 1, opacity: 0 })
  }, [])
  useEffect(() => () => { soil.map?.dispose(); soil.dispose(); crackMat.map?.dispose(); crackMat.dispose() }, [soil, crackMat])
  useLayoutEffect(() => {
    soil.color.copy(soilColor(wetness))
    // wet mud is glossier than dry clay
    soil.roughness = 0.95 - 0.35 * wetness
    crackMat.opacity = Math.min(1, cracks * 0.9)
  }, [soil, crackMat, wetness, cracks])
  useFrame(() => {
    if (!probe) return
    const s = farmState()
    s.soil = { wetness, cracksOpacity: crackMat.opacity, cracksVisible: cracks > 0.01, color: `#${soil.color.getHexString()}` }
  })
  return (
    <group name="soil-beds">
      {layouts.map((p) => (
        <group key={p.id}>
          <mesh position={[p.centreX, -0.05, p.centreZ]} material={soil} receiveShadow raycast={() => null}>
            <boxGeometry args={[p.widthX, 0.1, p.depthZ]} />
          </mesh>
          <mesh position={[p.centreX, 0.003, p.centreZ]} rotation={[-Math.PI / 2, 0, 0]} material={crackMat} visible={cracks > 0.01} receiveShadow raycast={() => null} name={`cracks-${p.id}`}>
            <planeGeometry args={[p.widthX - 0.05, p.depthZ - 0.05]} />
          </mesh>
        </group>
      ))}
    </group>
  )
}
