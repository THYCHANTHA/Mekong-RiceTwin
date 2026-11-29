/**
 * DECORATIVE SCENERY placement (people, palms, trees, huts). None of it is simulated or data-driven: it only makes the scene feel like a
 * Cambodian paddy landscape. Positions are deterministic (hash, no Math.random) and kept clear of the field and canals. Scene units: metres.
 */
import { hash01 } from './hash'
import { PLOT_LAYOUTS } from './plots'
import type { VisualStage } from './stage'

/** Nothing decorative may stand inside this rectangle around the field (field 38.4 x 17.8 m + canals + a walking margin). */
export const CLEAR_X = 32
export const CLEAR_Z = 17

export interface PalmPlacement {
  x: number
  z: number
  height: number
  lean: number
}

export const PALM_COUNT = 56

/** Sugar palms scattered on the horizon band (a few nearer the field edges), the signature of the Cambodian rice landscape. */
export function palmPlacements(): PalmPlacement[] {
  const out: PalmPlacement[] = []
  for (let i = 0; out.length < PALM_COUNT && i < 4000; i++) {
    const a = hash01(i, 101) * Math.PI * 2
    const near = hash01(i, 102) < 0.18
    const r = near ? 38 + hash01(i, 103) * 22 : 70 + hash01(i, 104) * 90
    const x = Math.cos(a) * r * 1.35 // wider than deep: the field is wider than it is long
    const z = Math.sin(a) * r
    if (Math.abs(x) < CLEAR_X && Math.abs(z) < CLEAR_Z) continue
    out.push({ x, z, height: 11 + hash01(i, 105) * 7, lean: (hash01(i, 106) - 0.5) * 0.12 })
  }
  return out
}

export interface TreePlacement {
  x: number
  z: number
  radius: number
  height: number
}

export const TREE_COUNT = 150

/** A low, dark tree-line (mango/tamarind/bamboo clumps) along the far horizon: silhouette only. */
export function treePlacements(): TreePlacement[] {
  const out: TreePlacement[] = []
  for (let i = 0; i < TREE_COUNT; i++) {
    const a = hash01(i, 201) * Math.PI * 2
    const r = 105 + hash01(i, 202) * 90
    out.push({ x: Math.cos(a) * r * 1.35, z: Math.sin(a) * r, radius: 3 + hash01(i, 203) * 4, height: 3 + hash01(i, 204) * 4 })
  }
  return out
}

export interface HutPlacement {
  x: number
  z: number
  rotationY: number
  scale: number
}

/** Three wooden stilt houses with pyramid roofs, outside the cleared rectangle. */
export function hutPlacements(): HutPlacement[] {
  return [
    { x: -44, z: -30, rotationY: 0.35, scale: 1.0 },
    { x: 46, z: 34, rotationY: -0.5, scale: 1.15 },
    { x: -38, z: 40, rotationY: 0.9, scale: 0.9 },
  ]
}

export type FarmerPose = 'bending' | 'upright'
export interface FarmerPlacement {
  id: string
  plotId: string
  /** Offset from the plot centre (m). */
  dx: number
  dz: number
  rotationY: number
  shirt: string
  /** Pose is only a function of the visual stage: bending to plant/weed while the crop is young, upright later. */
  phase: number
}

const FARMER_SPECS: Array<Omit<FarmerPlacement, 'rotationY' | 'phase'>> = [
  { id: 'farmer-1', plotId: 'P4', dx: -2.4, dz: 1.2, shirt: '#2f5fb3' },
  { id: 'farmer-2', plotId: 'P2', dx: 1.8, dz: -0.6, shirt: '#8a5a3a' },
  { id: 'farmer-3', plotId: 'P5', dx: 0.6, dz: -1.9, shirt: '#3b8a5b' },
  { id: 'farmer-4', plotId: 'P6', dx: -3.2, dz: 1.8, shirt: '#b34a3a' },
]

/** People standing in the paddies. They are scenery: not tied to any model output and not counted as workers or labour. */
export function farmerPlacements(): FarmerPlacement[] {
  return FARMER_SPECS.map((f, i) => ({ ...f, rotationY: hash01(i, 301) * Math.PI * 2, phase: hash01(i, 302) * Math.PI * 2 }))
}

/** Absolute scene position of a farmer. */
export function farmerPosition(f: FarmerPlacement): { x: number; z: number } {
  const plot = PLOT_LAYOUTS.find((p) => p.id === f.plotId)
  if (!plot) throw new Error(`unknown plot ${f.plotId}`)
  return { x: plot.centreX + f.dx, z: plot.centreZ + f.dz }
}

/**
 * Day 20 (owner's request: people working as in a real season): what the decorative workers do on the selected day. Transplanting while the crop is a
 * seedling, weeding at tillering, walking the field and inspecting from flowering, and cutting the rice with sickles in the last
 * HARVEST_WINDOW_DAYS days of the simulated season. A drawing convention, NOT a model output, labour estimate or recommended calendar.
 */
export type FarmerActivity = 'transplanting' | 'weeding' | 'inspecting' | 'harvesting'
export const HARVEST_WINDOW_DAYS = 10

export function activityFor(stage: VisualStage, daysToSeasonEnd: number): FarmerActivity {
  if (stage === 'seedling') return 'transplanting'
  if (stage === 'tillering') return 'weeding'
  if (stage === 'ripening' && daysToSeasonEnd <= HARVEST_WINDOW_DAYS) return 'harvesting'
  return 'inspecting'
}

/** Body posture of an activity: field work is done bent over, inspecting is done standing. */
export function poseForActivity(activity: FarmerActivity): FarmerPose {
  return activity === 'inspecting' ? 'upright' : 'bending'
}

/** Cut sheaves lie on the stubble, and a worker carries sheaves along the bund, only while the harvest is going on. */
export function showSheaves(activity: FarmerActivity): boolean {
  return activity === 'harvesting'
}

/** A two-wheel tractor puddles a neighbouring field while the crop is at the seedling stage (land preparation runs late in some fields). */
export function showTractor(stage: VisualStage): boolean {
  return stage === 'seedling'
}

/** Forward lean of the torso in radians for a pose (0 = standing straight). */
export const BEND_RADIANS: Record<FarmerPose, number> = { bending: 1.15, upright: 0.08 }

/** Seedling bundles lying in the water next to the planters: shown only while the crop is at the seedling stage. */
export function showSeedlingBundles(stage: VisualStage): boolean {
  return stage === 'seedling'
}
