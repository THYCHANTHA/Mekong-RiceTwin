/**
 * TypeScript view of the decision-lab API (backend/src/ricetwin/decision/models.py). Every executed strategy carries the EXISTING `SimulationResult`; metrics and
 * economics are the Day 8 types; irrigation events are the engine `IrrigationEvent`. `decisionContractParity.test.ts` fails if any interface here and the exported
 * schemas (decision_report / decision_evaluation / decision_capabilities .schema.json) disagree on a field name. No agricultural value is computed on the front end.
 */
import type { EconomicsInputs, EconomicsResult, MetricDelta, MetricValue } from './comparisonApi'
import type { EngineCrop, ScenarioId, SimulationProvenance } from './simulationApi'
import type { IrrigationEvent, IsoDate, SimulationResult } from './simulationResult'

export type StrategyMethod = 'rainfed' | 'fixed_schedule' | 'threshold'
export type StrategyOrigin = 'user_defined' | 'reference' | 'candidate_search'
export type OptimizationStatus = 'FEASIBLE_STRATEGY_FOUND' | 'NO_FEASIBLE_STRATEGY' | 'BASELINE_YIELD_ZERO'
export type LayerState = 'SAT' | 'FC' | 'WP'

export interface InitialConditions {
  soil_water_per_layer: [LayerState, LayerState]
  initial_ponding_mm: number
}

export interface ThresholdParameters {
  soil_moisture_targets_pct: [number, number, number, number]
}

export interface StrategyProvenance {
  origin: StrategyOrigin
  family: 'rainfed' | 'threshold_uniform' | 'schedule_interval' | 'user' | 'full_irrigation_reference'
  generator: Record<string, number | string>
  note: string
}

export interface IrrigationStrategy {
  strategy_id: string
  name: string
  method: StrategyMethod
  planting_date: IsoDate | null
  initial_conditions: InitialConditions
  schedule: IrrigationEvent[]
  threshold: ThresholdParameters | null
  max_depth_per_event_mm: number
  season_water_budget_mm: number | null
  application_efficiency_pct: number
  provenance: StrategyProvenance
}

export interface DecisionContext {
  weather_scenario: ScenarioId
  engine_crop: EngineCrop
  planting_date: IsoDate | null
  initial_conditions: InitialConditions
}

export interface ThresholdSearch {
  enabled: boolean
  levels_pct: number[]
  max_depths_per_event_mm: number[]
}

export interface ScheduleSearch {
  enabled: boolean
  first_day_after_planting: number
  last_day_after_planting: number
  intervals_days: number[]
  depths_mm: number[]
}

export interface SearchSpace {
  include_rainfed: boolean
  threshold: ThresholdSearch
  schedule: ScheduleSearch
}

export interface IrrigationWaterCost {
  cost_per_mm_per_ha_usd: number
}

export interface OptimizationRequest {
  context: DecisionContext
  yield_retention_target: number
  season_water_budget_mm: number
  search: SearchSpace
  user_strategy: IrrigationStrategy | null
  economics: EconomicsInputs | null
  water_cost: IrrigationWaterCost | null
}

export interface AppliedIrrigationEvent {
  date: IsoDate
  day_after_planting: number
  gross_mm: number
  to_field_mm: number
}

export interface EconomicsSummary {
  estimated_revenue_usd: number
  irrigation_cost_usd: number
  other_farming_costs_usd: number
  estimated_total_cost_usd: number
  estimated_net_profit_usd: number
}

export interface StrategyOutcome {
  yield_t_ha: number
  fresh_yield_t_ha: number
  irrigation_gross_mm: number
  irrigation_to_field_mm: number
  planned_irrigation_mm: number | null
  irrigation_event_count: number
  season_cap_mm: number | null
  season_cap_reached: boolean
  rain_mm: number
  evapotranspiration_mm: number
  runoff_mm: number
  deep_percolation_mm: number
  mean_ponded_depth_mm: number
  max_ponded_depth_mm: number
  water_productivity_kg_m3: number | null
  season_length_days: number
}

export interface CandidateEvaluation {
  candidate_id: string
  index: number
  strategy: IrrigationStrategy
  status: 'EVALUATED' | 'FAILED'
  error_code?: string | null
  error_message?: string | null
  simulation_id: string | null
  input_sha256: string | null
  result_sha256: string | null
  weather_series_sha256: string | null
  cached: boolean
  outcome: StrategyOutcome | null
  yield_ratio_vs_baseline: number | null
  meets_yield_target: boolean | null
  within_budget: boolean | null
  feasible: boolean
  infeasibility_reasons: string[]
  pareto_optimal: boolean
  dominated_by: string[]
  economics: EconomicsResult | null
  economics_summary: EconomicsSummary | null
}

export type RunRole = 'baseline' | 'normal_reference' | 'selected' | 'user' | 'inspected'

export interface StrategyRun {
  role: RunRole
  strategy: IrrigationStrategy
  weather_scenario: ScenarioId
  simulation_id: string
  provenance: SimulationProvenance
  result: SimulationResult
  outcome: StrategyOutcome
  irrigation_events: AppliedIrrigationEvent[]
  metrics: MetricValue[]
  deltas_vs_normal: MetricDelta[]
  economics: EconomicsResult
  economics_summary: EconomicsSummary
}

export interface ParetoObjective {
  id: 'yield_t_ha' | 'irrigation_gross_mm' | 'water_productivity_kg_m3'
  label: string
  direction: 'maximize' | 'minimize'
  unit: string
  definition: string
}

export interface ParetoAnalysis {
  objectives: ParetoObjective[]
  dominance_definition: string
  population: string
  frontier_ids: string[]
  excluded_ids: string[]
  notes: string[]
}

export interface ObjectiveStatement {
  formula: string
  decision_variable: string
  yield_measure: string
  baseline_definition: string
  budget_rule: string
  tie_break: string
  scope: string
}

export interface SearchSummary {
  candidate_count: number
  evaluated_count: number
  failed_count: number
  feasible_count: number
  max_candidates: number
  families: string[]
  budget_applied_as_engine_cap: boolean
  notes: string[]
}

export interface Performance {
  engine_executions: number
  cache_hits: number
  cache_misses: number
  cache_hit_rate: number
  wall_seconds: number
}

export interface OptimizationReport {
  api_version: string
  optimization_id: string
  status: OptimizationStatus
  objective: ObjectiveStatement
  request: OptimizationRequest
  economics_inputs: EconomicsInputs
  water_cost: IrrigationWaterCost
  economics_inputs_are_defaults: boolean
  engine_name: string
  engine_version: string
  weather_dataset_id: string
  weather_source_raw_sha256: string
  weather_series_sha256: string
  baseline: StrategyRun
  baseline_yield_t_ha: number
  yield_threshold_t_ha: number | null
  normal_reference: StrategyRun
  user: StrategyRun | null
  selected: StrategyRun | null
  selected_candidate_id: string | null
  candidates: CandidateEvaluation[]
  pareto: ParetoAnalysis
  search: SearchSummary
  explanation: string[]
  statements: string[]
  limitations: string[]
  performance: Performance
  report_sha256: string
}

export interface StrategyEvaluation {
  api_version: string
  evaluation_id: string
  context: DecisionContext
  run: StrategyRun
  normal_reference_result_sha256: string
  economics_inputs: EconomicsInputs
  water_cost: IrrigationWaterCost
  statements: string[]
  limitations: string[]
  evaluation_sha256: string
}

export interface MethodCapability {
  id: string
  engine_method_code: number | null
  supported_in_lab: boolean
  label: string
  parameters: string[]
  reason: string
}

export interface ChallengeDefinition {
  challenge_id: 'A' | 'B' | 'C'
  title: string
  goal: string
  request: OptimizationRequest
  label: 'EXPERIMENT - NOT AGRICULTURAL ADVICE'
}

export interface DecisionCapabilities {
  api_version: string
  engine_name: string
  engine_version: string
  default_planting_date: IsoDate
  methods: MethodCapability[]
  units: Record<string, string>
  defaults: OptimizationRequest
  limits: Record<string, number>
  challenges: ChallengeDefinition[]
  statements: string[]
}

/** What the browser sends. The server fills every omitted field with its documented default. */
export type OptimizationRequestBody = Partial<OptimizationRequest>
export type StrategyRequestBody = {
  context: DecisionContext
  strategy: IrrigationStrategy
  economics?: EconomicsInputs | null
  water_cost?: IrrigationWaterCost | null
}

export const DECISION_EXPORT_KINDS = ['strategy_json', 'candidates_csv', 'optimization_json', 'pareto_csv', 'comparison_report'] as const
export type DecisionExportKind = (typeof DECISION_EXPORT_KINDS)[number]
