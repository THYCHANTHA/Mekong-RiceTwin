/** Fixed daylight rig. No shadow maps on purpose: they were not needed for this slice and cost frame time on software renderers. */
export function SceneLighting() {
  return (
    <>
      <hemisphereLight args={['#dff1ff', '#6b5a3a', 1.1]} />
      <directionalLight position={[24, 36, 14]} intensity={2.4} color="#fff6e0" />
      <ambientLight intensity={0.15} />
    </>
  )
}
