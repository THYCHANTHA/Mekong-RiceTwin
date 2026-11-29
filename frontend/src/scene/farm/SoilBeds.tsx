import { useEffect, useLayoutEffect, useMemo } from 'react'
import { useFrame } from '@react-three/fiber'
import { Color, DataTexture, LinearMipmapLinearFilter, MeshStandardMaterial, NoColorSpace, RepeatWrapping, RGBAFormat, SRGBColorSpace, TextureLoader, UnsignedByteType, Vector2, type Texture } from 'three'
import { useLoader } from '@react-three/fiber'
import { AssetBoundary, CC0 } from './cc0Assets'
import { hash01 } from '../../viz/hash'
import type { PlotLayout } from '../../viz/plots'
import { farmState } from './farmTestHook'

/**
 * Day 14: the soil of the paddy beds. Its colour follows the simulated soil water (`soilWetness`: dark puddled mud when wet or flooded, lighter dry clay
 * when the profile has drained toward the season's minimum), and dry-season cracks fade in with `soilCracks` (only when no water stands on the field).
 * Both are DISPLAY MAPPINGS of `daily.water.soil_water_mm` / `ponded_water_mm` (viz/units.ts VISUAL, docs/visualization/visualization_mapping.md);
 * the crack pattern itself is decorative. Textures are generated in code (no image files, no licence).
 * Day 20: the mud detail and the crack pattern come from CC0 photographs (Poly Haven "brown_mud", "mud_cracked_dry_03"; public/assets/cc0/SOURCES.md),
 * prepared as a grey brightness map and a crack mask so the colour and the crack opacity are STILL set only by the display mapping above. The code-drawn
 * textures remain the fallback while they load or if they fail.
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

interface SoilTextures {
  mud: Texture
  mudNormal: Texture
  cracks: Texture
  cracksNormal: Texture
}

const MUD_NORMAL_SCALE = new Vector2(0.8, 0.8)
const CRACK_NORMAL_SCALE = new Vector2(1.2, 1.2)

function tiled(t: Texture, repeat: number, colour: boolean): Texture {
  const c = t.clone()
  c.wrapS = c.wrapT = RepeatWrapping
  c.repeat.set(repeat, repeat)
  c.colorSpace = colour ? SRGBColorSpace : NoColorSpace
  c.anisotropy = 4
  c.needsUpdate = true
  return c
}

function SoilBedsWith({ layouts, wetness, cracks, probe = false, textures }: Props & { textures: SoilTextures | null }) {
  const soil = useMemo(() => {
    if (textures) {
      // CC0 detail: grey brightness (mean 0.8) multiplied by the mapped soil colour, plus the photograph's surface normals
      return new MeshStandardMaterial({ map: tiled(textures.mud, 3, true), normalMap: tiled(textures.mudNormal, 3, false), normalScale: MUD_NORMAL_SCALE, roughness: 0.95, metalness: 0 })
    }
    const m = new MeshStandardMaterial({ map: mudTexture(), roughness: 0.95, metalness: 0 })
    m.map = mudTexture().clone()
    m.map.repeat.set(3, 3)
    m.map.needsUpdate = true
    return m
  }, [textures])
  const crackMat = useMemo(() => {
    if (textures) {
      // the crack mask is the alpha (white = crack); the overlay's opacity is the mapped soilCracks value, exactly as with the code-drawn pattern
      return new MeshStandardMaterial({
        color: '#2a1c10',
        alphaMap: tiled(textures.cracks, 1.5, false),
        normalMap: tiled(textures.cracksNormal, 1.5, false),
        normalScale: CRACK_NORMAL_SCALE,
        transparent: true,
        depthWrite: false,
        roughness: 1,
        opacity: 0,
      })
    }
    const t = crackTexture().clone()
    t.repeat.set(2, 2)
    t.needsUpdate = true
    return new MeshStandardMaterial({ map: t, transparent: true, depthWrite: false, roughness: 1, opacity: 0 })
  }, [textures])
  useEffect(
    () => () => {
      soil.map?.dispose()
      soil.normalMap?.dispose()
      soil.dispose()
      crackMat.map?.dispose()
      crackMat.alphaMap?.dispose()
      crackMat.normalMap?.dispose()
      crackMat.dispose()
    },
    [soil, crackMat],
  )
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

function TexturedSoilBeds(props: Props) {
  const [mud, mudNormal, cracks, cracksNormal] = useLoader(TextureLoader, [CC0.mudGrey, CC0.mudNormal, CC0.cracksMask, CC0.cracksNormal])
  const textures = useMemo(() => ({ mud, mudNormal, cracks, cracksNormal }), [mud, mudNormal, cracks, cracksNormal])
  useEffect(() => {
    if (props.probe) farmState().assets.soil = 'cc0'
  }, [props.probe])
  return <SoilBedsWith {...props} textures={textures} />
}

function FallbackSoilBeds(props: Props) {
  useEffect(() => {
    if (props.probe) farmState().assets.soil = 'fallback'
  }, [props.probe])
  return <SoilBedsWith {...props} textures={null} />
}

/** The paddy soil: CC0 detail once loaded, the code-drawn textures until then or if loading fails. Colour and cracks follow the simulation either way. */
export function SoilBeds(props: Props) {
  return (
    <AssetBoundary name="soil" fallback={<FallbackSoilBeds {...props} />}>
      <TexturedSoilBeds {...props} />
    </AssetBoundary>
  )
}
