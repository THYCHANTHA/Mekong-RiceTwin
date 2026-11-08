import { useEffect, useMemo } from 'react'
import { useThree } from '@react-three/fiber'
import { BackSide, Color, PMREMGenerator, Scene, ShaderMaterial, SphereGeometry, Vector3, Mesh } from 'three'

/** Low sun just left of the default view direction, over the horizon: backlight, glare on the water, golden haze. */
export const SUN_DIRECTION = new Vector3(-0.5, 0.13, -0.85).normalize()

const VERT = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = normalize(position);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`

const FRAG = /* glsl */ `
uniform vec3 uHorizon; uniform vec3 uMid; uniform vec3 uZenith; uniform vec3 uSunDir; uniform vec3 uSunColor;
varying vec3 vDir;
void main() {
  float h = clamp(vDir.y, 0.0, 1.0);
  vec3 col = mix(uHorizon, uMid, smoothstep(0.0, 0.22, h));
  col = mix(col, uZenith, smoothstep(0.18, 0.85, h));
  float s = max(dot(normalize(vDir), uSunDir), 0.0);
  col += uSunColor * (pow(s, 900.0) * 2.2 + pow(s, 28.0) * 0.55 + pow(s, 6.0) * 0.18); // disc + glow + wide warm haze
  col = mix(vec3(dot(col, vec3(0.333))) * 0.85, col, step(0.0, vDir.y)); // below the horizon: dim neutral (ground hides it anyway)
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`

function makeSkyMaterial(): ShaderMaterial {
  return new ShaderMaterial({
    side: BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      uHorizon: { value: new Color('#ffe2b0') },
      uMid: { value: new Color('#f7a85a') },
      uZenith: { value: new Color('#d9825b') },
      uSunDir: { value: SUN_DIRECTION.clone() },
      uSunColor: { value: new Color('#ffb25a') },
    },
    vertexShader: VERT,
    fragmentShader: FRAG,
  })
}

/**
 * Sunrise sky dome in the manner of a Cambodian rice-field morning (orange horizon, warm haze, low sun). It is drawn from code (one shader,
 * no image). The same dome is baked once into a small environment map so the water surface reflects the warm sky.
 * Decorative only: it carries no data and does not change with the simulation.
 */
export function SkyBackdrop() {
  const { gl, scene } = useThree()
  const material = useMemo(makeSkyMaterial, [])
  const geometry = useMemo(() => new SphereGeometry(520, 32, 16), [])

  useEffect(() => {
    const envScene = new Scene()
    envScene.add(new Mesh(new SphereGeometry(50, 32, 16), makeSkyMaterial()))
    const pmrem = new PMREMGenerator(gl)
    const rt = pmrem.fromScene(envScene, 0, 0.1, 100)
    scene.environment = rt.texture
    scene.environmentIntensity = 0.45
    pmrem.dispose()
    envScene.traverse((o) => {
      if (o instanceof Mesh) {
        o.geometry.dispose()
        ;(o.material as ShaderMaterial).dispose()
      }
    })
    return () => {
      scene.environment = null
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
