import { useState } from 'react'
import type { ComparisonReport, ScenarioOutcome } from '../contracts/comparisonApi'
import type { ScenarioId } from '../contracts/simulationApi'
import { cumulative } from '../twin/dailyTwin'
import { DailyChart } from '../twin/DailyChart'
import { fmtNumber } from './chartMath'
import { SCENARIO_STYLE, outcomeOf } from './labData'
import { describeSettings, settingsOfReport } from './labSettings'
import { RUN_ROWS, byDap, maxDap } from './runMetrics'

export interface KeptRun {
  key: string
  label: string
  report: ComparisonReport
}

const RUN_STYLE = [
  { color: 'var(--sc-normal)', dash: '' },
  { color: 'var(--sc-drought)', dash: '7 4' },
  { color: 'var(--sc-excess)', dash: '2 3' },
  { color: 'var(--ripening-line)', dash: '10 3 2 3' },
]

const fmt = (v: number | null, digits: number) => (v === null ? 'not available' : fmtNumber(v, digits))

/** Factual sentences from the compared numbers; no cause is claimed beyond what the model inputs differ in. */
export function explainDifference(a: { label: string; outcome: ScenarioOutcome }, b: { label: string; outcome: ScenarioOutcome }): string[] {
  const row = (id: string) => RUN_ROWS.find((r) => r.id === id)!
  const va = (id: string) => row(id).value(a.outcome)
  const vb = (id: string) => row(id).value(b.outcome)
  const out: string[] = []
  const ya = va('yield'), yb = vb('yield')
  if (ya !== null && yb !== null) {
    const pct = ya !== 0 ? ((yb - ya) / ya) * 100 : null
    out.push(`${b.label} gives ${fmtNumber(yb, 2)} t/ha against ${fmtNumber(ya, 2)} t/ha for ${a.label}${pct === null ? '' : ` (${pct >= 0 ? '+' : ''}${fmtNumber(pct, 1)} %)`}.`)
  }
  const ra = va('rain'), rb = vb('rain')
  if (ra !== null && rb !== null) out.push(`Season rainfall differs by ${fmtNumber(rb - ra, 0)} mm (${fmtNumber(rb, 0)} vs ${fmtNumber(ra, 0)} mm).`)
  const ta = va('tr_achieved'), tb = vb('tr_achieved')
  if (ta !== null && tb !== null) {
    out.push(Math.abs(tb - ta) < 1
      ? `Both crops transpired about the same share of their potential (${fmtNumber(ta, 0)} %), so water stress does not explain a yield difference.`
      : `Transpiration achieved: ${fmtNumber(tb, 0)} % vs ${fmtNumber(ta, 0)} % of potential; in this model, lower values mean water stress and lower biomass.`)
  }
  const da = va('duration'), db = vb('duration')
  if (da !== null && db !== null && da !== db) out.push(`Crop duration differs: ${fmtNumber(db, 0)} vs ${fmtNumber(da, 0)} days.`)
  const ya_ = a.outcome.manifest.planting_date.slice(0, 4), yb_ = b.outcome.manifest.planting_date.slice(0, 4)
  if (ya_ !== yb_) out.push(`The planting years differ (${yb_} vs ${ya_}): the engine raises water productivity slightly with each year's CO2 concentration, which changes yield even without water stress (docs/robustness).`)
  out.push('These are responses of the PROVISIONAL model to its inputs, not field-validated or guaranteed outcomes.')
  return out
}

/** Day 13: compare kept Scenario Lab runs (different planting dates, crops or economics) for ONE weather scenario. */
export function RunComparison({ runs, onRemove }: { runs: readonly KeptRun[]; onRemove: (key: string) => void }) {
  const [scenario, setScenario] = useState<ScenarioId>('normal')
  const rows = runs.map((r) => ({ run: r, outcome: outcomeOf(r.report, scenario) ?? null }))
  const present = rows.filter((x): x is { run: KeptRun; outcome: ScenarioOutcome } => x.outcome !== null)
  const n = maxDap(present.map((p) => p.outcome.result))
  const dapLabels = Array.from({ length: n }, (_, i) => `DAP ${i + 1}`)
  const series = (pick: (o: ScenarioOutcome) => number[], scale = 1) =>
    present.map((p) => {
      const k = runs.indexOf(p.run)
      return { id: p.run.key, label: p.run.label, values: byDap(p.outcome.result, pick(p.outcome).map((v) => v * scale), n), color: RUN_STYLE[k % RUN_STYLE.length].color, dash: RUN_STYLE[k % RUN_STYLE.length].dash }
    })
  const base = present[0]

  return (
    <section className="panel run-comparison" aria-label="Compare runs" data-testid="run-comparison">
      <h3>Compare runs</h3>
      <p className="field-hint">
        Each kept run is a separate server comparison with its own settings. Values are for one weather scenario at a time; daily curves are aligned by days after
        planting, so runs with different planting dates are compared over the same crop age.
      </p>
      <div className="run-compare-bar">
        <label className="row">
          Weather scenario
          <select value={scenario} onChange={(e) => setScenario(e.target.value as ScenarioId)} data-testid="compare-scenario">
            {(['normal', 'drought', 'excess_water'] as ScenarioId[]).map((id) => (
              <option key={id} value={id}>
                {SCENARIO_STYLE[id].name}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="table-scroll">
        <table className="compare-table" data-testid="compare-table">
          <thead>
            <tr>
              <th scope="col">Metric</th>
              {rows.map(({ run }, k) => (
                <th scope="col" key={run.key} data-testid={`compare-col-${run.key}`}>
                  <span className="run-swatch" style={{ background: RUN_STYLE[k % RUN_STYLE.length].color }} aria-hidden="true" /> {run.label}
                  <div className="field-hint">{describeSettings(settingsOfReport(run.report))}</div>
                  <button type="button" className="link-button" onClick={() => onRemove(run.key)} data-testid={`compare-remove-${run.key}`} aria-label={`Remove ${run.label} from the comparison`}>
                    remove
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {RUN_ROWS.map((row) => (
              <tr key={row.id} title={`Source: ${row.source}`}>
                <th scope="row">
                  {row.label} <span className="chart-unit">({row.unit})</span>
                </th>
                {rows.map(({ run, outcome }) => {
                  if (!outcome) return <td key={run.key} className="muted">not run</td>
                  const v = row.value(outcome)
                  const b = base && base.run.key !== run.key ? row.value(base.outcome) : null
                  const d = v !== null && b !== null ? v - b : null
                  return (
                    <td key={run.key} data-testid={`compare-${row.id}-${run.key}`} data-value={v ?? ''}>
                      {fmt(v, row.digits)}
                      {d !== null && <span className="delta-note"> ({d >= 0 ? '+' : ''}{fmtNumber(d, row.digits)})</span>}
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {present.length >= 2 && (
        <ul className="run-explain" data-testid="compare-explain">
          {explainDifference({ label: present[0].run.label, outcome: present[0].outcome }, { label: present[1].run.label, outcome: present[1].outcome }).map((t) => (
            <li key={t}>{t}</li>
          ))}
        </ul>
      )}
      {present.length >= 1 && (
        <div className="twin-charts compare-charts">
          <DailyChart testId="compare-canopy" title="Canopy cover by crop age" unit="%" description="canopy cover of each kept run against days after planting" dates={dapLabels} xLabel={(i) => dapLabels[i]} series={series((o) => o.result.daily.crop.canopy_cover_fraction, 100)} selectedIndex={-1} digits={0} />
          <DailyChart testId="compare-biomass" title="Biomass by crop age" unit="g/m²" description="above-ground biomass of each kept run against days after planting" dates={dapLabels} xLabel={(i) => dapLabels[i]} series={series((o) => o.result.daily.crop.biomass_g_m2)} selectedIndex={-1} digits={0} />
          <DailyChart testId="compare-et" title="Cumulative evapotranspiration by crop age" unit="mm" description="running total of soil evaporation plus transpiration of each kept run against days after planting" dates={dapLabels} xLabel={(i) => dapLabels[i]} series={series((o) => cumulative(o.result.daily.water.soil_evaporation_mm.map((e, k) => e + o.result.daily.water.transpiration_mm[k])))} selectedIndex={-1} digits={0} />
        </div>
      )}
    </section>
  )
}
