import { useState } from 'react'
import type { ComparisonReport, EconomicsInputs } from '../contracts/comparisonApi'
import { GroupedBarChart } from './GroupedBarChart'
import { SCENARIO_STYLE, economicsGroups } from './labData'
import { fmtNumber } from './chartMath'

export const ECON_FIELDS: ReadonlyArray<{ key: keyof EconomicsInputs; label: string; unit: string; testId: string }> = [
  { key: 'price_per_kg_usd', label: 'Selling price', unit: 'USD/kg', testId: 'econ-price' },
  { key: 'seed_cost_per_ha_usd', label: 'Seed cost', unit: 'USD/ha', testId: 'econ-seed' },
  { key: 'fertilizer_cost_per_ha_usd', label: 'Fertilizer cost', unit: 'USD/ha', testId: 'econ-fertilizer' },
  { key: 'labor_cost_per_ha_usd', label: 'Labor cost', unit: 'USD/ha', testId: 'econ-labor' },
  { key: 'irrigation_cost_per_ha_usd', label: 'Irrigation cost', unit: 'USD/ha', testId: 'econ-irrigation' },
  { key: 'other_cost_per_ha_usd', label: 'Other operating expenses', unit: 'USD/ha', testId: 'econ-other' },
  { key: 'area_ha', label: 'Area', unit: 'ha', testId: 'econ-area' },
]

/** Parses the form text into inputs. Returns the error text for the first invalid field (the server validates again; this only avoids a pointless request). */
export function parseEconomicsForm(values: Record<string, string>, basis: 'dry' | 'fresh'): { inputs: EconomicsInputs | null; error: string | null } {
  const out: Record<string, number | string> = { currency: 'USD', yield_basis: basis }
  for (const f of ECON_FIELDS) {
    const raw = (values[f.key] ?? '').trim()
    const v = Number(raw)
    if (raw === '' || !Number.isFinite(v)) return { inputs: null, error: `${f.label} must be a number` }
    if (f.key === 'area_ha' ? v <= 0 : v < 0) return { inputs: null, error: `${f.label} must be ${f.key === 'area_ha' ? 'greater than zero' : 'zero or more'}` }
    out[f.key] = v
  }
  return { inputs: out as unknown as EconomicsInputs, error: null }
}

interface Props {
  report: ComparisonReport
  onApply: (inputs: EconomicsInputs) => void
  busy: boolean
  error: string | null
}

/**
 * Illustrative economics: revenue = harvest quantity x price; profit = revenue - costs. Every assumption is an editable input; the arithmetic is done on the server and is
 * shown here as returned. Always labelled as an illustrative estimate, never as real farm profit.
 */
export function EconomicsComparison({ report, onApply, busy, error }: Props) {
  const inputs = report.economics_inputs
  const initial = Object.fromEntries(ECON_FIELDS.map((f) => [f.key, String(inputs[f.key])]))
  const [values, setValues] = useState<Record<string, string>>(initial)
  const [basis, setBasis] = useState<'dry' | 'fresh'>(inputs.yield_basis)
  const [localError, setLocalError] = useState<string | null>(null)
  const apply = () => {
    const r = parseEconomicsForm(values, basis)
    setLocalError(r.error)
    if (r.inputs) onApply(r.inputs)
  }
  return (
    <section className="economics" aria-label="Illustrative economics" data-testid="economics">
      <h3>Illustrative economics (USD)</h3>
      <p className="econ-statement" data-testid="econ-statement" role="note">
        {report.outcomes[0].economics.statement}
        {report.economics_inputs_are_defaults ? ' The prices below are ILLUSTRATIVE PLACEHOLDERS, not market data.' : ' The prices below were set by you.'}
      </p>
      <GroupedBarChart testId="chart-economics" title="Revenue, cost and profit" description="estimated gross revenue, total cost and profit for each scenario, in US dollars" groups={economicsGroups(report)} digits={0} />
      <div className="table-scroll">
        <table data-testid="econ-table">
          <thead>
            <tr>
              <th scope="col">USD</th>
              {report.outcomes.map((o) => (
                <th scope="col" key={o.manifest.scenario_id}>
                  {o.manifest.name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {[
              ['Harvest quantity (kg)', (o: (typeof report.outcomes)[number]) => o.economics.harvest_quantity_kg, 'qty'],
              ['Gross revenue', (o: (typeof report.outcomes)[number]) => o.economics.gross_revenue_usd, 'revenue'],
              ['Total estimated cost', (o: (typeof report.outcomes)[number]) => o.economics.total_cost_usd, 'cost'],
              ['Estimated profit', (o: (typeof report.outcomes)[number]) => o.economics.profit_usd, 'profit'],
              ['Estimated profit per hectare', (o: (typeof report.outcomes)[number]) => o.economics.profit_per_ha_usd, 'profit-ha'],
            ].map(([label, get, key]) => (
              <tr key={key as string}>
                <th scope="row">{label as string}</th>
                {report.outcomes.map((o) => (
                  <td key={o.manifest.scenario_id} data-testid={`econ-${key as string}-${o.manifest.scenario_id}`} data-raw={(get as (o: unknown) => number)(o)}>
                    {fmtNumber((get as (o: unknown) => number)(o), 0)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <details className="assumptions" open>
        <summary>Assumptions (editable)</summary>
        <form
          noValidate
          onSubmit={(e) => {
            e.preventDefault()
            apply()
          }}
          data-testid="econ-form"
        >
          {ECON_FIELDS.map((f) => (
            <label key={f.key}>
              {f.label} <span className="unit">({f.unit})</span>
              <input type="number" step="any" min="0" value={values[f.key]} data-testid={f.testId} onChange={(e) => setValues((v) => ({ ...v, [f.key]: e.target.value }))} disabled={busy} />
            </label>
          ))}
          <label>
            Yield sold
            <select value={basis} onChange={(e) => setBasis(e.target.value as 'dry' | 'fresh')} data-testid="econ-basis" disabled={busy}>
              <option value="dry">dry grain yield</option>
              <option value="fresh">fresh-weight yield</option>
            </select>
          </label>
          <button type="submit" disabled={busy} data-testid="econ-apply">
            {busy ? 'Recalculating...' : 'Apply assumptions'}
          </button>
        </form>
        {(localError || error) && (
          <p className="form-error" role="alert" data-testid="econ-error">
            {localError ?? error}
          </p>
        )}
        <p className="formulas">Formulas: {report.outcomes[0].economics.formulas.join(' | ')}</p>
        <p className="formulas">Costs are per hectare, applied equally to all scenarios (management is not changed between them); the modelled baseline is rainfed, so the irrigation cost defaults to 0. Scenarios: {report.outcomes.map((o) => SCENARIO_STYLE[o.manifest.scenario_id].name).join(', ')}.</p>
      </details>
    </section>
  )
}
