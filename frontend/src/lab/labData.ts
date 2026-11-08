import type { ComparisonReport, MetricDelta, MetricValue, ScenarioOutcome, SeriesChannel } from '../contracts/comparisonApi'
import type { ScenarioId } from '../contracts/simulationApi'

/** Visual identity of each scenario. The colour follows the SCENARIO (never its rank), is the same in every chart, and comes with a dash style so identity never rests on colour alone. */
export const SCENARIO_STYLE: Record<ScenarioId, { name: string; short: string; cssVar: string; dash: string; kindLabel: string }> = {
  normal: { name: 'NORMAL', short: 'Normal', cssVar: 'var(--sc-normal)', dash: '', kindLabel: 'Baseline reference' },
  drought: { name: 'DROUGHT', short: 'Drought', cssVar: 'var(--sc-drought)', dash: '7 4', kindLabel: 'Stress test' },
  excess_water: { name: 'EXCESS WATER', short: 'Excess water', cssVar: 'var(--sc-excess)', dash: '2 3', kindLabel: 'Stress test' },
}

export const outcomeOf = (r: ComparisonReport, id: ScenarioId): ScenarioOutcome | undefined => r.outcomes.find((o) => o.manifest.scenario_id === id)

export function metricOf(o: ScenarioOutcome, id: string): MetricValue | undefined {
  return o.metrics.find((m) => m.id === id)
}

export function deltaOf(o: ScenarioOutcome, id: string): MetricDelta | undefined {
  return o.deltas_vs_normal.find((d) => d.id === id)
}

export function channelOf(r: ComparisonReport, id: string): SeriesChannel {
  const c = r.series.channels.find((x) => x.id === id)
  if (!c) throw new Error(`the report has no series channel "${id}"`)
  return c
}

/** Position of a calendar date on the aligned date axis (-1 when the date is not on it). */
export const axisIndex = (r: ComparisonReport, date: string): number => r.series.dates.indexOf(date)

/** Same-date values of one channel for every scenario (null = the scenario has no record for that date). Read from the aligned series, never by raw position of another array. */
export function readoutAtDate(r: ComparisonReport, channelId: string, date: string): Array<{ scenario: ScenarioId; value: number | null }> {
  const i = axisIndex(r, date)
  return channelOf(r, channelId).by_scenario.map((v) => ({ scenario: v.scenario_id, value: i < 0 ? null : v.values[i] }))
}

export interface BarGroup {
  id: string
  label: string
  unit: string
  bars: Array<{ scenario: ScenarioId; value: number | null; deltaPercent: number | null; reason: string | null }>
}

/** One group per metric, one bar per scenario, taken from the report's metrics (and its deltas) as they are. */
export function metricGroups(r: ComparisonReport, ids: readonly string[], labels: Record<string, string> = {}): BarGroup[] {
  return ids.map((id) => {
    const sample = r.outcomes[0] && metricOf(r.outcomes[0], id)
    return {
      id,
      label: labels[id] ?? sample?.label ?? id,
      unit: sample?.unit ?? '',
      bars: r.outcomes.map((o) => {
        const m = metricOf(o, id)
        const d = deltaOf(o, id)
        return { scenario: o.manifest.scenario_id, value: m?.available ? m.value : null, deltaPercent: d?.percent ?? null, reason: m?.available ? null : (m?.unavailable_reason ?? 'unavailable') }
      }),
    }
  })
}

export const WATER_BALANCE_IDS = ['total_rainfall_mm', 'total_evapotranspiration_mm', 'total_runoff_mm', 'total_deep_percolation_mm'] as const
export const WATER_BALANCE_LABELS: Record<string, string> = {
  total_rainfall_mm: 'Rainfall (in)',
  total_evapotranspiration_mm: 'ET = Tr + Es (out)',
  total_runoff_mm: 'Runoff (out)',
  total_deep_percolation_mm: 'Deep percolation (out)',
}

export function economicsGroups(r: ComparisonReport): BarGroup[] {
  const pick = (id: string, label: string, get: (o: ScenarioOutcome) => number | null): BarGroup => ({
    id,
    label,
    unit: 'USD',
    bars: r.outcomes.map((o) => ({ scenario: o.manifest.scenario_id, value: get(o), deltaPercent: null, reason: null })),
  })
  return [
    pick('gross_revenue_usd', 'Gross revenue', (o) => o.economics.gross_revenue_usd),
    pick('total_cost_usd', 'Total estimated cost', (o) => o.economics.total_cost_usd),
    pick('profit_usd', 'Estimated profit', (o) => o.economics.profit_usd),
  ]
}

/** Dry-yield difference text for the scenario selector ("-52.3 %", or the reason it is unavailable). */
export function yieldDeltaText(o: ScenarioOutcome): string {
  const d = deltaOf(o, 'dry_yield_t_ha')
  if (!d || d.percent === null) return d?.percent_unavailable_reason ?? 'n/a'
  const p = d.percent
  return `${p > 0 ? '+' : ''}${Math.abs(p) >= 100 ? p.toFixed(0) : p.toFixed(1)} %`
}
