/**
 * TypeScript view of the simulation API (backend/src/ricetwin/api/simulation_models.py). The scientific payload is the EXISTING `SimulationResult`
 * (contracts/simulationResult.ts); the envelope only adds the request echo, an id and a provenance summary.
 * `contractParity.test.ts` fails if any interface here and the exported schemas (simulation_envelope / sources / error .schema.json) disagree on a field name.
 */
import type { IsoDate, SimulationResult } from './simulationResult'

export type SourceId = 'synthetic_demonstration' | 'local_scientific'
export type ScenarioId = 'normal' | 'drought' | 'excess_water'
export type EngineCrop = 'PaddyRice' | 'PaddyRiceGDD'

/** The request as echoed by the server (all fields present). */
export interface SimulationRunRequest {
  source: SourceId
  scenario: ScenarioId
  engine_crop: EngineCrop
  planting_date: IsoDate | null
}

/** What the client sends: only `source` is required; the server fills the documented defaults. */
export type RunRequestBody = Pick<SimulationRunRequest, 'source'> & Partial<Omit<SimulationRunRequest, 'source'>>

export interface SourceInfo {
  id: SourceId
  label: string
  description: string
  is_synthetic: boolean
  runs_crop_model: boolean
  available: boolean
  unavailable_reason: string | null
  scenarios: ScenarioId[]
}

export interface SourcesResponse {
  api_version: string
  sources: SourceInfo[]
}

export interface SimulationProvenance {
  source: SourceId
  source_label: string
  is_synthetic: boolean
  is_crop_model_output: boolean
  engine_name: string
  engine_version: string
  engine_basis: string
  official_fao: boolean
  model_status: 'PROVISIONAL' | 'NOT_APPLICABLE_SYNTHETIC'
  calibration_status: 'NOT_CALIBRATED_NOT_LOCALLY_VALIDATED'
  scenario_id: string
  weather_dataset_id: string
  weather_series_sha256: string
  weather_source_raw_sha256: string
  simulation_start: IsoDate
  simulation_end: IsoDate
  input_sha256: string
  result_sha256: string
  contract_version: string
  executed_utc: string
  license_note: string
  limitations: string[]
}

export interface SimulationEnvelope {
  api_version: string
  simulation_id: string
  status: 'completed'
  cached: boolean
  source: SourceId
  request: SimulationRunRequest
  provenance: SimulationProvenance
  result: SimulationResult
}

export interface ErrorBody {
  code: string
  message: string
  details: Array<Record<string, unknown>>
}

export interface ErrorResponse {
  error: ErrorBody
}
