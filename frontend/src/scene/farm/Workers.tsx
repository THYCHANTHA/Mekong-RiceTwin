import { useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import { useFrame, useLoader } from '@react-three/fiber'
import {
  AnimationMixer,
  Box3,
  BufferAttribute,
  Float32BufferAttribute,
  Color,
  CylinderGeometry,
  CatmullRomCurve3,
  DoubleSide,
  Group,
  LatheGeometry,
  Matrix4,
  MeshStandardMaterial,
  Mesh,
  Object3D,
  Quaternion,
  SkinnedMesh,
  SphereGeometry,
  TorusGeometry,
  TubeGeometry,
  Vector2,
  Vector3,
  RepeatWrapping,
  SRGBColorSpace,
  TextureLoader,
  type AnimationAction,
  type AnimationClip,
  type BufferGeometry,
} from 'three'
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { activityFor, farmerPlacements, farmerPosition, poseForActivity, showSheaves, showTractor, type FarmerActivity } from '../../viz/scenery'
import { buildTractorGeometry, OPERATOR_OFFSET_X } from './tractorGeometry'
import { FRINGE_LAYOUT, BUND_WIDTH, PLOT_LAYOUTS } from '../../viz/plots'
import type { VisualStage } from '../../viz/stage'
import { prefersReducedMotion } from '../../a11y/motion'
import { hash01 } from '../../viz/hash'
import { CC0 } from './cc0Assets'
import { farmState } from './farmTestHook'

/*
 * Day 20 (owner's request: people working as in the reference photos). DECORATIVE SCENERY, like the Day 6 farmers they replace: not simulated, not tied to
 * any model output, not a labour estimate. Bodies and animations are CC0 (Quaternius "Universal Animation Library 2": the female mannequin and the male
 * mannequin with five farming/idle/carry clips; public/assets/cc0/SOURCES.md). Clothing is painted in a shader from the skeleton (shirt, trousers, gloves,
 * skin), with checked shirts and hats or a headscarf as in the photos. What they do follows viz/scenery.ts activityFor (transplanting, weeding,
 * inspecting, harvesting).
 */

export const PERSON_CLIP: Record<FarmerActivity, string> = {
  transplanting: 'Farm_PlantSeed',
  weeding: 'Farm_Harvest',
  inspecting: 'Idle_FoldArms_Loop',
  harvesting: 'Farm_Harvest',
}
const CARRY_CLIP = 'Walk_Carry_Loop'

type HatKind = 'bucket' | 'wide' | 'scarf'
export interface PersonLook {
  body: 'woman' | 'man'
  height: number
  skin: string
  shirt: string
  /** Second colour of a checked shirt; null = plain shirt. */
  check: string | null
  trousers: string
  hands: string
  feet: string
  hat: HatKind
  hatColour: string
}

/** The four field workers (same ids, plots and positions as the Day 6 farmers) and the sheaf carrier. Colours after the reference photos. */
const LOOKS: PersonLook[] = [
  { body: 'woman', height: 1.53, skin: '#9c6b48', shirt: '#b0302c', check: '#efe9e0', trousers: '#1d1d22', hands: '#1a1a1e', feet: '#5b4632', hat: 'bucket', hatColour: '#77706a' },
  { body: 'woman', height: 1.55, skin: '#a87650', shirt: '#3c4150', check: null, trousers: '#16161a', hands: '#9c6b48', feet: '#5b4632', hat: 'scarf', hatColour: '#e0a244' },
  { body: 'woman', height: 1.5, skin: '#93633f', shirt: '#6e2238', check: null, trousers: '#1b1b20', hands: '#93633f', feet: '#5b4632', hat: 'wide', hatColour: '#e8e2d6' },
  { body: 'man', height: 1.63, skin: '#8d5f3d', shirt: '#2f3f63', check: '#e6e8ee', trousers: '#2e4a7a', hands: '#8d5f3d', feet: '#5b4632', hat: 'bucket', hatColour: '#2d3542' },
]
const CARRIER_LOOK: PersonLook = { body: 'woman', height: 1.54, skin: '#a0704c', shirt: '#2f8a8c', check: null, trousers: '#384c74', hands: '#a0704c', feet: '#5b4632', hat: 'bucket', hatColour: '#7d5aa6' }

/* ---------- body preparation (once per model file) ---------- */

/** Clothing region of a skeleton joint: 0 skin (head, neck), 1 shirt, 2 trousers, 3 hands, 4 feet. */
export function regionOfBone(name: string): number {
  const n = name.toLowerCase()
  if (n.startsWith('head') || n.startsWith('neck')) return 0
  if (/^(hand|index|middle|pinky|ring|thumb)/.test(n)) return 3
  if (/^(foot|ball)/.test(n)) return 4
  if (/^(thigh|calf|pelvis)/.test(n)) return 2
  return 1
}

function addRegions(mesh: SkinnedMesh) {
  const g = mesh.geometry
  const si = g.getAttribute('skinIndex')
  const sw = g.getAttribute('skinWeight')
  const out = new Float32Array(si.count)
  for (let i = 0; i < si.count; i++) {
    let best = 0
    for (let k = 1; k < 4; k++) if (sw.getComponent(i, k) > sw.getComponent(i, best)) best = k
    out[i] = regionOfBone(mesh.skeleton.bones[si.getComponent(i, best)]?.name ?? '')
  }
  g.setAttribute('aRegion', new BufferAttribute(out, 1))
}

const sameAttributes = (a: BufferGeometry, b: BufferGeometry) =>
  Object.keys(a.attributes).sort().join() === Object.keys(b.attributes).sort().join() && (a.index === null) === (b.index === null)

/** Paints regions onto the body and merges its two primitives (body, joint rings) into one skinned mesh: one draw call per person instead of two. */
function prepareBody(gltf: GLTF): Object3D {
  const root = gltf.scene
  if (root.userData.ricetwinPrepared) return root
  const skinned: SkinnedMesh[] = []
  root.traverse((o) => {
    if ((o as SkinnedMesh).isSkinnedMesh) skinned.push(o as SkinnedMesh)
  })
  skinned.forEach(addRegions)
  const [a, b] = skinned
  if (skinned.length === 2 && a.parent && a.parent === b.parent && a.skeleton === b.skeleton && sameAttributes(a.geometry, b.geometry)) {
    const merged = mergeGeometries([a.geometry, b.geometry])
    if (merged) {
      const body = new SkinnedMesh(merged, a.material)
      body.name = 'person-body'
      body.position.copy(a.position)
      body.quaternion.copy(a.quaternion)
      body.scale.copy(a.scale)
      a.parent.add(body)
      body.bind(a.skeleton, a.bindMatrix)
      a.parent.remove(a)
      b.parent?.remove(b)
    }
  }
  root.userData.ricetwinPrepared = true
  return root
}

/* ---------- clothing ---------- */

function clothingMaterial(look: PersonLook, checksPerModelUnit: number): MeshStandardMaterial {
  const m = new MeshStandardMaterial({ roughness: 0.9, metalness: 0 })
  const u = {
    uSkin: { value: new Color(look.skin) },
    uShirt: { value: new Color(look.shirt) },
    uCheck: { value: new Color(look.check ?? look.shirt) },
    uChecked: { value: look.check ? 1 : 0 },
    uTrousers: { value: new Color(look.trousers) },
    uHands: { value: new Color(look.hands) },
    uFeet: { value: new Color(look.feet) },
    uCheckFreq: { value: checksPerModelUnit },
  }
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, u)
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aRegion;\nvarying float vRegion;\nvarying vec3 vBodyPos;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRegion = aRegion;\nvBodyPos = position;')
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        '#include <common>\nvarying float vRegion;\nvarying vec3 vBodyPos;\nuniform vec3 uSkin; uniform vec3 uShirt; uniform vec3 uCheck; uniform float uChecked; uniform vec3 uTrousers; uniform vec3 uHands; uniform vec3 uFeet; uniform float uCheckFreq;',
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        {
          vec3 shirt = uShirt;
          if (uChecked > 0.5) {
            // gingham: light where neither stripe crosses, mid where one does, the shirt colour where both do
            float a = step(0.5, fract((vBodyPos.x + vBodyPos.z) * uCheckFreq));
            float b = step(0.5, fract(vBodyPos.y * uCheckFreq));
            shirt = mix(uCheck, uShirt, (a + b) * 0.5);
          }
          vec3 c = vRegion < 0.5 ? uSkin : vRegion < 1.5 ? shirt : vRegion < 2.5 ? uTrousers : vRegion < 3.5 ? uHands : uFeet;
          diffuseColor.rgb = c;
        }`,
      )
  }
  m.customProgramCacheKey = () => 'person-clothing-v1'
  return m
}

/* ---------- hats and tools (code-drawn) ---------- */

function hatGeometry(kind: HatKind): BufferGeometry {
  if (kind === 'scarf') return new SphereGeometry(0.115, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.62).translate(0, -0.02, -0.008)
  const brim = kind === 'wide' ? 0.24 : 0.17
  const pts = [new Vector2(0.0, 0.11), new Vector2(0.085, 0.105), new Vector2(0.1, 0.06), new Vector2(0.105, 0.0), new Vector2(brim * 0.75, -0.02), new Vector2(brim, -0.045), new Vector2(brim - 0.004, -0.05)]
  return new LatheGeometry(pts, 18)
}

function sickleGeometry(): BufferGeometry {
  const handle = new CylinderGeometry(0.014, 0.016, 0.13, 6).rotateX(Math.PI / 2).translate(0, 0, 0.0)
  const blade = new TorusGeometry(0.11, 0.009, 4, 12, Math.PI * 1.1).scale(1, 1, 0.35).rotateY(Math.PI / 2).translate(0, 0.1, 0.07)
  const g = mergeGeometries([handle.toNonIndexed(), blade.toNonIndexed()])!
  handle.dispose()
  blade.dispose()
  return g
}

/** A sheaf of cut rice lying along x: ragged straw flaring from a tie in the middle, cut stalk ends on one side and drooping grain heads on the other. */
export function sheafGeometry(): BufferGeometry {
  const pts = [new Vector2(0.0, -0.42), new Vector2(0.075, -0.41), new Vector2(0.09, -0.3), new Vector2(0.055, -0.05), new Vector2(0.04, -0.01), new Vector2(0.04, 0.03), new Vector2(0.06, 0.08), new Vector2(0.12, 0.3), new Vector2(0.15, 0.4), new Vector2(0.09, 0.46), new Vector2(0.0, 0.47)]
  const g = new LatheGeometry(pts, 14).toNonIndexed()
  const pos = g.getAttribute('position')
  const col = new Float32Array(pos.count * 3)
  const stalk = new Color('#d8bf72')
  const tie = new Color('#7a5a24')
  const grain = new Color('#b88a2a')
  const c = new Color()
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i)
    // ragged ends: radial jitter grows towards both ends of the bundle (deterministic)
    const end = Math.min(1, Math.abs(y) / 0.45)
    const j = 1 + 0.35 * end * end * (hash01(Math.round(pos.getX(i) * 997 + pos.getZ(i) * 641 + y * 313), 811) - 0.5)
    pos.setXYZ(i, pos.getX(i) * j, y + 0.03 * end * (hash01(i, 813) - 0.5), pos.getZ(i) * j)
    if (Math.abs(y) < 0.035) c.copy(tie)
    else if (y > 0.25) c.copy(stalk).lerp(grain, Math.min(1, (y - 0.25) / 0.15))
    else c.copy(stalk).multiplyScalar(0.92 + 0.12 * hash01(i, 817))
    col.set([c.r, c.g, c.b], i * 3)
  }
  g.setAttribute('color', new Float32BufferAttribute(col, 3))
  g.computeVertexNormals()
  return g.rotateZ(Math.PI / 2)
}

const HAT_MATERIALS = new Map<string, MeshStandardMaterial>()
function hatMaterial(colour: string): MeshStandardMaterial {
  let m = HAT_MATERIALS.get(colour)
  if (!m) {
    m = new MeshStandardMaterial({ color: colour, roughness: 0.95, side: DoubleSide })
    HAT_MATERIALS.set(colour, m)
  }
  return m
}
const SICKLE_MATERIAL = new MeshStandardMaterial({ color: '#6b6f74', roughness: 0.45, metalness: 0.6 })
export const STRAW_MATERIAL = new MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.95 })

/** Attaches `obj` to `bone` so that it sits at `world` (a matrix in the person's own frame, measured in the rest pose) and then follows the bone. */
function attachAtRest(bone: Object3D, obj: Object3D, world: Matrix4) {
  bone.updateMatrixWorld(true)
  const local = bone.matrixWorld.clone().invert().multiply(world)
  local.decompose(obj.position, obj.quaternion, obj.scale)
  bone.add(obj)
}

/* ---------- one person ---------- */

interface BuiltPerson {
  holder: Group
  root: Object3D
  material: MeshStandardMaterial
  sickle: Object3D | null
  sheaf: Object3D | null
}

function buildPerson(base: Object3D, look: PersonLook, tools: { sickle: boolean; sheaf: boolean }): BuiltPerson {
  const root = cloneSkinned(base)
  const holder = new Group()
  holder.add(root)
  holder.updateMatrixWorld(true)
  const box = new Box3().setFromObject(root)
  const s = look.height / Math.max(1e-6, box.max.y - box.min.y)
  root.scale.multiplyScalar(s)
  root.position.y -= box.min.y * s
  holder.updateMatrixWorld(true)

  const bones = new Map<string, Object3D>()
  root.traverse((o) => {
    if ((o as Object3D & { isBone?: boolean }).isBone) bones.set(o.name, o)
  })
  const at = (name: string) => (bones.get(name) ? bones.get(name)!.getWorldPosition(new Vector3()) : null)
  const toe = at('ball_l')
  const heel = at('foot_l')
  const forward = toe && heel ? new Vector3(toe.x - heel.x, 0, toe.z - heel.z).normalize() : new Vector3(0, 0, 1)
  const side = new Vector3().crossVectors(new Vector3(0, 1, 0), forward).normalize()

  const material = clothingMaterial(look, s / 0.045) // checks about 4.5 cm wide
  root.traverse((o) => {
    if ((o as SkinnedMesh).isSkinnedMesh) {
      const m = o as SkinnedMesh
      m.material = material
      m.castShadow = true
      m.frustumCulled = false
      m.raycast = () => {}
    }
  })

  const head = bones.get('Head')
  const headPos = at('Head')
  if (head && headPos) {
    const hat = new Mesh(hatGeometry(look.hat), hatMaterial(look.hatColour))
    hat.name = 'hat'
    hat.raycast = () => {}
    const y = look.hat === 'scarf' ? look.height - 0.1 : look.height - 0.085
    attachAtRest(head, hat, new Matrix4().compose(new Vector3(headPos.x, y, headPos.z), new Quaternion(), new Vector3(1, 1, 1)))
  }

  let sickle: Object3D | null = null
  const hand = bones.get('hand_r')
  const handPos = at('hand_r')
  if (tools.sickle && hand && handPos) {
    sickle = new Mesh(sickleGeometry(), SICKLE_MATERIAL)
    sickle.name = 'sickle'
    sickle.raycast = () => {}
    // handle along the forward direction (the hand closes around it), centred in the palm
    const q = new Quaternion().setFromUnitVectors(new Vector3(0, 0, 1), forward)
    attachAtRest(hand, sickle, new Matrix4().compose(handPos.clone().addScaledVector(forward, 0.03), q, new Vector3(1, 1, 1)))
  }

  let sheaf: Object3D | null = null
  const chest = bones.get('spine_03')
  const chestPos = at('spine_03')
  if (tools.sheaf && chest && chestPos) {
    sheaf = new Mesh(sheafGeometry(), STRAW_MATERIAL)
    sheaf.name = 'carried-sheaf'
    sheaf.raycast = () => {}
    // carried in front of the chest, lying across the arms
    const q = new Quaternion().setFromUnitVectors(new Vector3(1, 0, 0), side)
    attachAtRest(chest, sheaf, new Matrix4().compose(chestPos.clone().addScaledVector(forward, 0.3).setY(chestPos.y - 0.05), q, new Vector3(1.1, 1.1, 1.1)))
  }
  return { holder, root, material, sickle, sheaf }
}

function usePersonAnimation(person: BuiltPerson, clips: AnimationClip[], clipName: string, phase: number, speed: number) {
  const mixer = useMemo(() => new AnimationMixer(person.root), [person])
  const current = useRef<AnimationAction | null>(null)
  const still = prefersReducedMotion()
  useEffect(() => {
    const clip = clips.find((c) => c.name === clipName)
    if (!clip) return
    const action = mixer.clipAction(clip)
    action.reset()
    action.time = (phase / (Math.PI * 2)) * clip.duration
    action.timeScale = speed
    const prev = current.current
    if (prev && prev !== action) {
      action.crossFadeFrom(prev, still ? 0 : 0.4, false)
    }
    action.play()
    current.current = action
    if (still) mixer.update(prev && prev !== action ? 0.5 : 0) // reduced motion: hold one representative pose, no looping movement
  }, [mixer, clips, clipName, phase, speed, still])
  useEffect(() => () => void mixer.stopAllAction(), [mixer])
  return { mixer, still }
}

function Worker({ base, clips, look, index, activity }: { base: Object3D; clips: AnimationClip[]; look: PersonLook; index: number; activity: FarmerActivity }) {
  const f = useMemo(() => farmerPlacements()[index], [index])
  const pos = farmerPosition(f)
  const person = useMemo(() => buildPerson(base, look, { sickle: true, sheaf: false }), [base, look])
  useEffect(() => () => person.material.dispose(), [person])
  const { mixer, still } = usePersonAnimation(person, clips, PERSON_CLIP[activity], f.phase, 0.9 + 0.2 * ((index * 0.37) % 1))
  useLayoutEffect(() => {
    if (person.sickle) person.sickle.visible = activity === 'harvesting'
  }, [person, activity])
  useFrame((_s, dt) => {
    if (!still) mixer.update(Math.min(dt, 0.1))
  })
  return <primitive object={person.holder} name={f.id} position={[pos.x, 0, pos.z]} rotation={[0, f.rotationY, 0]} />
}

/** Carrier walking along the bund between the field and the fringe with a sheaf in the arms (harvest only). */
const CARRY_PATH = { x0: -13, x1: 17, z: FRINGE_LAYOUT.centreZ - (FRINGE_LAYOUT.depthZ + BUND_WIDTH) / 2, speed: 1.0 }

function Carrier({ base, clips, bundHeight }: { base: Object3D; clips: AnimationClip[]; bundHeight: number }) {
  const person = useMemo(() => buildPerson(base, CARRIER_LOOK, { sickle: false, sheaf: true }), [base])
  useEffect(() => () => person.material.dispose(), [person])
  const { mixer, still } = usePersonAnimation(person, clips, CARRY_CLIP, 0, 1)
  const t = useRef(0)
  useFrame((_s, dt) => {
    if (still) {
      person.holder.position.set(CARRY_PATH.x0 + 6, bundHeight, CARRY_PATH.z)
      person.holder.rotation.y = Math.PI / 2
      return
    }
    const d = Math.min(dt, 0.1)
    mixer.update(d)
    t.current += d * CARRY_PATH.speed
    const len = CARRY_PATH.x1 - CARRY_PATH.x0
    const u = t.current % (2 * len)
    const goingEast = u < len
    person.holder.position.set(goingEast ? CARRY_PATH.x0 + u : CARRY_PATH.x1 - (u - len), Math.max(bundHeight, 0.02), CARRY_PATH.z)
    person.holder.rotation.y = goingEast ? Math.PI / 2 : -Math.PI / 2
  })
  return <primitive object={person.holder} name="carrier-1" />
}

/** Cut sheaves lying on the bunds next to the harvesters, and a stack where the carrier starts. One instanced mesh. */
export function sheafPlacements(): Array<{ x: number; z: number; rotY: number; y: number }> {
  const out: Array<{ x: number; z: number; rotY: number; y: number }> = []
  farmerPlacements().forEach((f, i) => {
    const p = farmerPosition(f)
    const plot = PLOT_LAYOUTS.find((q) => q.id === f.plotId)!
    const edge = p.z > plot.centreZ ? plot.centreZ + plot.depthZ / 2 + BUND_WIDTH / 2 : plot.centreZ - plot.depthZ / 2 - BUND_WIDTH / 2
    for (let k = 0; k < 4; k++) out.push({ x: p.x - 1.2 + k * 0.8, z: edge, rotY: 0.3 * Math.sin(i * 3 + k), y: 0 })
  })
  for (let k = 0; k < 7; k++) out.push({ x: CARRY_PATH.x0 - 1.5 + (k % 4) * 0.25, z: CARRY_PATH.z + (k < 4 ? -0.2 : 0.2), rotY: Math.PI / 2, y: k < 4 ? 0 : 0.17 })
  return out
}

function Sheaves({ visible, bundHeight }: { visible: boolean; bundHeight: number }) {
  const places = useMemo(sheafPlacements, [])
  const geometry = useMemo(sheafGeometry, [])
  const ref = useRef<import('three').InstancedMesh>(null)
  useLayoutEffect(() => {
    const m = ref.current
    if (!m) return
    const o = new Object3D()
    places.forEach((p, i) => {
      o.position.set(p.x, Math.max(bundHeight, 0.02) + 0.09 + p.y, p.z)
      o.rotation.set(0, p.rotY, 0)
      o.updateMatrix()
      m.setMatrixAt(i, o.matrix)
    })
    m.instanceMatrix.needsUpdate = true
    m.computeBoundingSphere()
  }, [places, bundHeight])
  useEffect(() => () => geometry.dispose(), [geometry])
  return <instancedMesh ref={ref} name="sheaves" visible={visible} args={[geometry, STRAW_MATERIAL, places.length]} castShadow raycast={() => null} />
}

/* ---------- hand tractor puddling a neighbouring field (seedling stage) ---------- */

const OPERATOR_LOOK: PersonLook = { body: 'man', height: 1.62, skin: '#8a5c3b', shirt: '#5b4a3a', check: '#d9cbb3', trousers: '#2d6f8f', hands: '#8a5c3b', feet: '#4a3a2a', hat: 'bucket', hatColour: '#24324a' }
/** The puddled field: foreground of the farm, outside the cleared rectangle, in view from the default camera. */
export const TRACTOR_FIELD = { x0: -20, x1: 12, z: 20, depth: 9 }

function TractorField() {
  const [mud, mudNormal] = useLoader(TextureLoader, [CC0.mudGrey, CC0.mudNormal])
  mud.wrapS = mud.wrapT = RepeatWrapping
  mud.repeat.set(4, 2)
  mud.colorSpace = SRGBColorSpace
  mud.needsUpdate = true
  mudNormal.wrapS = mudNormal.wrapT = RepeatWrapping
  mudNormal.repeat.copy(mud.repeat)
  mudNormal.needsUpdate = true
  const w = TRACTOR_FIELD.x1 - TRACTOR_FIELD.x0 + 4
  const cx = (TRACTOR_FIELD.x0 + TRACTOR_FIELD.x1) / 2
  return (
    <group name="tractor-field">
      <mesh position={[cx, 0.004, TRACTOR_FIELD.z]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow raycast={() => null}>
        <planeGeometry args={[w, TRACTOR_FIELD.depth]} />
        <meshStandardMaterial map={mud} normalMap={mudNormal} color="#a99a82" roughness={0.82} />
      </mesh>
      <mesh position={[cx, 0.03, TRACTOR_FIELD.z]} rotation={[-Math.PI / 2, 0, 0]} raycast={() => null}>
        <planeGeometry args={[w * 0.94, TRACTOR_FIELD.depth * 0.82]} />
        <meshStandardMaterial color="#718896" transparent opacity={0.46} roughness={0.055} metalness={0.18} envMapIntensity={1.4} depthWrite={false} />
      </mesh>
      {[-1.4, -0.5, 0.5, 1.4].map((offset, i) => (
        <mesh key={i} position={[cx - 10 + i * 6.2, 0.045, TRACTOR_FIELD.z + offset]} rotation={[-Math.PI / 2, 0, 0.08]} raycast={() => null}>
          <planeGeometry args={[5.8, 0.055]} />
          <meshStandardMaterial color="#4d4f35" transparent opacity={0.48} roughness={1} />
        </mesh>
      ))}
    </group>
  )
}

function TractorWithOperator({ base, clips }: { base: Object3D; clips: AnimationClip[] }) {
  const geometry = useMemo(buildTractorGeometry, [])
  const material = useMemo(() => new MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0.2 }), [])
  useEffect(
    () => () => {
      geometry.dispose()
      material.dispose()
    },
    [geometry, material],
  )
  const operator = useMemo(() => buildPerson(base, OPERATOR_LOOK, { sickle: false, sheaf: false }), [base])
  useEffect(() => () => operator.material.dispose(), [operator])
  const { mixer, still } = usePersonAnimation(operator, clips, CARRY_CLIP, 1.3, 0.8)
  const rig = useRef<Group>(null)
  const t = useRef(0)
  useFrame((_s, dt) => {
    const g = rig.current
    if (!g) return
    const len = TRACTOR_FIELD.x1 - TRACTOR_FIELD.x0
    if (!still) {
      const d = Math.min(dt, 0.1)
      mixer.update(d)
      t.current += d * 0.75 // walking pace behind a puddling tractor
    }
    const u = (t.current + 6) % (2 * len)
    const east = u < len
    g.position.set(east ? TRACTOR_FIELD.x0 + u : TRACTOR_FIELD.x1 - (u - len), 0, TRACTOR_FIELD.z + (east ? -1.2 : 1.2))
    g.rotation.y = east ? 0 : Math.PI
  })
  return (
    <group ref={rig} name="hand-tractor">
      <mesh geometry={geometry} material={material} castShadow raycast={() => null} />
      <primitive object={operator.holder} position={[OPERATOR_OFFSET_X, 0, 0]} rotation={[0, Math.PI / 2, 0]} />
    </group>
  )
}

function Buffalo({ offset }: { offset: number }) {
  const legs = useMemo(() => Array.from({ length: 4 }, () => new Group()), [])
  const hornMaterial = useMemo(() => new MeshStandardMaterial({ color: '#b8aa8a', roughness: 0.9 }), [])
  const hornGeometries = useMemo(
    () =>
      [-1, 1].map(
        (side) =>
          new TubeGeometry(
            new CatmullRomCurve3([
              new Vector3(0.76, 1.28, side * 0.21),
              new Vector3(0.98, 1.45, side * 0.34),
              new Vector3(0.96, 1.72, side * 0.48),
            ]),
            12,
            0.065,
            6,
            false,
          ),
      ),
    [],
  )
  const legMaterial = useMemo(() => new MeshStandardMaterial({ color: '#282727', roughness: 1 }), [])
  const hideMaterial = useMemo(() => new MeshStandardMaterial({ color: '#343333', roughness: 0.92 }), [])
  useFrame(({ clock }) => {
    if (prefersReducedMotion()) return
    const t = clock.elapsedTime * 2.2 + offset
    legs.forEach((leg, i) => {
      leg.rotation.z = Math.sin(t + (i % 2) * Math.PI) * 0.12
    })
  })
  useEffect(() => () => {
    hornMaterial.dispose()
    legMaterial.dispose()
    hideMaterial.dispose()
    hornGeometries.forEach((g) => g.dispose())
  }, [hornMaterial, legMaterial, hideMaterial, hornGeometries])
  return (
    <group position={[0, 0, offset]}>
      <mesh position={[0, 1.05, 0]} scale={[1.18, 0.72, 0.54]} material={hideMaterial} castShadow raycast={() => null}>
        <sphereGeometry args={[1, 16, 12]} />
      </mesh>
      <mesh position={[-0.48, 1.35, 0]} scale={[0.52, 0.55, 0.57]} material={hideMaterial} castShadow raycast={() => null}>
        <sphereGeometry args={[1, 14, 10]} />
      </mesh>
      <mesh position={[0.78, 0.91, 0]} rotation={[0, 0, -0.25]} scale={[0.46, 0.45, 0.35]} material={hideMaterial} castShadow raycast={() => null}>
        <sphereGeometry args={[1, 14, 10]} />
      </mesh>
      <mesh position={[1.03, 0.78, 0]} rotation={[0, 0, -0.22]} scale={[0.32, 0.19, 0.25]} material={hideMaterial} raycast={() => null}>
        <sphereGeometry args={[1, 12, 8]} />
      </mesh>
      {hornGeometries.map((geometry, i) => <mesh key={i} geometry={geometry} material={hornMaterial} castShadow raycast={() => null} />)}
      {[-1, 1].map((side) => (
        <mesh key={side} position={[1.18, 0.69, side * 0.15]} scale={[0.12, 0.065, 0.09]} material={legMaterial} raycast={() => null}>
          <sphereGeometry args={[1, 8, 6]} />
        </mesh>
      ))}
      {legs.map((_, i) => (
        <group key={i} ref={(node) => { if (node) legs[i] = node }} position={[i < 2 ? 0.58 : -0.7, 0.8, i % 2 === 0 ? -0.31 : 0.31]}>
          <mesh position={[0, -0.34, 0]} material={legMaterial} castShadow raycast={() => null}>
            <cylinderGeometry args={[0.105, 0.075, 0.72, 8]} />
          </mesh>
          <mesh position={[0.025, -0.69, 0]} scale={[0.16, 0.1, 0.12]} material={hideMaterial} raycast={() => null}>
            <sphereGeometry args={[1, 8, 6]} />
          </mesh>
        </group>
      ))}
    </group>
  )
}

/** Small code-drawn water-buffalo team and wooden plough; decorative only. */
function BuffaloPlough({ base, clips }: { base: Object3D; clips: AnimationClip[] }) {
  const operator = useMemo(() => buildPerson(base, OPERATOR_LOOK, { sickle: false, sheaf: false }), [base])
  useEffect(() => () => operator.material.dispose(), [operator])
  const { mixer, still } = usePersonAnimation(operator, clips, CARRY_CLIP, 0.7, 0.65)
  const rig = useRef<Group>(null)
  const t = useRef(0)
  const darkWood = useMemo(() => new MeshStandardMaterial({ color: '#533a28', roughness: 0.95 }), [])
  const rope = useMemo(() => new MeshStandardMaterial({ color: '#ad9870', roughness: 1 }), [])
  const water = useMemo(() => new MeshStandardMaterial({ color: '#756e5d', transparent: true, opacity: 0.62, roughness: 0.2 }), [])
  useEffect(() => () => { darkWood.dispose(); rope.dispose(); water.dispose() }, [darkWood, rope, water])
  useFrame((_state, dt) => {
    if (!rig.current) return
    if (!still) {
      const step = Math.min(dt, 0.1)
      mixer.update(step)
      t.current += step * 0.28
    }
    const length = 17
    const u = (t.current + 3) % (length * 2)
    const east = u < length
    rig.current.position.set(east ? -17 + u : 0 - (u - length), 0, -14)
    rig.current.rotation.y = east ? 0 : Math.PI
  })
  return (
    <group ref={rig} name="buffalo-plough">
      <mesh position={[-8.5, 0.025, 0]} rotation={[-Math.PI / 2, 0, 0]} material={water} raycast={() => null}>
        <planeGeometry args={[21, 7]} />
      </mesh>
      <mesh position={[-0.15, 1.55, 0]} rotation={[Math.PI / 2, 0, 0]} material={darkWood} castShadow raycast={() => null}>
        <cylinderGeometry args={[0.07, 0.07, 1.65, 8]} />
      </mesh>
      <Buffalo offset={-0.58} />
      <Buffalo offset={0.58} />
      <mesh position={[-2.2, 0.92, 0]} rotation={[0, 0, -0.22]} material={darkWood} castShadow raycast={() => null}>
        <cylinderGeometry args={[0.045, 0.055, 3.4, 7]} />
      </mesh>
      <mesh position={[-3.55, 0.45, 0]} rotation={[0, 0, -0.18]} material={darkWood} castShadow raycast={() => null}>
        <coneGeometry args={[0.35, 1.1, 5]} />
      </mesh>
      <mesh position={[-1.85, 0.84, 0]} rotation={[0, 0, 0.05]} material={rope} raycast={() => null}>
        <cylinderGeometry args={[0.018, 0.018, 1.55, 5]} />
      </mesh>
      <primitive object={operator.holder} position={[-4.5, 0, 0]} rotation={[0, Math.PI / 2, 0]} />
    </group>
  )
}

function CombineHarvester({ visible }: { visible: boolean }) {
  const rig = useRef<Group>(null)
  const reel = useRef<Mesh>(null)
  const green = useMemo(() => new MeshStandardMaterial({ color: '#71883c', roughness: 0.82 }), [])
  const dark = useMemo(() => new MeshStandardMaterial({ color: '#2f312b', roughness: 0.95 }), [])
  const glass = useMemo(() => new MeshStandardMaterial({ color: '#708d91', roughness: 0.25, metalness: 0.1, transparent: true, opacity: 0.78 }), [])
  const header = useMemo(() => new MeshStandardMaterial({ color: '#ba9b43', roughness: 0.9 }), [])
  useEffect(() => () => { green.dispose(); dark.dispose(); glass.dispose(); header.dispose() }, [green, dark, glass, header])
  useFrame(({ clock }) => {
    if (!prefersReducedMotion() && reel.current) reel.current.rotation.x = clock.elapsedTime * 0.9
    if (rig.current) {
      const x = prefersReducedMotion() ? 0 : Math.sin(clock.elapsedTime * 0.04) * 6
      rig.current.position.x = x
    }
  })
  return (
    <group ref={rig} name="harvest-combine" visible={visible} position={[-8, 0, -14]}>
      <mesh position={[-0.25, 1.38, 0]} material={green} castShadow raycast={() => null}>
        <boxGeometry args={[2.8, 1.25, 1.65]} />
      </mesh>
      <mesh position={[-0.6, 2.08, 0.28]} material={green} castShadow raycast={() => null}>
        <boxGeometry args={[1.45, 0.32, 1.35]} />
      </mesh>
      <mesh position={[-0.85, 2.2, -0.51]} material={glass} castShadow raycast={() => null}>
        <boxGeometry args={[0.85, 0.95, 0.04]} />
      </mesh>
      <mesh position={[-0.85, 2.2, 0.51]} material={glass} castShadow raycast={() => null}>
        <boxGeometry args={[0.85, 0.95, 0.04]} />
      </mesh>
      {[-1, 1].map((side) => (
        <mesh key={side} position={[-0.1, 0.42, side * 0.91]} rotation={[Math.PI / 2, 0, 0]} material={dark} castShadow raycast={() => null}>
          <cylinderGeometry args={[0.48, 0.48, 0.28, 12]} />
        </mesh>
      ))}
      <mesh position={[1.55, 0.66, 0]} material={header} castShadow raycast={() => null}>
        <boxGeometry args={[0.2, 0.22, 3.25]} />
      </mesh>
      <mesh ref={reel} position={[1.68, 0.91, 0]} rotation={[Math.PI / 2, 0, 0]} material={dark} castShadow raycast={() => null}>
        <cylinderGeometry args={[0.62, 0.62, 3.35, 10, 1, true]} />
      </mesh>
      <mesh position={[1.75, 0.25, 0]} material={header} raycast={() => null}>
        <boxGeometry args={[0.12, 0.1, 3.45]} />
      </mesh>
    </group>
  )
}

/** Animated decorative field workers and equipment operators. */
export function Workers({ stage, daysToSeasonEnd, bundHeight }: { stage: VisualStage; daysToSeasonEnd: number; bundHeight: number }) {
  const [woman, man] = useLoader(GLTFLoader, [CC0.personWoman, CC0.personManWithClips])
  const bases = useMemo(() => ({ woman: prepareBody(woman), man: prepareBody(man) }), [woman, man])
  const clips = man.animations
  const activity = activityFor(stage, daysToSeasonEnd)
  const sheaves = showSheaves(activity)
  const tractor = showTractor(stage)
  useEffect(() => {
    farmState().scenery.tractorVisible = tractor
    farmState().scenery.buffaloVisible = tractor
    farmState().scenery.harvesterVisible = sheaves
  }, [tractor, sheaves])
  useEffect(() => {
    const s = farmState().scenery
    s.farmers = LOOKS.length
    s.peopleModel = 'cc0'
    farmState().assets.people = 'cc0'
    s.farmerActivity = activity
    s.farmerPose = poseForActivity(activity)
    s.sheavesVisible = sheaves
    s.carriersVisible = sheaves ? 1 : 0
    s.tractorOperatorVisible = tractor
    s.buffaloOperatorVisible = tractor
  }, [activity, sheaves, tractor])
  return (
    <group name="workers">
      {LOOKS.map((look, i) => (
        <Worker key={i} base={bases[look.body]} clips={clips} look={look} index={i} activity={activity} />
      ))}
      {sheaves && <Carrier base={bases.woman} clips={clips} bundHeight={bundHeight} />}
      <Sheaves visible={sheaves} bundHeight={bundHeight} />
      {tractor && <TractorField />}
      {tractor && <TractorWithOperator base={bases.man} clips={clips} />}
      {tractor && <BuffaloPlough base={bases.man} clips={clips} />}
      <CombineHarvester visible={sheaves} />
    </group>
  )
}

export { CARRY_PATH }
