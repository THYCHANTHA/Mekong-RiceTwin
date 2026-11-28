/**
 * Day 13: values for comparing Scenario Lab runs and for the overview dashboard. Server metrics are read by id (with the server's own unavailable reason);
 * the only quantity derived here is seasonal transpiration / seasonal potential transpiration, a ratio of two engine outputs. Series of runs with different
 * planting dates are aligned by DAYS AFTER PLANTING, never by calendar date.
 */
import type { MetricValue, ScenarioOutcome } from '../contracts/comparisonApi'
import type { SimulationResult } from '../contracts/simulationResult'

export function metric(o: ScenarioOutcome, id: string): MetricValue | null {
  return o.metrics.find((m) => m.id === id) ?? null
}

/** Value of a server metric, or null when it is missing or marked unavailable by the server. */
export function metricValue(o: ScenarioOutcome, id: string): number | null {
  const m = metric(o, id)
  return m && m.available && m.value !== null ? m.value : null
}

/** Season transpiration achieved = sum(transpiration_mm) / sum(transpiration_potential_mm); null when the potential is zero. */
export function transpirationAchieved(r: SimulationResult): number | null {
  const tr = r.daily.water.transpiration_mm.reduce((a, b) => a + b, 0)
  const trx = r.daily.water.transpiration_potential_mm.reduce((a, b) => a + b, 0)
  return trx > 1e-9 ? tr / trx : null
}

export interface RunRow {
  id: string
  label: string
  unit: string
  digits: number
  /** Where the value comes from (shown as a tooltip). */
  source: string
  value: (o: ScenarioOutcome) => number | null
}

export const RUN_ROWS: readonly RunRow[] = [
  { id: 'yield', label: 'Dry yield', unit: 't/ha', digits: 2, source: 'server metric dry_yield_t_ha', value: (o) => metricValue(o, 'dry_yield_t_ha') },
  { id: 'biomass', label: 'Biomass at harvest', unit: 'g/m²', digits: 0, source: 'server metric biomass_at_harvest_g_m2', value: (o) => metricValue(o, 'biomass_at_harvest_g_m2') },
  { id: 'duration', label: 'Crop duration', unit: 'days', digits: 0, source: 'server metric crop_duration_days', value: (o) => metricValue(o, 'crop_duration_days') },
  { id: 'peak_cc', label: 'Peak canopy cover', unit: '%', digits: 0, source: 'server metric peak_canopy_cover_fraction x 100', value: (o) => { const v = metricValue(o, 'peak_canopy_cover_fraction'); return v === null ? null : v * 100 } },
  { id: 'rain', label: 'Season rainfall', unit: 'mm', digits: 0, source: 'server metric total_rainfall_mm', value: (o) => metricValue(o, 'total_rainfall_mm') },
  { id: 'irrigation', label: 'Season irrigation', unit: 'mm', digits: 0, source: 'server metric total_irrigation_mm', value: (o) => metricValue(o, 'total_irrigation_mm') },
  { id: 'et', label: 'Evapotranspiration', unit: 'mm', digits: 0, source: 'server metric total_evapotranspiration_mm', value: (o) => metricValue(o, 'total_evapotranspiration_mm') },
  { id: 'tr_achieved', label: 'Transpiration achieved', unit: '%', digits: 0, source: 'sum(transpiration_mm) / sum(transpiration_potential_mm) x 100 (water-stress indicator)', value: (o) => { const v = transpirationAchieved(o.result); return v === null ? null : v * 100 } },
  { id: 'wp_et', label: 'Water productivity (ET)', unit: 'kg/m³', digits: 2, source: 'server metric et_water_productivity_kg_m3', value: (o) => metricValue(o, 'et_water_productivity_kg_m3') },
  { id: 'profit', label: 'Illustrative profit', unit: 'USD/ha', digits: 0, source: 'server economics profit_per_ha_usd (placeholder prices)', value: (o) => o.economics.profit_per_ha_usd },
]

/** A daily series re-indexed by day after planting (index 0 = DAP 1); positions with no simulated day are null (a gap, never zero). */
export function byDap(r: SimulationResult, values: readonly number[], length: number): Array<number | null> {
  const out: Array<number | null> = Array.from({ length }, () => null)
  r.daily.crop.days_after_planting.forEach((d, i) => {
    if (d >= 1 && d <= length) out[d - 1] = values[i]
  })
  return out
}

export function maxDap(results: readonly SimulationResult[]): number {
  return Math.max(1, ...results.map((r) => Math.max(...r.daily.crop.days_after_planting)))
}
