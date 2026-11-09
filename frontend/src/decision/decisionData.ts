/**
 * Pure helpers of the decision lab: request building from the visitor's inputs, and the list of executed runs that can drive the farm.
 * No agricultural quantity is computed here. The only arithmetic is calendar conversion (day after planting <-> ISO date) of INPUTS.
 */
import type {
  CandidateEvaluation, DecisionCapabilities, DecisionContext, IrrigationStrategy, IrrigationWaterCost, OptimizationReport, OptimizationRequestBody, SearchSpace,
  StrategyEvaluation, StrategyMethod, StrategyRun,
} from '../contracts/decisionApi'
import type { EconomicsInputs } from '../contracts/comparisonApi'
import type { ScenarioId } from '../contracts/simulationApi'
import { isoToUtcMs } from '../contracts/validate'

export type StrategyChoice = StrategyMethod | 'optimized'
export const GROWTH_STAGES = ['Initial', 'Canopy development', 'Mid-season', 'Late season'] as const
export const WEATHER_LABEL: Record<ScenarioId, string> = {
  normal: 'NORMAL - recorded 2021 weather',
  drought: 'DROUGHT - stress test (no rain on days 30-75)',
  excess_water: 'EXCESS WATER - stress test (rain x 2)',
}

export interface ScheduleRow {
  dap: number
  depthMm: number
}

/** The visitor's own strategy, as edited (inputs only). */
export interface StrategyDraft {
  events: ScheduleRow[]
  targetsPct: [number, number, number, number]
  maxDepthPerEventMm: number
  efficiencyPct: number
  /** Stop irrigating when the seasonal budget is used (passed to the engine as MaxIrrSeason). */
  capToBudget: boolean
}

export const DEFAULT_DRAFT: StrategyDraft = {
  events: [30, 37, 44, 51, 58, 65, 72].map((dap) => ({ dap, depthMm: 25 })),
  targetsPct: [60, 60, 60, 60],
  maxDepthPerEventMm: 25,
  efficiencyPct: 100,
  capToBudget: false,
}

const DAY_MS = 86_400_000
export function dapToIso(planting: string, dap: number): string {
  return new Date(isoToUtcMs(planting) + (dap - 1) * DAY_MS).toISOString().slice(0, 10)
}

/** The visitor's strategy for the request, or null for "optimized" (the search alone). Server-side validation decides whether it is acceptable. */
export function userStrategy(choice: StrategyChoice, d: StrategyDraft, ctx: DecisionContext, planting: string, budgetMm: number): IrrigationStrategy | null {
  if (choice === 'optimized') return null
  const base = {
    strategy_id: 'visitor_strategy', planting_date: ctx.planting_date, initial_conditions: ctx.initial_conditions, schedule: [], threshold: null,
    max_depth_per_event_mm: 25, season_water_budget_mm: null, application_efficiency_pct: 100,
    provenance: { origin: 'user_defined' as const, family: 'user' as const, generator: {}, note: 'Configured by the visitor in the decision lab.' },
  }
  if (choice === 'rainfed') return { ...base, name: 'Your strategy: rainfed', method: 'rainfed' }
  const irrigation = {
    max_depth_per_event_mm: d.maxDepthPerEventMm, application_efficiency_pct: d.efficiencyPct,
    season_water_budget_mm: d.capToBudget && budgetMm > 0 ? budgetMm : null,
  }
  if (choice === 'threshold') {
    return { ...base, ...irrigation, name: `Your strategy: threshold ${d.targetsPct.join('/')} % TAW`, method: 'threshold', threshold: { soil_moisture_targets_pct: d.targetsPct } }
  }
  const rows = [...d.events].sort((a, b) => a.dap - b.dap)
  return {
    ...base, ...irrigation, name: `Your strategy: fixed schedule (${rows.length} events)`, method: 'fixed_schedule',
    schedule: rows.map((r) => ({ date: dapToIso(planting, r.dap), depth_mm: r.depthMm })),
  }
}

export interface LabInputs {
  weather: ScenarioId
  budgetMm: number
  retention: number
  search: SearchSpace
  choice: StrategyChoice
  draft: StrategyDraft
  economics: EconomicsInputs | null
  waterCost: IrrigationWaterCost | null
}

export function buildRequest(caps: DecisionCapabilities, i: LabInputs): OptimizationRequestBody {
  const context: DecisionContext = { ...caps.defaults.context, weather_scenario: i.weather }
  const planting = context.planting_date ?? caps.default_planting_date
  return {
    context, yield_retention_target: i.retention, season_water_budget_mm: i.budgetMm, search: i.search,
    user_strategy: userStrategy(i.choice, i.draft, context, planting, i.budgetMm), economics: i.economics, water_cost: i.waterCost,
  }
}

export type RunKey = 'selected' | 'user' | 'baseline' | 'normal_reference' | 'inspected'
export interface RunEntry {
  key: RunKey
  label: string
  run: StrategyRun
}

/** Every executed strategy the farm can show, in display order. */
export function runEntries(r: OptimizationReport, inspected: StrategyEvaluation | null): RunEntry[] {
  const out: RunEntry[] = []
  if (r.selected) out.push({ key: 'selected', label: 'Selected strategy', run: r.selected })
  if (r.user) out.push({ key: 'user', label: 'Your strategy', run: r.user })
  if (inspected) out.push({ key: 'inspected', label: `Candidate: ${inspected.run.strategy.name}`, run: inspected.run })
  out.push({ key: 'baseline', label: 'Full-irrigation reference', run: r.baseline })
  out.push({ key: 'normal_reference', label: 'NORMAL (rainfed)', run: r.normal_reference })
  return out
}

export function candidateOf(r: OptimizationReport, id: string | null): CandidateEvaluation | undefined {
  return id === null ? undefined : r.candidates.find((c) => c.candidate_id === id)
}

export const fmt = (v: number | null | undefined, digits = 2): string => (v === null || v === undefined || !Number.isFinite(v) ? 'n/a' : v.toFixed(digits))
export const fmtUsd = (v: number | null | undefined): string => (v === null || v === undefined ? 'n/a' : `${v < 0 ? '-' : ''}$${Math.abs(v).toLocaleString('en-US', { maximumFractionDigits: 0 })}`)

export function scheduleText(s: IrrigationStrategy): string {
  if (s.method === 'fixed_schedule') return `${s.schedule.length} events, ${s.schedule.map((e) => `${e.date.slice(5)} ${e.depth_mm} mm`).join(', ')}`
  if (s.method === 'threshold' && s.threshold) return `targets ${s.threshold.soil_moisture_targets_pct.join(' / ')} % TAW, max ${s.max_depth_per_event_mm} mm per event`
  return 'no irrigation'
}
