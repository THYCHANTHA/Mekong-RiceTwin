import { useEffect } from 'react'
import { SUN_DIRECTION } from './SkyBackdrop'
import { farmState } from './farmTestHook'

/** Shadow camera half-size (m): covers the six plots and the decorative fringe along the south bank. */
const SHADOW_EXTENT = 30

/**
 * Low warm sunrise sun (same direction as the sun in the sky dome) + soft sky/ground fill.
 * Day 14: on hardware renderers the sun casts shadows (rice hills and bunds onto the soil and water); on software renderers shadows stay off (cost).
 */
export function SceneLighting({ shadows = false }: { shadows?: boolean }) {
  const d = SUN_DIRECTION
  useEffect(() => {
    farmState().shadows = shadows
  }, [shadows])
  return (
    <>
      {/* With shadow maps the low sun shades most of the field; a stronger sky fill keeps shaded rice readable (shadows stay as contact cues). */}
      <hemisphereLight args={['#fff0dc', '#7f9a55', shadows ? 1.45 : 1.0]} />
      <directionalLight
        position={[d.x * 80, d.y * 80 + 10, d.z * 80]}
        intensity={2.3}
        color="#ffe2bd"
        castShadow={shadows}
        shadow-mapSize={[2048, 2048]}
        shadow-camera-left={-SHADOW_EXTENT}
        shadow-camera-right={SHADOW_EXTENT}
        shadow-camera-top={SHADOW_EXTENT}
        shadow-camera-bottom={-SHADOW_EXTENT}
        shadow-camera-near={1}
        shadow-camera-far={220}
        shadow-bias={-0.0004}
        shadow-normalBias={0.03}
      />
      <ambientLight intensity={shadows ? 0.22 : 0.12} color="#ffe6cc" />
    </>
  )
}
