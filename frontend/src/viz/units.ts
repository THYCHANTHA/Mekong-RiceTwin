/**
 * Three separate vocabularies, kept apart on purpose:
 *   1. SCIENTIFIC units - exactly the contract's units (mm, fraction, g/m2). Never altered by the scene.
 *   2. SCENE units      - metres in the 3D world (1 scene unit = 1 m). Y is up.
 *   3. DISPLAY strings  - formatting for people (see format.ts).
 * Every visual transformation that is NOT a plain unit conversion lives in this object and is documented in
 * docs/visualization/visualization_mapping.md.
 */
export const MM_PER_M = 1000

export const VISUAL = {
  /**
   * DISPLAY TRANSFORMATION: vertical exaggeration applied to ponded-water depth AND bund height (the same factor, so the
   * depth/bund ratio - e.g. 40 mm of a 150 mm bund - stays geometrically true). 1 mm of simulated ponding = 3 mm in the scene.
   * Horizontal dimensions and plant sizes are NOT exaggerated.
   */
  WATER_VERTICAL_EXAGGERATION: 3,
  /** Visual plant scale at the first canopy and at the season's peak canopy (visual proxy; the contract has no plant height). */
  PLANT_SCALE_MIN: 0.7,
  PLANT_SCALE_MAX: 1.0,
  /** A day is "seedling" until canopy cover reaches this fraction of the season's peak canopy cover (visual classification). */
  SEEDLING_CANOPY_FRACTION_OF_PEAK: 0.25,
  /** Water is hidden below this depth (mm): treated as "no standing water" (matches the backend's ponding epsilon). */
  PONDING_VISIBLE_MM: 1e-6,
  /**
   * Day 14 DISPLAY MAPPINGS of the simulated soil water (docs/visualization/visualization_mapping.md):
   * soil wetness = (soil_water_mm - season minimum) / (season maximum - season minimum), 1 while water stands on the field; when the season's soil-water
   * range is below SOIL_RANGE_MIN_MM the soil is drawn wet throughout (a range that small is not a visible drying signal).
   * Cracks appear only without standing water, growing linearly as wetness falls below CRACK_WETNESS.
   */
  SOIL_RANGE_MIN_MM: 10,
  CRACK_WETNESS: 0.5,
} as const

/** mm of water -> scene height in metres, including the documented exaggeration. */
export function mmToSceneHeight(mm: number): number {
  return (mm / MM_PER_M) * VISUAL.WATER_VERTICAL_EXAGGERATION
}

/** Inverse of {@link mmToSceneHeight}: the simulation depth for a scene height. Used to prove nothing is lost. */
export function sceneHeightToMm(h: number): number {
  return (h / VISUAL.WATER_VERTICAL_EXAGGERATION) * MM_PER_M
}

export const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v))
