import { SUN_DIRECTION } from './SkyBackdrop'

/** Low warm sunrise sun (same direction as the sun in the sky dome) + soft sky/ground fill. No shadow maps: they were not needed and cost frame time. */
export function SceneLighting() {
  const d = SUN_DIRECTION
  return (
    <>
      <hemisphereLight args={['#fff0dc', '#7f9a55', 1.0]} />
      <directionalLight position={[d.x * 80, d.y * 80 + 10, d.z * 80]} intensity={2.3} color="#ffe2bd" />
      <ambientLight intensity={0.12} color="#ffe6cc" />
    </>
  )
}
