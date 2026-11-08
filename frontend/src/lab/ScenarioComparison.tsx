import type { ComparisonReport } from '../contracts/comparisonApi'
import { formatDelta, formatMetric } from './AgriculturalKPIs'
import { SCENARIO_STYLE, deltaOf, metricOf } from './labData'

const short = (h: string) => `${h.slice(0, 10)}…`

/** Every metric for every scenario in one table (a text alternative to the charts), with the difference from NORMAL. Unavailable cells say so and carry the reason. */
export function ScenarioComparison({ report }: { report: ComparisonReport }) {
  const first = report.outcomes[0]
  return (
    <section className="comparison" aria-label="Scenario comparison table" data-testid="comparison-table">
      <h3>All metrics, every scenario</h3>
      <div className="table-scroll">
        <table>
          <thead>
            <tr>
              <th scope="col">Metric</th>
              {report.outcomes.map((o) => (
                <th scope="col" key={o.manifest.scenario_id}>
                  <svg width="22" height="8" aria-hidden="true">
                    <line x1="0" x2="22" y1="4" y2="4" stroke={SCENARIO_STYLE[o.manifest.scenario_id].cssVar} strokeWidth="3" strokeDasharray={SCENARIO_STYLE[o.manifest.scenario_id].dash || undefined} />
                  </svg>{' '}
                  {o.manifest.name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {first.metrics.map((m0) => (
              <tr key={m0.id} data-testid={`cmp-row-${m0.id}`}>
                <th scope="row" title={m0.definition}>
                  {m0.label}
                </th>
                {report.outcomes.map((o) => {
                  const m = metricOf(o, m0.id)!
                  const id = o.manifest.scenario_id
                  return (
                    <td key={id} data-testid={`cmp-${m0.id}-${id}`} data-available={String(m.available)} title={m.available ? undefined : (m.unavailable_reason ?? undefined)}>
                      <span className="cell-value">{formatMetric(m)}</span>
                      <span className="cell-delta">{formatDelta(deltaOf(o, m0.id), id === 'normal')}</span>
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <details className="manifest" data-testid="manifest-panel">
        <summary>Scenario configuration and provenance (manifest {short(report.manifest.manifest_sha256)})</summary>
        <p>
          Engine: <strong>{report.manifest.engine_name} {report.manifest.engine_version}</strong> &middot; model status PROVISIONAL &middot; weather dataset {report.manifest.dataset_id}
        </p>
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th scope="col">Scenario</th>
                <th scope="col">Rainfall transformation</th>
                <th scope="col">Original weather hash</th>
                <th scope="col">Transformed weather hash</th>
                <th scope="col">Input hash</th>
                <th scope="col">Result hash</th>
                <th scope="col">Planting / weather window</th>
              </tr>
            </thead>
            <tbody>
              {report.manifest.entries.map((e) => (
                <tr key={e.scenario_id} data-testid={`manifest-${e.scenario_id}`}>
                  <th scope="row">{e.name}</th>
                  <td>
                    {e.rainfall_transformation.description}
                    {e.transformation_first_date && (
                      <>
                        {' '}
                        ({e.transformation_first_date} to {e.transformation_last_date})
                      </>
                    )}
                  </td>
                  <td title={e.original_weather_sha256}>{short(e.original_weather_sha256)}</td>
                  <td title={e.transformed_weather_sha256} data-testid={`manifest-${e.scenario_id}-transformed`}>
                    {short(e.transformed_weather_sha256)}
                  </td>
                  <td title={e.input_sha256}>{short(e.input_sha256)}</td>
                  <td title={e.result_sha256}>{short(e.result_sha256)}</td>
                  <td>
                    {e.planting_date} / {e.simulation_start} to {e.simulation_end}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </section>
  )
}
