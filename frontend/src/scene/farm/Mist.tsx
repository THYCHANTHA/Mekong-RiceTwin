import { useEffect, useMemo } from 'react'
import { useFrame } from '@react-three/fiber'
import { DataTexture, DoubleSide, LinearFilter, RGBAFormat, RepeatWrapping, UnsignedByteType } from 'three'
import { hash01 } from '../../viz/hash'
import { farmState } from './farmTestHook'
import { prefersReducedMotion } from '../../a11y/motion'

/** 128x16 soft mist texture: alpha fades to nothing at the top and bottom edges and varies along the ring. Generated in code. */
function makeMistTexture(seed: number): DataTexture {
  const w = 128
  const h = 16
  const d = new Uint8Array(w * h * 4)
  for (let y = 0; y < h; y++) {
    const v = (y + 0.5) / h
    const profile = Math.sin(Math.PI * v) ** 1.6
    for (let x = 0; x < w; x++) {
      const n = 0.55 + 0.45 * (0.5 * hash01(Math.floor(x / 8), seed) + 0.5 * hash01(Math.floor(x / 3), seed + 7))
      d.set([214, 224, 236, Math.round(255 * profile * n)], (y * w + x) * 4)
    }
  }
  const t = new DataTexture(d, w, h, RGBAFormat, UnsignedByteType)
  t.wrapS = RepeatWrapping
  t.repeat.set(3, 1)
  t.magFilter = LinearFilter
  t.minFilter = LinearFilter
  t.needsUpdate = true
  return t
}

const LAYERS = [
  { radius: 115, height: 7, opacity: 0.16, speed: 0.004, seed: 11 },
  { radius: 175, height: 14, opacity: 0.3, speed: -0.0025, seed: 23 },
]

/**
 * Day 20: light midday heat haze (was a warm morning mist): two open cylinders around the landscape that slowly drift. They sit beyond the paddies and veil the distant palms
 * and tree line. Decorative atmosphere only: not tied to simulated humidity, rainfall or any data.
 */
export function MistLayers() {
  const textures = useMemo(() => LAYERS.map((l) => makeMistTexture(l.seed)), [])
  useEffect(() => {
    farmState().scenery.mistLayers = LAYERS.length
    return () => textures.forEach((t) => t.dispose())
  }, [textures])
  useFrame((_s, dt) => {
    if (prefersReducedMotion()) return
    LAYERS.forEach((l, i) => {
      textures[i].offset.x = (textures[i].offset.x + l.speed * dt) % 1
    })
  })
  return (
    <group name="mist">
      {LAYERS.map((l, i) => (
        <mesh key={i} position={[0, l.height / 2, 0]} renderOrder={5} raycast={() => null} frustumCulled={false}>
          <cylinderGeometry args={[l.radius, l.radius, l.height, 48, 1, true]} />
          <meshBasicMaterial map={textures[i]} transparent opacity={l.opacity} depthWrite={false} side={DoubleSide} fog={false} />
        </mesh>
      ))}
    </group>
  )
}
