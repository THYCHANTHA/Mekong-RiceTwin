import { useState, type FormEvent } from 'react'
import type { EconomicsInputs } from '../contracts/comparisonApi'
import type { IrrigationWaterCost, OptimizationReport } from '../contracts/decisionApi'
import { fmt, fmtUsd, type RunEntry } from './decisionData'

interface Props {
  report: OptimizationReport
  entries: RunEntry[]
  onApplyEconomics: (e: EconomicsInputs, w: IrrigationWaterCost) => void
  busy: boolean
  error: string | null
}

const FIELDS: Array<[keyof EconomicsInputs, string]> = [
  ['price_per_kg_usd', 'Selling price (USD/kg)'], ['seed_cost_per_ha_usd', 'Seed (USD/ha)'], ['fertilizer_cost_per_ha_usd', 'Fertilizer (USD/ha)'],
  ['labor_cost_per_ha_usd', 'Labor (USD/ha)'], ['irrigation_cost_per_ha_usd', 'Fixed irrigation (USD/ha)'], ['other_cost_per_ha_usd', 'Other (USD/ha)'], ['area_ha', 'Area (ha)'],
]

/**
 * Side-by-side comparison of every executed strategy, including NORMAL (Day 8 baseline: rainfed, recorded weather). Values and the differences vs NORMAL are the
 * server's (`deltas_vs_normal`). The economic assumptions are shared by all strategies and editable; applying them re-runs the report from the server cache.
 */
export function IrrigationComparison({ report: r, entries, onApplyEconomics, busy, error }: Props) {
  const [eco, setEco] = useState<EconomicsInputs>(r.economics_inputs)
  const [water, setWater] = useState<number>(r.water_cost.cost_per_mm_per_ha_usd)
  const [formError, setFormError] = useState<string | null>(null)
  const submit = (e: FormEvent) => {
    e.preventDefault()
    const bad = FIELDS.find(([k]) => !(Number(eco[k]) >= 0)) ?? (eco.area_ha > 0 ? undefined : FIELDS[6])
    if (bad || !(water >= 0)) return setFormError(`Please enter a valid non-negative number for ${bad ? bad[1] : 'water cost'}.`)
    setFormError(null)
    onApplyEconomics(eco, { cost_per_mm_per_ha_usd: water })
  }
  const delta = (en: RunEntry) => en.run.deltas_vs_normal.find((d) => d.id === 'dry_yield_t_ha')
  return (
    <section className="panel" aria-label="Comparison with NORMAL" data-testid="irrigation-comparison">
      <h3>Compare strategies (vs NORMAL)</h3>
      <div className="table-scroll">
        <table className="data-table" data-testid="comparison-table">
          <thead>
            <tr>
              <th>Strategy</th>
              <th>Weather</th>
              <th className="num">Yield t/ha</th>
              <th className="num">vs NORMAL</th>
              <th className="num">Irrigation mm</th>
              <th className="num">Mean ponding mm</th>
              <th className="num">WP kg/m3</th>
              <th className="num">Revenue</th>
              <th className="num">Irrigation cost</th>
              <th className="num">Other costs</th>
              <th className="num">Total cost</th>
              <th className="num">Net profit</th>
            </tr>
          </thead>
          <tbody>
            {entries.map((en) => {
              const d = delta(en)
              const e = en.run.economics_summary
              return (
                <tr key={en.key} data-testid={`comparison-row-${en.key}`}>
                  <td>{en.label}<div className="hint">{en.run.strategy.name}</div></td>
                  <td>{en.run.weather_scenario.toUpperCase()}</td>
                  <td className="num">{fmt(en.run.outcome.yield_t_ha, 3)}</td>
                  <td className="num">{d?.absolute === null || d?.absolute === undefined ? 'n/a' : `${d.absolute >= 0 ? '+' : ''}${d.absolute.toFixed(3)} (${d.percent === null ? 'n/a' : `${d.percent.toFixed(1)} %`})`}</td>
                  <td className="num">{fmt(en.run.outcome.irrigation_gross_mm, 1)}</td>
                  <td className="num">{fmt(en.run.outcome.mean_ponded_depth_mm, 1)}</td>
                  <td className="num">{fmt(en.run.outcome.water_productivity_kg_m3, 2)}</td>
                  <td className="num">{fmtUsd(e.estimated_revenue_usd)}</td>
                  <td className="num">{fmtUsd(e.irrigation_cost_usd)}</td>
                  <td className="num">{fmtUsd(e.other_farming_costs_usd)}</td>
                  <td className="num">{fmtUsd(e.estimated_total_cost_usd)}</td>
                  <td className="num" data-testid={`profit-${en.key}`}>{fmtUsd(e.estimated_net_profit_usd)}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      <p className="hint">{r.statements.find((s) => s.startsWith('ILLUSTRATIVE')) ?? ''} Same assumptions for every strategy{r.economics_inputs_are_defaults ? ' (default placeholders)' : ' (your values)'}.</p>
      <form onSubmit={submit} noValidate data-testid="economics-form">
        <fieldset>
          <legend>Economic assumptions (editable, shared by all strategies)</legend>
          <div className="row">
            {FIELDS.map(([k, label]) => (
              <label key={k} className="row">
                {label}
                <input type="number" step="any" value={String(eco[k])} data-testid={`eco-${k}`} onChange={(e) => setEco({ ...eco, [k]: Number(e.target.value) })} />
              </label>
            ))}
            <label className="row">
              Water (USD per mm per ha)
              <input type="number" step="any" value={water} data-testid="eco-water" onChange={(e) => setWater(Number(e.target.value))} />
            </label>
          </div>
          <div className="row">
            <button type="submit" disabled={busy} data-testid="eco-apply">{busy ? 'Recalculating...' : 'Apply assumptions'}</button>
            {formError && <span className="form-error" role="alert">{formError}</span>}
            {error && <span className="form-error" role="alert" data-testid="eco-error">{error}</span>}
          </div>
        </fieldset>
      </form>
    </section>
  )
}
