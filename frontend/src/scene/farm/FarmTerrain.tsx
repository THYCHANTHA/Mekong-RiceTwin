import { useEffect, useLayoutEffect, useMemo } from 'react'
import { useLoader } from '@react-three/fiber'
import { Color, DataTexture, LinearMipmapLinearFilter, MeshStandardMaterial, RepeatWrapping, RGBAFormat, SRGBColorSpace, TextureLoader, UnsignedByteType, Vector2, type Texture } from 'three'
import { hash01 } from '../../viz/hash'
import { CLEAR_X, CLEAR_Z } from '../../viz/scenery'
import type { VisualStage } from '../../viz/stage'
import { AssetBoundary, CC0 } from './cc0Assets'
import { farmState } from './farmTestHook'

/**
 * Ground around the paddies. Purely scenery: it carries no simulated quantity.
 *
 * Day 20 (owner's request: look like the Cambodian rice landscape of the reference photos): outside the farm the land is drawn as a patchwork of other
 * paddies reaching to the horizon, separated by grass bunds. They are DECORATIVE: they show the same visual stage as the farm (and standing water while
 * the crop is a seedling) so the landscape is coherent, but they are not simulated and carry no values. The grass is a CC0 texture (Poly Haven
 * "aerial_grass_rock"); a code-drawn noise texture is used while it loads or if it fails.
 */

/** Colour of the distant paddies per visual stage (a drawing convention, like the stage colours of the hills). */
export const DISTANT_CROP_COLOUR: Record<VisualStage, string> = {
  seedling: '#7f9a58',
  tillering: '#628f3c',
  reproductive: '#557f35',
  ripening: '#bf9d42',
}
const DISTANT_WATER = '#5f768a'
const GROUND_SIZE = 1600
const GRASS_TILE_M = 4

function makeNoiseTexture(): DataTexture {
  const size = 64
  const data = new Uint8Array(size * size * 4)
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4
      const n = 0.82 + 0.18 * hash01(y * size + x, 3)
      data[i] = Math.round(88 * n)
      data[i + 1] = Math.round(150 * n)
      data[i + 2] = Math.round(58 * n)
      data[i + 3] = 255
    }
  }
  const t = new DataTexture(data, size, size, RGBAFormat, UnsignedByteType)
  t.colorSpace = SRGBColorSpace
  t.generateMipmaps = true
  t.minFilter = LinearMipmapLinearFilter
  t.needsUpdate = true
  return t
}

interface TerrainProps {
  stage: VisualStage
  flooded: boolean
}

/** Ground material with the paddy patchwork added in the shader (world position -> paddy cell, bund, per-cell variation). */
function useTerrainMaterial(map: Texture, normalMap: Texture | null, { stage, flooded }: TerrainProps) {
  const uniforms = useMemo(
    () => ({
      uCrop: { value: new Color(DISTANT_CROP_COLOUR.tillering) },
      uWater: { value: new Color(DISTANT_WATER) },
      uFlooded: { value: 0 },
      uClear: { value: new Vector2(CLEAR_X + 6, CLEAR_Z + 8) },
      uCell: { value: new Vector2(26, 17) },
    }),
    [],
  )
  const material = useMemo(() => {
    map.wrapS = map.wrapT = RepeatWrapping
    map.repeat.set(GROUND_SIZE / GRASS_TILE_M, GROUND_SIZE / GRASS_TILE_M)
    map.colorSpace = SRGBColorSpace
    map.anisotropy = 4
    map.needsUpdate = true
    if (normalMap) {
      normalMap.wrapS = normalMap.wrapT = RepeatWrapping
      normalMap.repeat.copy(map.repeat)
      normalMap.needsUpdate = true
    }
    // the photographed grass is dry and yellowish; tinted towards the green of a wet-season paddy landscape
    const m = new MeshStandardMaterial({ map, normalMap, color: normalMap ? '#9fbf6e' : '#ffffff', roughness: 0.95, metalness: 0 })
    m.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, uniforms)
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vGroundPos;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGroundPos = (modelMatrix * vec4(transformed, 1.0)).xyz;')
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vGroundPos;\nuniform vec3 uCrop; uniform vec3 uWater; uniform float uFlooded; uniform vec2 uClear; uniform vec2 uCell;')
        .replace(
          '#include <map_fragment>',
          `#include <map_fragment>
          {
            vec2 p = vGroundPos.xz;
            float farm = step(abs(p.x), uClear.x) * step(abs(p.y), uClear.y);
            vec2 q = mat2(0.996, -0.087, 0.087, 0.996) * p;
            vec2 cell = floor(q / uCell);
            vec2 f = fract(q / uCell) * uCell;
            float edge = min(min(f.x, uCell.x - f.x), min(f.y, uCell.y - f.y));
            float bund = 1.0 - smoothstep(0.35, 0.8, edge);
            float h = fract(sin(dot(cell, vec2(127.1, 311.7))) * 43758.5453);
            float h2 = fract(sin(dot(cell, vec2(269.5, 183.3))) * 43758.5453);
            vec3 crop = uCrop * (0.84 + 0.26 * h);
            crop = mix(crop, crop * vec3(1.06, 0.97, 0.82), h2 * 0.6);
            crop = mix(crop, uWater, uFlooded * (0.35 + 0.25 * h2));
            float lum = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));
            vec3 field = crop * (0.7 + 0.75 * lum);
            float isField = step(0.1, h) * (1.0 - bund) * (1.0 - farm);
            diffuseColor.rgb = mix(diffuseColor.rgb, field, isField);
          }`,
        )
    }
    m.customProgramCacheKey = () => 'ground-paddies-v1'
    return m
  }, [map, normalMap, uniforms])
  useLayoutEffect(() => {
    uniforms.uCrop.value.set(DISTANT_CROP_COLOUR[stage])
    uniforms.uFlooded.value = flooded && stage === 'seedling' ? 1 : flooded ? 0.25 : 0
  }, [uniforms, stage, flooded])
  useEffect(() => () => material.dispose(), [material])
  return material
}

function Ground({ material }: { material: MeshStandardMaterial }) {
  return (
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.02, 0]} material={material} receiveShadow raycast={() => null} name="ground">
      <planeGeometry args={[GROUND_SIZE, GROUND_SIZE]} />
    </mesh>
  )
}

function TexturedTerrain(props: TerrainProps) {
  const [grass, grassNormal] = useLoader(TextureLoader, [CC0.grass, CC0.grassNormal])
  const material = useTerrainMaterial(grass, grassNormal, props)
  useEffect(() => {
    farmState().assets.ground = 'cc0'
  }, [])
  return <Ground material={material} />
}

function FallbackTerrain(props: TerrainProps) {
  const texture = useMemo(makeNoiseTexture, [])
  useEffect(() => () => texture.dispose(), [texture])
  const material = useTerrainMaterial(texture, null, props)
  useEffect(() => {
    farmState().assets.ground = 'fallback'
  }, [])
  return <Ground material={material} />
}

export function FarmTerrain(props: TerrainProps) {
  return (
    <AssetBoundary name="ground" fallback={<FallbackTerrain {...props} />}>
      <TexturedTerrain {...props} />
    </AssetBoundary>
  )
}
