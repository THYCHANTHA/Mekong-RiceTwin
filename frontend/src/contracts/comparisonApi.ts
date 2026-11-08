/**
 * TypeScript view of the scenario comparison API (backend/src/ricetwin/scenarios/models.py + economics.py). Every scientific payload is the EXISTING `SimulationResult`;
 * configuration types are the existing crop-engine specs. `comparisonContractParity.test.ts` fails if any interface here and the exported schema
 * (simulation_comparison.schema.json) disagree on a field name. No value is computed or renamed on the front end.
 */
import type { EngineCrop, ScenarioId, SimulationProvenance } from './simulationApi'
import type { Co2Spec, CropSpec, FieldSpec, InitialWaterSpec, IrrigationSpec, IsoDate, SimulationResult, SoilSpec } from './simulationResult'

export interface RainfallTransformation {
  kind: 'none' | 'multiplier'
  factor: number
  first_day_after_planting: number | null
  last_day_after_planting: number | null
  description: string
}

export interface ScenarioDefinition {
  scenario_id: ScenarioId
  name: string
  description: string
  kind: 'BASELINE_REFERENCE' | 'CONTROLLED_STRESS_TEST'
  rainfall: RainfallTransformation
}

export interface ScenarioManifestEntry {
  scenario_id: ScenarioId
  name: string
  description: string
  kind: 'BASELINE_REFERENCE' | 'CONTROLLED_STRESS_TEST'
  engine_name: string
  engine_version: string
  engine_basis: string
  model_status: 'PROVISIONAL'
  calibration_status: 'NOT_CALIBRATED_NOT_LOCALLY_VALIDATED'
  weather_dataset_id: string
  weather_source: string
  weather_source_raw_sha256: string
  original_weather_sha256: string
  transformed_weather_sha256: string
  crop: CropSpec
  soil: SoilSpec
  field: FieldSpec
  irrigation: IrrigationSpec
  initial_water: InitialWaterSpec
  co2: Co2Spec
  planting_date: IsoDate
  simulation_start: IsoDate
  simulation_end: IsoDate
  rainfall_transformation: RainfallTransformation
  transformation_first_date: IsoDate | null
  transformation_last_date: IsoDate | null
  input_sha256: string
  result_sha256: string
  cache_key: string
  limitations: string[]
}

export interface ScenarioManifest {
  dataset_id: string
  weather_source_raw_sha256: string
  engine_name: string
  engine_version: string
  entries: ScenarioManifestEntry[]
  manifest_sha256: string
}

export interface MetricValue {
  id: string
  label: string
  group: 'crop' | 'canopy' | 'water' | 'productivity'
  unit: string
  value: number | null
  available: boolean
  unavailable_reason: string | null
  definition: string
}

export interface MetricDelta {
  id: string
  absolute: number | null
  absolute_unavailable_reason: string | null
  percent: number | null
  percent_unavailable_reason: string | null
}

export interface EconomicsInputs {
  currency: 'USD'
  price_per_kg_usd: number
  seed_cost_per_ha_usd: number
  fertilizer_cost_per_ha_usd: number
  labor_cost_per_ha_usd: number
  irrigation_cost_per_ha_usd: number
  other_cost_per_ha_usd: number
  area_ha: number
  yield_basis: 'dry' | 'fresh'
}

export interface CostLine {
  item: string
  usd_per_ha: number
  usd_total: number
}

export interface EconomicsResult {
  status: 'ILLUSTRATIVE_ESTIMATE'
  statement: string
  currency: 'USD'
  yield_basis: 'dry' | 'fresh'
  yield_t_ha: number
  area_ha: number
  harvest_quantity_kg: number
  price_per_kg_usd: number
  gross_revenue_usd: number
  revenue_per_ha_usd: number
  cost_lines: CostLine[]
  total_cost_usd: number
  cost_per_ha_usd: number
  profit_usd: number
  profit_per_ha_usd: number
  break_even_price_per_kg_usd: number | null
  formulas: string[]
}

export interface ScenarioValues {
  scenario_id: ScenarioId
  values: Array<number | null>
}

export interface SeriesChannel {
  id: string
  label: string
  unit: string
  transformation: 'none' | 'cumulative_sum'
  by_scenario: ScenarioValues[]
}

export interface ComparisonSeries {
  dates: IsoDate[]
  day_after_planting: Array<number | null>
  channels: SeriesChannel[]
  alignment_note: string
}

export interface ComparisonRequest {
  planting_date: IsoDate | null
  engine_crop: EngineCrop
  scenarios: ScenarioId[]
  economics: EconomicsInputs | null
}

export interface ScenarioOutcome {
  definition: ScenarioDefinition
  manifest: ScenarioManifestEntry
  simulation_id: string
  provenance: SimulationProvenance
  result: SimulationResult
  metrics: MetricValue[]
  deltas_vs_normal: MetricDelta[]
  economics: EconomicsResult
}

export interface ComparisonReport {
  api_version: string
  comparison_id: string
  request: ComparisonRequest
  economics_inputs: EconomicsInputs
  economics_inputs_are_defaults: boolean
  manifest: ScenarioManifest
  outcomes: ScenarioOutcome[]
  series: ComparisonSeries
  statements: string[]
  limitations: string[]
  report_sha256: string
}

/** What the client sends (everything optional: the server fills the documented defaults). */
export type ComparisonRequestBody = Partial<Omit<ComparisonRequest, 'economics'>> & { economics?: Partial<EconomicsInputs> | null }

export type ExportKind = 'summary_csv' | 'daily_csv' | 'manifest_json' | 'report_json'
export const EXPORT_KINDS: readonly ExportKind[] = ['summary_csv', 'daily_csv', 'manifest_json', 'report_json']
