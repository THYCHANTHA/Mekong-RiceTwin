import { useEffect, useLayoutEffect, useMemo } from 'react'
import { useLoader, useThree } from '@react-three/fiber'
import { BackSide, Color, EquirectangularReflectionMapping, Euler, Mesh, PMREMGenerator, SRGBColorSpace, Scene, ShaderMaterial, SphereGeometry, TextureLoader, Vector3 } from 'three'
import { HDRLoader } from 'three/examples/jsm/loaders/HDRLoader.js'
import { AssetBoundary, CC0, assetStatus } from './cc0Assets'
import { farmState } from './farmTestHook'

/*
 * Day 20 (owner's request, decided: midday like the reference photos): a bright tropical midday sky with cumulus clouds. The sky is a CC0 photograph
 * (Poly Haven "Kloofendal 48d Partly Cloudy (Pure Sky)", see public/assets/cc0/SOURCES.md): a 4k JPG as the background and its 1k HDR for image-based
 * lighting, so the water, leaves and people are lit by the same sky. Decorative only: it carries no data and does not change with the simulation (it does
 * not show the day's weather).
 */

/** Where the sun is in the sky photograph (fraction of width, fraction of height from the top), measured on the image. */
const SKY_SUN_U = 0.6006
const SKY_SUN_V_FROM_TOP = 0.2297
/** Where the sun should be in the scene: behind the default camera, to its left, so the fields are lit and shadows fall into view. */
const SUN_AZIMUTH_SCENE = Math.atan2(0.996, -0.087)

function skySunDirection(): Vector3 {
  const azimuth = (SKY_SUN_U - 0.5) * 2 * Math.PI // three.js equirectangular mapping: u = atan(z, x) / 2pi + 0.5
  const elevation = (0.5 - SKY_SUN_V_FROM_TOP) * Math.PI
  return new Vector3(Math.cos(elevation) * Math.cos(azimuth), Math.sin(elevation), Math.cos(elevation) * Math.sin(azimuth))
}

/** Rotation applied to the sky (background and lighting) so that its sun lands at SUN_AZIMUTH_SCENE. */
export const SKY_ROTATION = new Euler(0, Math.atan2(skySunDirection().z, skySunDirection().x) - SUN_AZIMUTH_SCENE, 0)
/** Direction towards the sun in the scene, the same for the sky photograph, the directional light and the shadows (about 49 degrees high). */
export const SUN_DIRECTION = skySunDirection().applyEuler(SKY_ROTATION).normalize()
/** Haze at the horizon: the average colour of the photograph just above the horizon, used for the fog so distant land fades into the sky. */
export const HORIZON_HAZE = '#a9b3c4'

function PhotoSky() {
  const { scene } = useThree()
  const background = useLoader(TextureLoader, CC0.skyBackground)
  const lighting = useLoader(HDRLoader, CC0.skyLighting)
  useLayoutEffect(() => {
    background.mapping = EquirectangularReflectionMapping
    background.colorSpace = SRGBColorSpace
    lighting.mapping = EquirectangularReflectionMapping
    const prev = { background: scene.background, environment: scene.environment, intensity: scene.environmentIntensity }
    scene.background = background
    scene.backgroundRotation.copy(SKY_ROTATION)
    scene.environment = lighting
    scene.environmentRotation.copy(SKY_ROTATION)
    scene.environmentIntensity = 0.55
    assetStatus.sky = 'cc0'
    farmState().assets.sky = 'cc0'
    return () => {
      scene.background = prev.background
      scene.environment = prev.environment
      scene.environmentIntensity = prev.intensity
    }
  }, [scene, background, lighting])
  return null
}

const VERT = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = normalize(position);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`

const FRAG = /* glsl */ `
uniform vec3 uHorizon; uniform vec3 uZenith; uniform vec3 uSunDir;
varying vec3 vDir;
void main() {
  float h = clamp(vDir.y, 0.0, 1.0);
  vec3 col = mix(uHorizon, uZenith, smoothstep(0.0, 0.6, h));
  float s = max(dot(normalize(vDir), uSunDir), 0.0);
  col += vec3(1.0, 0.97, 0.9) * (pow(s, 600.0) * 2.0 + pow(s, 12.0) * 0.25);
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`

/** Code-drawn midday sky (gradient + sun), shown while the photograph loads or if it cannot be loaded. Also baked into a small environment map. */
function GradientSky() {
  const { gl, scene } = useThree()
  const make = () =>
    new ShaderMaterial({
      side: BackSide,
      depthWrite: false,
      fog: false,
      uniforms: { uHorizon: { value: new Color('#c9d6e6') }, uZenith: { value: new Color('#3f72b8') }, uSunDir: { value: SUN_DIRECTION.clone() } },
      vertexShader: VERT,
      fragmentShader: FRAG,
    })
  const material = useMemo(make, [])
  const geometry = useMemo(() => new SphereGeometry(520, 32, 16), [])
  useEffect(() => {
    if (assetStatus.sky === 'cc0') return
    assetStatus.sky = 'fallback'
    farmState().assets.sky = 'fallback'
    const envScene = new Scene()
    envScene.add(new Mesh(new SphereGeometry(50, 32, 16), make()))
    const pmrem = new PMREMGenerator(gl)
    const rt = pmrem.fromScene(envScene, 0, 0.1, 100)
    scene.environment = rt.texture
    scene.environmentIntensity = 0.6
    pmrem.dispose()
    envScene.traverse((o) => {
      if (o instanceof Mesh) {
        o.geometry.dispose()
        ;(o.material as ShaderMaterial).dispose()
      }
    })
    return () => {
      if (scene.environment === rt.texture) scene.environment = null
      rt.dispose()
    }
  }, [gl, scene])
  useEffect(
    () => () => {
      material.dispose()
      geometry.dispose()
    },
    [material, geometry],
  )
  return <mesh geometry={geometry} material={material} renderOrder={-10} frustumCulled={false} raycast={() => null} name="sky-dome" />
}

/** The sky: the CC0 photograph when it is loaded, the code-drawn gradient until then (or if it fails). */
export function SkyBackdrop() {
  return (
    <AssetBoundary name="sky" fallback={<GradientSky />}>
      <PhotoSky />
    </AssetBoundary>
  )
}
