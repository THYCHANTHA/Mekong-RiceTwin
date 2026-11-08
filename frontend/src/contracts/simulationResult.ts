/**
 * TypeScript view of the backend `SimulationResult` contract (backend/src/ricetwin/crop_engine/models.py, contract 1.0.0).
 * The Pydantic models are the single source of truth. `simulation_result.schema.json` is exported from them by
 * `backend/scripts/export_contract_schema.py` (a backend test fails if it drifts) and `contractParity.test.ts` fails if these interfaces
 * and the schema disagree on any field name, so this file cannot silently diverge. Dates travel as ISO strings.
 * Units are in the field names (mm, m3_m3, g_m2, ...). NO value is renamed or rescaled here.
 */
export type IsoDate = string

export interface EngineMetadata {
  name: string
  version: string
  basis: string
  official_fao: boolean
  python_version: string
  numpy_version: string
  pandas_version: string
  license_note: string
  contract_version: string
}

export interface WeatherModification {
  kind: 'rain_multiplier'
  start: IsoDate
  end: IsoDate
  factor: number
  reason: string
}

export interface WeatherBinding {
  dataset_id: string
  source_raw_sha256: string
  source_table_sha256: string
  series_sha256: string
  modifications: WeatherModification[]
}

export interface TileDrainageSpec {
  enabled: boolean
  drain_depth_m: number | null
  drain_target_m3_m3: number | null
  drain_coeff: number
}

export interface SoilSpec {
  preset: 'Paddy'
  compartment_thickness_m: number[]
  tile_drainage: TileDrainageSpec
}

export interface CropSpec {
  engine_crop: 'PaddyRice' | 'PaddyRiceGDD'
  planting_date: IsoDate
  harvest_date_latest: IsoDate | null
}

export interface FieldSpec {
  bunds: boolean
  bund_height_mm: number
  initial_ponding_mm: number
}

export interface IrrigationEvent {
  date: IsoDate
  depth_mm: number
}

export interface IrrigationSpec {
  method: 'none' | 'schedule' | 'constant_depth' | 'soil_moisture_threshold' | 'net'
  schedule: IrrigationEvent[]
  constant_depth_mm: number
  max_irrigation_mm_per_day: number
  application_efficiency_pct: number
  max_season_irrigation_mm: number
  soil_moisture_targets_pct: number[]
  net_target_pct_taw: number
}

export interface InitialWaterSpec {
  per_layer: Array<'SAT' | 'FC' | 'WP'>
}

export interface Co2Spec {
  source: 'package_default_mauna_loa'
}

export interface SimulationRequest {
  schema_version: string
  scenario_id: 'normal' | 'drought' | 'excess_water' | 'custom'
  label: string
  simulation_start: IsoDate
  simulation_end: IsoDate
  crop: CropSpec
  soil: SoilSpec
  field: FieldSpec
  irrigation: IrrigationSpec
  initial_water: InitialWaterSpec
  co2: Co2Spec
  weather: WeatherBinding
}

export interface SoilLayerResolved {
  layer: number
  modelled_thickness_m: number
  theta_wp_m3_m3: number
  theta_fc_m3_m3: number
  theta_sat_m3_m3: number
  ksat_mm_day: number
}

export interface SoilResolved {
  preset: string
  curve_number: number
  readily_evaporable_water_mm: number
  compartment_thickness_m: number[]
  modelled_depth_m: number
  layers: SoilLayerResolved[]
  tile_drainage: TileDrainageSpec
  note: string
}

export interface ResolvedConfig {
  crop_name: string
  crop_parameters: Record<string, number | string>
  planting_mm_dd: string
  soil: SoilResolved
  bunds: boolean
  bund_height_mm: number
  initial_ponding_mm: number
  irrigation_method_code: number
  irrigation: IrrigationSpec
  initial_water: InitialWaterSpec
  initial_theta_m3_m3: number[]
  co2_reference_ppm: number
  co2_ppm_for_simulation_year: number | null
  weather_column_order: string[]
}

export interface DailyWeatherUsed {
  tmin_c: number[]
  tmax_c: number[]
  rain_mm: number[]
  eto_mm: number[]
}

export interface DailyCrop {
  growing_season: boolean[]
  days_after_planting: number[]
  gdd_c_day: number[]
  gdd_cumulative_c_day: number[]
  root_depth_m: number[]
  canopy_cover_fraction: number[]
  canopy_cover_no_stress_fraction: number[]
  biomass_g_m2: number[]
  biomass_no_stress_g_m2: number[]
  harvest_index: number[]
  harvest_index_adjusted: number[]
  dry_yield_t_ha: number[]
  fresh_yield_t_ha: number[]
  yield_potential_t_ha: number[]
}

export interface DailyWater {
  ponded_water_mm: number[]
  root_zone_water_mm: number[]
  irrigation_reported_mm: number[]
  irrigation_to_field_mm: number[]
  infiltration_mm: number[]
  runoff_mm: number[]
  deep_percolation_mm: number[]
  tile_drainage_mm: number[]
  capillary_rise_mm: number[]
  groundwater_inflow_mm: number[]
  soil_evaporation_mm: number[]
  soil_evaporation_potential_mm: number[]
  transpiration_mm: number[]
  transpiration_potential_mm: number[]
  soil_water_content_m3_m3: number[][]
  soil_water_mm: number[]
  total_storage_mm: number[]
  storage_change_mm: number[]
  external_input_mm: number[]
  external_output_mm: number[]
  water_balance_residual_mm: number[]
}

export interface DailySeries {
  dates: IsoDate[]
  weather: DailyWeatherUsed
  crop: DailyCrop
  water: DailyWater
}

export interface WaterBalanceCheck {
  equation: string
  tolerance_mm: number
  max_abs_daily_residual_mm: number
  sum_residual_mm: number
  cumulative_input_mm: number
  cumulative_output_mm: number
  storage_change_season_mm: number
  closes_within_tolerance: boolean
  terms_included: string[]
  terms_not_available: string[]
  notes: string[]
}

export interface Phenology {
  first_green_canopy_dap: number | null
  max_root_depth_reached_dap: number | null
  peak_canopy_dap: number | null
  senescence_start_dap: number | null
  harvest_index_build_start_dap: number | null
  maturity_dap: number
  peak_canopy_cover_fraction: number
  max_root_depth_m: number
}

export interface SeasonSummary {
  planting_date: IsoDate
  last_simulated_date: IsoDate
  harvest_date: IsoDate
  season_length_days: number
  harvest_step: number
  dry_yield_t_ha: number
  fresh_yield_t_ha: number
  yield_potential_t_ha: number
  peak_biomass_g_m2: number
  rain_mm: number
  irrigation_reported_mm: number
  irrigation_to_field_mm: number
  soil_evaporation_mm: number
  transpiration_mm: number
  evapotranspiration_mm: number
  runoff_mm: number
  deep_percolation_mm: number
  tile_drainage_mm: number
  capillary_rise_mm: number
  groundwater_inflow_mm: number
  initial_storage_mm: number
  final_storage_mm: number
  water_productivity_kg_m3_rain_plus_irrigation: number
  water_productivity_kg_m3_evapotranspiration: number
  phenology: Phenology
}

export interface ExcessWaterIndicators {
  days_with_ponding: number
  days_ponding_at_bund_capacity: number
  max_ponded_depth_mm: number
  mean_ponded_depth_mm: number
  ponded_depth_mm_days: number
  overtopping_runoff_mm: number
  deep_percolation_mm: number
  rain_lost_to_runoff_and_percolation_fraction: number
  bund_height_mm: number
  interpretation: string
}

export interface ParameterProvenance {
  name: string
  value: string
  category:
    | 'source_model_default'
    | 'synthetic_assumption'
    | 'cambodia_specific'
    | 'calibrated'
    | 'measured_observation'
    | 'external_gridded_data'
    | 'engine_internal'
  calibrated: boolean
  note: string
}

export interface ModelWarning {
  code: string
  message: string
}

export interface Execution {
  executed_utc: string
  wall_seconds: number
}

export interface SimulationResult {
  contract_version: string
  engine: EngineMetadata
  scenario_id: string
  label: string
  request: SimulationRequest
  resolved: ResolvedConfig
  input_sha256: string
  weather_series_sha256: string
  weather_source_raw_sha256: string
  daily: DailySeries
  summary: SeasonSummary
  water_balance: WaterBalanceCheck
  excess_water: ExcessWaterIndicators
  parameter_provenance: ParameterProvenance[]
  calibration_status: 'NOT_CALIBRATED_NOT_LOCALLY_VALIDATED'
  warnings: ModelWarning[]
  execution: Execution
  result_sha256: string
}
