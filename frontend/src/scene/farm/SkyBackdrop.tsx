import { useEffect, useLayoutEffect, useMemo } from 'react'
import { useLoader, useThree } from '@react-three/fiber'
import { BackSide, Color, EquirectangularReflectionMapping, Euler, Mesh, PMREMGenerator, SRGBColorSpace, Scene, ShaderMaterial, SphereGeometry, TextureLoader, Vector3 } from 'three'
import { HDRLoader } from 'three/examples/jsm/loaders/HDRLoader.js'
import { AssetBoundary, CAMBODIA_PHOTO, CC0, assetStatus } from './cc0Assets'
import { farmState } from './farmTestHook'

/*
 * Day 20: the Poly Haven CC0 HDR provides midday image-based lighting for the water, leaves and people. The Cambodian photo panorama added on Day 21 is the
 * decorative background; neither image carries data or changes with the simulation.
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
  const lighting = useLoader(HDRLoader, CC0.skyLighting)
  useLayoutEffect(() => {
    lighting.mapping = EquirectangularReflectionMapping
    const prev = { environment: scene.environment, intensity: scene.environmentIntensity }
    scene.environment = lighting
    scene.environmentRotation.copy(SKY_ROTATION)
    scene.environmentIntensity = 0.55
    assetStatus.sky = 'cc0'
    farmState().assets.sky = 'cc0'
    return () => {
      scene.environment = prev.environment
      scene.environmentIntensity = prev.intensity
    }
  }, [scene, lighting])
  return null
}

function PhotoLandscape() {
  const { scene } = useThree()
  const photo = useLoader(TextureLoader, CAMBODIA_PHOTO)
  useLayoutEffect(() => {
    photo.mapping = EquirectangularReflectionMapping
    photo.colorSpace = SRGBColorSpace
    const previous = { background: scene.background, rotation: scene.backgroundRotation.clone() }
    scene.background = photo
    scene.backgroundRotation.set(0, Math.atan2(-25, -21), 0)
    farmState().assets.landscape = 'photographic'
    return () => {
      if (scene.background === photo) scene.background = previous.background
      scene.backgroundRotation.copy(previous.rotation)
    }
  }, [scene, photo])
  return null
}

function MissingSkyLighting() {
  useEffect(() => {
    farmState().assets.sky = 'fallback'
  }, [])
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

/** The CC0 HDR lights the scene; the Cambodian photograph supplies its distant background. */
export function SkyBackdrop() {
  return (
    <>
      <AssetBoundary name="sky" fallback={<MissingSkyLighting />}>
        <PhotoSky />
      </AssetBoundary>
      <AssetBoundary name="landscape" fallback={<GradientSky />}>
        <PhotoLandscape />
      </AssetBoundary>
    </>
  )
}
