import type { MetricDelta, MetricValue, ScenarioOutcome } from '../contracts/comparisonApi'
import { SCENARIO_STYLE, deltaOf, metricOf } from './labData'
import { fmtNumber, fmtPercent } from './chartMath'

export const KPI_IDS = [
  'dry_yield_t_ha', 'biomass_at_harvest_g_m2', 'crop_duration_days', 'total_rainfall_mm', 'total_evapotranspiration_mm', 'total_runoff_mm', 'total_deep_percolation_mm',
  'mean_ponded_depth_mm', 'max_ponded_depth_mm', 'et_water_productivity_kg_m3', 'irrigation_water_productivity_kg_m3',
] as const

export function formatMetric(m: MetricValue): string {
  if (!m.available || m.value === null) return 'unavailable'
  const digits = m.unit === 'days' || m.unit === 'days after planting' ? 0 : m.unit === 'fraction (0-1)' || m.unit === 'kg/m3' || m.unit === 't/ha' ? 2 : 1
  return `${fmtNumber(m.value, digits)} ${m.unit}`
}

export function formatDelta(d: MetricDelta | undefined, isNormal: boolean): string {
  if (isNormal) return 'reference'
  if (!d) return 'n/a'
  if (d.percent !== null) return `${fmtPercent(d.percent)} vs NORMAL`
  if (d.absolute !== null) return `${d.absolute > 0 ? '+' : ''}${fmtNumber(d.absolute, 1)} abs. (percent n/a)`
  return 'n/a'
}

/** The headline numbers of the ACTIVE scenario with their difference from NORMAL. An unavailable value is shown as such, with its reason. */
export function AgriculturalKPIs({ outcome }: { outcome: ScenarioOutcome }) {
  const id = outcome.manifest.scenario_id
  return (
    <section className="kpis" aria-label={`Key indicators: ${SCENARIO_STYLE[id].name}`} data-testid="kpis" data-scenario={id}>
      {KPI_IDS.map((mid) => {
        const m = metricOf(outcome, mid)
        if (!m) return null
        const d = deltaOf(outcome, mid)
        return (
          <div className={`kpi${m.available ? '' : ' kpi-unavailable'}`} key={mid} data-testid={`kpi-${mid}`} title={m.definition}>
            <span className="kpi-label">{m.label}</span>
            <span className="kpi-value" data-testid={`kpi-${mid}-value`} data-available={String(m.available)} data-raw={m.value ?? ''}>
              {formatMetric(m)}
            </span>
            {m.available ? (
              <span className="kpi-delta" data-testid={`kpi-${mid}-delta`}>
                {formatDelta(d, id === 'normal')}
              </span>
            ) : (
              <span className="kpi-reason" data-testid={`kpi-${mid}-reason`}>
                {m.unavailable_reason}
              </span>
            )}
          </div>
        )
      })}
    </section>
  )
}
