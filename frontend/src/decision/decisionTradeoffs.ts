/**
 * Day 15: the decision summary of an optimization report. Every value is a report field or a named difference / ratio of report fields:
 *   water saved      = baseline gross irrigation - selected gross irrigation (mm; 1 mm on 1 ha = 10 m3)
 *   yield retained   = selected yield / baseline yield (the server's own yield_ratio_vs_baseline when available)
 *   gain vs rainfed  = selected yield - yield of the RAINFED candidate under the SAME weather (the server evaluates it in every search)
 *   grain per m3     = gain vs rainfed (kg/ha) / (selected irrigation mm x 10 m3/ha), i.e. the extra simulated grain per cubic metre of irrigation water
 * The NORMAL reference is a different weather scenario, so it is never used for these differences.
 */
import type { CandidateEvaluation, OptimizationReport, StrategyRun } from '../contracts/decisionApi'
import { STAGE_LABEL, stageBoundaries, stageForDap } from '../viz/stage'

export const M3_PER_MM_HA = 10

export interface CalendarEvent {
  date: string
  dap: number
  grossMm: number
  stage: string
}

export interface DecisionSummary {
  chosen: StrategyRun | null
  chosenLabel: 'selected' | 'user' | null
  rainfed: CandidateEvaluation | null
  waterSavedMm: number | null
  waterSavedPct: number | null
  waterSavedM3Ha: number | null
  yieldRetainedPct: number | null
  yieldDiffVsBaseline: number | null
  gainVsRainfed: number | null
  grainPerM3: number | null
  profitVsBaseline: number | null
  profitVsRainfed: number | null
  calendar: CalendarEvent[]
}

/** The rainfed candidate evaluated under the same weather as the search (null if it failed or is absent). */
export function rainfedCandidate(r: OptimizationReport): CandidateEvaluation | null {
  return r.candidates.find((c) => c.strategy.method === 'rainfed' && c.status === 'EVALUATED' && c.outcome !== null) ?? null
}

/** Irrigation events of a run with the derived visual stage of the crop on that day (viz/stage.ts: a display convention). */
export function irrigationCalendar(run: StrategyRun): CalendarEvent[] {
  const b = stageBoundaries(run.result)
  return run.irrigation_events.map((e) => ({ date: e.date, dap: e.day_after_planting, grossMm: e.gross_mm, stage: STAGE_LABEL[stageForDap(e.day_after_planting, b)] }))
}

export function decisionSummary(r: OptimizationReport): DecisionSummary {
  const chosen = r.selected ?? r.user
  const chosenLabel = r.selected ? 'selected' : r.user ? 'user' : null
  const rainfed = rainfedCandidate(r)
  const base = r.baseline.outcome
  const out: DecisionSummary = {
    chosen, chosenLabel, rainfed,
    waterSavedMm: null, waterSavedPct: null, waterSavedM3Ha: null, yieldRetainedPct: null, yieldDiffVsBaseline: null,
    gainVsRainfed: null, grainPerM3: null, profitVsBaseline: null, profitVsRainfed: null, calendar: [],
  }
  if (!chosen) return out
  const c = chosen.outcome
  out.waterSavedMm = base.irrigation_gross_mm - c.irrigation_gross_mm
  out.waterSavedPct = base.irrigation_gross_mm > 0 ? (out.waterSavedMm / base.irrigation_gross_mm) * 100 : null
  out.waterSavedM3Ha = out.waterSavedMm * M3_PER_MM_HA
  out.yieldRetainedPct = r.baseline_yield_t_ha > 0 ? (c.yield_t_ha / r.baseline_yield_t_ha) * 100 : null
  out.yieldDiffVsBaseline = c.yield_t_ha - base.yield_t_ha
  out.profitVsBaseline = chosen.economics.profit_per_ha_usd - r.baseline.economics.profit_per_ha_usd
  if (rainfed?.outcome) {
    out.gainVsRainfed = c.yield_t_ha - rainfed.outcome.yield_t_ha
    out.grainPerM3 = c.irrigation_gross_mm > 0 ? (out.gainVsRainfed * 1000) / (c.irrigation_gross_mm * M3_PER_MM_HA) : null
    if (rainfed.economics) out.profitVsRainfed = chosen.economics.profit_per_ha_usd - rainfed.economics.profit_per_ha_usd
  }
  out.calendar = irrigationCalendar(chosen)
  return out
}
