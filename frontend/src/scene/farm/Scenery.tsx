import { useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { Color, CylinderGeometry, DoubleSide, IcosahedronGeometry, MeshStandardMaterial, Object3D, type Group, type InstancedMesh } from 'three'
import { hash01 } from '../../viz/hash'
import { BEND_RADIANS, activityFor, farmerPlacements, farmerPosition, hutPlacements, palmPlacements, poseForActivity, showSeedlingBundles, treePlacements, type FarmerActivity, type FarmerPlacement } from '../../viz/scenery'
import { AssetBoundary } from './cc0Assets'
import { Workers } from './Workers'
import type { VisualStage } from '../../viz/stage'
import { farmState } from './farmTestHook'
import { buildPalmCrown, buildTreeCrown } from './sceneryGeometry'
import { hiddenParts } from '../../viz/profileFlags'
import { prefersReducedMotion } from '../../a11y/motion'

/**
 * DECORATIVE SCENERY ONLY. People, palms, trees and houses make the scene feel like a Cambodian paddy landscape. They are generated in code
 * (no third-party asset), are not driven by simulation values (except that the planters' pose follows the visual stage), and are not counted
 * as labour or any other model quantity.
 */

function SugarPalms() {
  const places = useMemo(palmPlacements, [])
  const trunkGeo = useMemo(() => new CylinderGeometry(0.17, 0.27, 1, 8, 1).translate(0, 0.5, 0), [])
  const crownGeo = useMemo(buildPalmCrown, [])
  const trunkMat = useMemo(() => new MeshStandardMaterial({ color: '#5a4630', roughness: 1 }), [])
  const crownMat = useMemo(() => new MeshStandardMaterial({ vertexColors: true, side: DoubleSide, roughness: 0.9 }), [])
  const trunk = useRef<InstancedMesh>(null)
  const crown = useRef<InstancedMesh>(null)
  useLayoutEffect(() => {
    const o = new Object3D()
    places.forEach((p, i) => {
      o.position.set(p.x, 0, p.z)
      o.rotation.set(p.lean, hash01(i, 7) * 6.28, 0)
      o.scale.set(1, p.height, 1)
      o.updateMatrix()
      trunk.current?.setMatrixAt(i, o.matrix)
      o.position.set(p.x + Math.sin(p.lean) * p.height, p.height * Math.cos(p.lean), p.z)
      o.rotation.set(0, hash01(i, 9) * 6.28, 0)
      o.scale.setScalar(0.9 + hash01(i, 11) * 0.5)
      o.updateMatrix()
      crown.current?.setMatrixAt(i, o.matrix)
    })
    for (const m of [trunk.current, crown.current]) if (m) m.instanceMatrix.needsUpdate = true
    farmState().scenery.palms = places.length
  }, [places])
  useEffect(
    () => () => {
      trunkGeo.dispose()
      crownGeo.dispose()
      trunkMat.dispose()
      crownMat.dispose()
    },
    [trunkGeo, crownGeo, trunkMat, crownMat],
  )
  return (
    <group name="sugar-palms">
      <instancedMesh ref={trunk} args={[trunkGeo, trunkMat, places.length]} frustumCulled={false} raycast={() => null} />
      <instancedMesh ref={crown} args={[crownGeo, crownMat, places.length]} frustumCulled={false} raycast={() => null} />
    </group>
  )
}

function TreeLine() {
  const places = useMemo(treePlacements, [])
  const geo = useMemo(buildTreeCrown, [])
  const mat = useMemo(() => new MeshStandardMaterial({ vertexColors: true, roughness: 1 }), [])
  const ref = useRef<InstancedMesh>(null)
  useLayoutEffect(() => {
    const o = new Object3D()
    places.forEach((p, i) => {
      o.position.set(p.x, p.height * 0.5, p.z)
      o.rotation.set(0, hash01(i, 207) * 6.28, 0)
      o.scale.set(p.radius, p.height * 0.62, p.radius)
      o.updateMatrix()
      ref.current?.setMatrixAt(i, o.matrix)
      // natural variation between trees (decorative): some greener, some darker
      const b = 0.8 + 0.35 * hash01(i, 209)
      ref.current?.setColorAt(i, new Color(b * (0.95 + 0.1 * hash01(i, 211)), b, b * 0.9))
    })
    if (ref.current) ref.current.instanceMatrix.needsUpdate = true
    if (ref.current?.instanceColor) ref.current.instanceColor.needsUpdate = true
    farmState().scenery.trees = places.length
  }, [places])
  useEffect(
    () => () => {
      geo.dispose()
      mat.dispose()
    },
    [geo, mat],
  )
  return <instancedMesh ref={ref} name="tree-line" args={[geo, mat, places.length]} frustumCulled={false} raycast={() => null} />
}

/** A stilt house: posts, floor, walls and a pyramid roof (about 2 x 2.6 m footprint at scale 1). */
function Hut({ x, z, rotationY, scale }: { x: number; z: number; rotationY: number; scale: number }) {
  return (
    <group position={[x, 0, z]} rotation={[0, rotationY, 0]} scale={scale}>
      <mesh position={[0, 0.9, 0]} raycast={() => null}>
        <boxGeometry args={[2.6, 1.8, 2.2]} />
        <meshStandardMaterial color="#6b5238" roughness={1} />
      </mesh>
      <mesh position={[0, 2.55, 0]} rotation={[0, Math.PI / 4, 0]} raycast={() => null}>
        <coneGeometry args={[2.2, 1.3, 4]} />
        <meshStandardMaterial color="#8a5a35" roughness={1} />
      </mesh>
      <mesh position={[0, 0.25, 0]} raycast={() => null}>
        <boxGeometry args={[2.3, 0.5, 1.9]} />
        <meshStandardMaterial color="#3e2f20" roughness={1} />
      </mesh>
    </group>
  )
}

function Huts() {
  const places = useMemo(hutPlacements, [])
  useEffect(() => {
    farmState().scenery.huts = places.length
  }, [places])
  return (
    <group name="huts">
      {places.map((h, i) => (
        <Hut key={i} {...h} />
      ))}
    </group>
  )
}

const MAT_SKIN = new MeshStandardMaterial({ color: '#a97c58', roughness: 0.9 })
const MAT_TROUSERS = new MeshStandardMaterial({ color: '#35364a', roughness: 1 })
const MAT_HAT = new MeshStandardMaterial({ color: '#d9a441', roughness: 0.8, side: DoubleSide })

/** A low-poly farmer in a conical hat (Days 6-19; since Day 20 the fallback while the CC0 people load). Bends for field work; sways gently. Scenery, not data. */
function Farmer({ f, activity }: { f: FarmerPlacement; activity: FarmerActivity }) {
  const pivot = useRef<Group>(null)
  const armL = useRef<Group>(null)
  const armR = useRef<Group>(null)
  const pos = farmerPosition(f)
  const shirt = useMemo(() => new MeshStandardMaterial({ color: f.shirt, roughness: 0.9 }), [f.shirt])
  useEffect(() => () => shirt.dispose(), [shirt])
  const target = BEND_RADIANS[poseForActivity(activity)]
  const bend = useRef(target)
  useFrame(({ clock }, dt) => {
    const t = clock.elapsedTime + f.phase
    bend.current += (target - bend.current) * (1 - Math.exp(-3 * Math.min(dt, 0.1)))
    const working = bend.current > 0.5
    const idle = prefersReducedMotion() ? 0 : 1 // the pose follows the stage; the idle swing is decorative motion
    if (pivot.current) pivot.current.rotation.x = bend.current + idle * Math.sin(t * (working ? 1.6 : 0.7)) * (working ? 0.07 : 0.02)
    if (armL.current) armL.current.rotation.x = idle * Math.sin(t * 1.6) * (working ? 0.35 : 0.1)
    if (armR.current) armR.current.rotation.x = -idle * Math.sin(t * 1.6) * (working ? 0.35 : 0.1)
  })
  return (
    <group name={f.id} position={[pos.x, 0, pos.z]} rotation={[0, f.rotationY, 0]}>
      {[-0.1, 0.1].map((x) => (
        <mesh key={x} position={[x, 0.38, 0]} material={MAT_TROUSERS} raycast={() => null}>
          <cylinderGeometry args={[0.065, 0.055, 0.76, 6]} />
        </mesh>
      ))}
      <group ref={pivot} position={[0, 0.78, 0]}>
        <mesh position={[0, 0.28, 0]} material={shirt} raycast={() => null}>
          <cylinderGeometry args={[0.13, 0.15, 0.56, 8]} />
        </mesh>
        <mesh position={[0, 0.68, 0]} material={MAT_SKIN} raycast={() => null}>
          <sphereGeometry args={[0.1, 8, 6]} />
        </mesh>
        <mesh position={[0, 0.8, 0]} material={MAT_HAT} raycast={() => null}>
          <coneGeometry args={[0.36, 0.17, 10]} />
        </mesh>
        {[-1, 1].map((s) => (
          <group key={s} ref={s < 0 ? armL : armR} position={[s * 0.19, 0.5, 0]}>
            <mesh position={[0, -0.25, 0]} material={shirt} raycast={() => null}>
              <cylinderGeometry args={[0.04, 0.035, 0.5, 6]} />
            </mesh>
          </group>
        ))}
      </group>
    </group>
  )
}

function Farmers({ activity }: { activity: FarmerActivity }) {
  const people = useMemo(farmerPlacements, [])
  useEffect(() => {
    const s = farmState().scenery
    s.farmers = people.length
    s.farmerActivity = activity
    s.farmerPose = poseForActivity(activity)
    s.sheavesVisible = false
    s.carriersVisible = 0
    s.tractorVisible = false
    s.peopleModel = 'procedural'
    farmState().assets.people = 'fallback'
  }, [people, activity])
  return (
    <group name="farmers">
      {people.map((f) => (
        <Farmer key={f.id} f={f} activity={activity} />
      ))}
    </group>
  )
}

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
  const activity = activityFor(stage, daysToSeasonEnd)
  return (
    <group name="scenery">
      {!hiddenParts().has('palms') && <SugarPalms />}
      {!hiddenParts().has('trees') && <TreeLine />}
      {!hiddenParts().has('huts') && <Huts />}
      {!hiddenParts().has('farmers') && (
        <AssetBoundary name="people" fallback={<Farmers activity={activity} />}>
          <Workers stage={stage} daysToSeasonEnd={daysToSeasonEnd} bundHeight={bundHeight} />
        </AssetBoundary>
      )}
      {!hiddenParts().has('farmers') && <SeedlingBundles stage={stage} />}
    </group>
  )
}
