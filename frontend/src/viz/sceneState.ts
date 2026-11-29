import type { SimulationResult } from '../contracts/simulationResult'
import { PLOT_IDS } from './plots'
import { stageBoundaries, stageForDap, type StageBoundaries, type VisualStage } from './stage'
import { VISUAL, clamp, mmToSceneHeight } from './units'

/** Season-wide reference values used ONLY to normalise visual intensities (never shown as results). */
export interface SeasonReference {
  stages: StageBoundaries
  peakCanopy: number
  peakBiomassGm2: number
  maxEtMm: number
  maxRunoffMm: number
  minSoilWaterMm: number
  maxSoilWaterMm: number
  dayCount: number
}

/** SCIENTIFIC part: values copied from the selected day of the immutable result, unchanged, in the contract's units. */
export interface DayScientific {
  dayIndex: number
  date: string
  daysAfterPlanting: number
  pondedWaterMm: number
  canopyCoverFraction: number
  biomassGm2: number
  harvestIndex: number
  transpirationMm: number
  soilEvaporationMm: number
  runoffMm: number
  deepPercolationMm: number
  rainMm: number
  etoMm: number
  rootZoneWaterMm: number
  dryYieldTHa: number
  /** Day 9: engine irrigation of the day (gross IrrDay, and the part entering the field). Field average; 0 for rainfed. */
  irrigationGrossMm: number
  irrigationToFieldMm: number
}

/** VISUAL part: scene quantities derived from the scientific part by documented, deterministic rules (see visualization_mapping.md). */
export interface DayVisual {
  stage: VisualStage
  waterVisible: boolean
  /** Scene metres of water above the soil surface, INCLUDING the documented vertical exaggeration. */
  waterHeight: number
  bundHeight: number
  plantScale: number
  /** 0..1 share of the season's peak biomass (development indicator). */
  biomassFraction: number
  /** 0..1: (Es+Tr) relative to the season's largest daily value. */
  vapourIntensity: number
  /** 0..1: runoff relative to the season's largest daily value; 0 = no overtopping that day. */
  drainageFlow: number
  /** Day 9: true on a day the engine applied irrigation (> 0 mm gross). Drives the inflow marker only; the water level is always the simulated ponding. */
  irrigationActive: boolean
  /** Day 14: 0 (driest day of the season) .. 1 (wettest, or standing water): soil colour. Display mapping of soil_water_mm (VISUAL.SOIL_RANGE_MIN_MM). */
  soilWetness: number
  /** Day 14: 0..1 opacity of the dry-soil cracks; 0 whenever water stands on the field (VISUAL.CRACK_WETNESS). */
  soilCracks: number
  /** Day 14: 1 - transpiration / potential transpiration (engine fields), 0 when there is no potential transpiration: leaf colour shift. */
  waterStress: number
  /** Day 20: days from the selected day to the last simulated day (0 on the last day). Used only to choose what the decorative workers do. */
  daysToSeasonEnd: number
}

export interface PlotView {
  id: string
  /** Always 'field-average': the backend simulates one field; plots are visualization subdivisions, not separate model outputs. */
  source: 'field-average'
  pondedWaterMm: number
  canopyCoverFraction: number
  biomassGm2: number
  stage: VisualStage
}

export interface SceneState {
  scientific: DayScientific
  visual: DayVisual
  plots: PlotView[]
  bundHeightMm: number
}

export class SceneStateError extends Error {}

const cache = new WeakMap<SimulationResult, SeasonReference>()

export function seasonReference(r: SimulationResult): SeasonReference {
  const hit = cache.get(r)
  if (hit) return hit
  const w = r.daily.water
  let maxEt = 0
  let maxRunoff = 0
  let minSoil = Number.POSITIVE_INFINITY
  let maxSoil = Number.NEGATIVE_INFINITY
  for (let i = 0; i < r.daily.dates.length; i++) {
    maxEt = Math.max(maxEt, w.transpiration_mm[i] + w.soil_evaporation_mm[i])
    maxRunoff = Math.max(maxRunoff, w.runoff_mm[i])
    minSoil = Math.min(minSoil, w.soil_water_mm[i])
    maxSoil = Math.max(maxSoil, w.soil_water_mm[i])
  }
  const ref: SeasonReference = {
    stages: stageBoundaries(r),
    peakCanopy: r.summary.phenology.peak_canopy_cover_fraction,
    peakBiomassGm2: Math.max(r.summary.peak_biomass_g_m2, 1e-9),
    maxEtMm: maxEt,
    maxRunoffMm: maxRunoff,
    minSoilWaterMm: minSoil,
    maxSoilWaterMm: maxSoil,
    dayCount: r.daily.dates.length,
  }
  cache.set(r, ref)
  return ref
}

/**
 * Pure translation of ONE selected day of the immutable result into scene state. No agricultural quantity is computed here:
 * scientific values are copied, visual values are monotone rescalings of them.
 */
export function buildSceneState(r: SimulationResult, dayIndex: number): SceneState {
  const n = r.daily.dates.length
  if (n === 0) throw new SceneStateError('the simulation result has no days')
  if (!Number.isInteger(dayIndex) || dayIndex < 0 || dayIndex >= n) throw new SceneStateError(`day index ${dayIndex} is outside 0..${n - 1}`)
  const ref = seasonReference(r)
  const { crop: c, water: w, weather: wx } = r.daily
  const sci: DayScientific = {
    dayIndex,
    date: r.daily.dates[dayIndex],
    daysAfterPlanting: c.days_after_planting[dayIndex],
    pondedWaterMm: w.ponded_water_mm[dayIndex],
    canopyCoverFraction: c.canopy_cover_fraction[dayIndex],
    biomassGm2: c.biomass_g_m2[dayIndex],
    harvestIndex: c.harvest_index[dayIndex],
    transpirationMm: w.transpiration_mm[dayIndex],
    soilEvaporationMm: w.soil_evaporation_mm[dayIndex],
    runoffMm: w.runoff_mm[dayIndex],
    deepPercolationMm: w.deep_percolation_mm[dayIndex],
    rainMm: wx.rain_mm[dayIndex],
    etoMm: wx.eto_mm[dayIndex],
    rootZoneWaterMm: w.root_zone_water_mm[dayIndex],
    dryYieldTHa: c.dry_yield_t_ha[dayIndex],
    irrigationGrossMm: w.irrigation_reported_mm[dayIndex],
    irrigationToFieldMm: w.irrigation_to_field_mm[dayIndex],
  }
  const bunds = r.request.field.bunds
  const bundMm = bunds ? r.request.field.bund_height_mm : 0
  const stage = stageForDap(sci.daysAfterPlanting, ref.stages)
  const relCanopy = ref.peakCanopy > 0 ? clamp(sci.canopyCoverFraction / ref.peakCanopy, 0, 1) : 0
  const et = sci.transpirationMm + sci.soilEvaporationMm
  const visual: DayVisual = {
    stage,
    waterVisible: sci.pondedWaterMm > VISUAL.PONDING_VISIBLE_MM && bunds,
    waterHeight: mmToSceneHeight(sci.pondedWaterMm),
    bundHeight: mmToSceneHeight(bundMm),
    plantScale: VISUAL.PLANT_SCALE_MIN + (VISUAL.PLANT_SCALE_MAX - VISUAL.PLANT_SCALE_MIN) * relCanopy,
    biomassFraction: clamp(sci.biomassGm2 / ref.peakBiomassGm2, 0, 1),
    vapourIntensity: ref.maxEtMm > 0 ? clamp(et / ref.maxEtMm, 0, 1) : 0,
    drainageFlow: ref.maxRunoffMm > 0 ? clamp(sci.runoffMm / ref.maxRunoffMm, 0, 1) : 0,
    irrigationActive: sci.irrigationGrossMm > 0,
    soilWetness: 1,
    soilCracks: 0,
    waterStress: 0,
    daysToSeasonEnd: ref.dayCount - 1 - dayIndex,
  }
  const ponded = sci.pondedWaterMm > VISUAL.PONDING_VISIBLE_MM
  const range = ref.maxSoilWaterMm - ref.minSoilWaterMm
  visual.soilWetness = ponded || !(range >= VISUAL.SOIL_RANGE_MIN_MM) ? 1 : clamp((w.soil_water_mm[dayIndex] - ref.minSoilWaterMm) / range, 0, 1)
  visual.soilCracks = ponded ? 0 : clamp((VISUAL.CRACK_WETNESS - visual.soilWetness) / VISUAL.CRACK_WETNESS, 0, 1)
  const trx = w.transpiration_potential_mm[dayIndex]
  visual.waterStress = trx > 1e-9 ? clamp(1 - w.transpiration_mm[dayIndex] / trx, 0, 1) : 0
  const plots: PlotView[] = PLOT_IDS.map((id) => ({
    id,
    source: 'field-average',
    pondedWaterMm: sci.pondedWaterMm,
    canopyCoverFraction: sci.canopyCoverFraction,
    biomassGm2: sci.biomassGm2,
    stage,
  }))
  return { scientific: sci, visual, plots, bundHeightMm: bundMm }
}
