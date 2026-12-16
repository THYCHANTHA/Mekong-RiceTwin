import { useEffect, useMemo } from 'react'
import { useLoader } from '@react-three/fiber'
import { DataTexture, LinearMipmapLinearFilter, MeshStandardMaterial, RepeatWrapping, RGBAFormat, SRGBColorSpace, TextureLoader, UnsignedByteType, type Texture } from 'three'
import { hash01 } from '../../viz/hash'
import { AssetBoundary, CC0 } from './cc0Assets'
import { farmState } from './farmTestHook'

/**
 * Ground around the simulated field. It is decorative; it carries no simulated quantity.
 * The real Cambodian photo panorama supplies the distant landscape. This grass fades out toward it instead of drawing procedural distant paddies.
 */
const GROUND_SIZE = 1600
const GRASS_TILE_M = 4
const PHOTO_FADE_START_M = 38
const PHOTO_FADE_END_M = 65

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

function useTerrainMaterial(map: Texture, normalMap: Texture | null) {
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
    const m = new MeshStandardMaterial({
      map,
      normalMap,
      color: normalMap ? '#9fbf6e' : '#ffffff',
      roughness: 0.95,
      metalness: 0,
      transparent: true,
      depthWrite: false,
      alphaTest: 0.01,
    })
    m.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vGroundPos;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGroundPos = (modelMatrix * vec4(transformed, 1.0)).xyz;')
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vGroundPos;')
        .replace(
          '#include <map_fragment>',
          `#include <map_fragment>
          float photoFade = smoothstep(${PHOTO_FADE_START_M.toFixed(1)}, ${PHOTO_FADE_END_M.toFixed(1)}, length(vGroundPos.xz));
          diffuseColor.a *= 1.0 - photoFade;`,
        )
    }
    m.customProgramCacheKey = () => 'ground-photo-fade-v1'
    return m
  }, [map, normalMap])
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

function TexturedTerrain() {
  const [grass, grassNormal] = useLoader(TextureLoader, [CC0.grass, CC0.grassNormal])
  const material = useTerrainMaterial(grass, grassNormal)
  useEffect(() => {
    farmState().assets.ground = 'cc0'
  }, [])
  return <Ground material={material} />
}

function FallbackTerrain() {
  const texture = useMemo(makeNoiseTexture, [])
  useEffect(() => () => texture.dispose(), [texture])
  const material = useTerrainMaterial(texture, null)
  useEffect(() => {
    farmState().assets.ground = 'fallback'
  }, [])
  return <Ground material={material} />
}

export function FarmTerrain() {
  return (
    <AssetBoundary name="ground" fallback={<FallbackTerrain />}>
      <TexturedTerrain />
    </AssetBoundary>
  )
}
