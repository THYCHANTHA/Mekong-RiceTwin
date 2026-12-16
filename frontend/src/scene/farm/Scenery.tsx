import { useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import { IcosahedronGeometry, MeshStandardMaterial, Object3D, type InstancedMesh } from 'three'
import { farmerPlacements, farmerPosition, showSeedlingBundles } from '../../viz/scenery'
import { AssetBoundary } from './cc0Assets'
import { Workers } from './Workers'
import type { VisualStage } from '../../viz/stage'
import { farmState } from './farmTestHook'
import { hiddenParts } from '../../viz/profileFlags'

/** Real photo sprites replace the stylized people; the remaining activity geometry is decorative. */

/** Bundles of seedlings lying in the water beside the planters (only while the crop is at the seedling stage). */
function SeedlingBundles({ stage }: { stage: VisualStage }) {
  const show = showSeedlingBundles(stage)
  const geo = useMemo(() => new IcosahedronGeometry(0.28, 1).scale(1, 0.55, 1), [])
  const mat = useMemo(() => new MeshStandardMaterial({ color: '#6fae3f', roughness: 1, flatShading: true }), [])
  const ref = useRef<InstancedMesh>(null)
  const spots = useMemo(() => {
    const people = farmerPlacements()
    return people.map((f) => {
      const p = farmerPosition(f)
      return { x: p.x + 1.1, z: p.z + 0.4 }
    })
  }, [])
  useLayoutEffect(() => {
    const o = new Object3D()
    spots.forEach((s, i) => {
      o.position.set(s.x, 0.12, s.z)
      o.rotation.set(0, i, 0)
      o.updateMatrix()
      ref.current?.setMatrixAt(i, o.matrix)
    })
    if (ref.current) ref.current.instanceMatrix.needsUpdate = true
  }, [spots])
  useEffect(() => {
    farmState().scenery.bundlesVisible = show
  }, [show])
  useEffect(
    () => () => {
      geo.dispose()
      mat.dispose()
    },
    [geo, mat],
  )
  return <instancedMesh ref={ref} name="seedling-bundles" visible={show} args={[geo, mat, spots.length]} frustumCulled={false} raycast={() => null} />
}

/** Everything decorative. */
export function Scenery({ stage, daysToSeasonEnd, bundHeight }: { stage: VisualStage; daysToSeasonEnd: number; bundHeight: number }) {
  return (
    <group name="scenery">
      {!hiddenParts().has('farmers') && (
        <>
          <AssetBoundary name="people" fallback={null}>
            <Workers stage={stage} daysToSeasonEnd={daysToSeasonEnd} bundHeight={bundHeight} />
          </AssetBoundary>
        </>
      )}
      {!hiddenParts().has('farmers') && <SeedlingBundles stage={stage} />}
    </group>
  )
}
