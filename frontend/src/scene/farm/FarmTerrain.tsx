import { useEffect, useMemo } from 'react'
import { DataTexture, LinearMipmapLinearFilter, RepeatWrapping, RGBAFormat, SRGBColorSpace, UnsignedByteType } from 'three'
import { hash01 } from '../../viz/hash'

/** A 64x64 deterministic noise texture generated in code (no image file, no licence). Small + mipmapped = cheap to sample. */
function makeGroundTexture(): DataTexture {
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
  t.wrapS = t.wrapT = RepeatWrapping
  t.repeat.set(110, 110)
  t.colorSpace = SRGBColorSpace
  t.generateMipmaps = true
  t.minFilter = LinearMipmapLinearFilter
  t.needsUpdate = true
  return t
}

/** Ground around the paddies. Purely scenery: it carries no simulated quantity. */
export function FarmTerrain() {
  const texture = useMemo(makeGroundTexture, [])
  useEffect(() => () => texture.dispose(), [texture])
  return (
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.02, 0]}>
      <planeGeometry args={[640, 640]} />
      <meshStandardMaterial map={texture} roughness={1} />
    </mesh>
  )
}
