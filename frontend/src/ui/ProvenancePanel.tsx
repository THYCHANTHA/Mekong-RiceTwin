import type { SimulationEnvelope } from '../contracts/simulationApi'
import { fmtDate, fmtMm } from '../viz/format'

const short = (h: string) => `${h.slice(0, 10)}…`

/** The one-line label that is always visible above the scene: what produced the numbers, and its status. */
export function ProvenanceBadge({ envelope }: { envelope: SimulationEnvelope }) {
  const p = envelope.provenance
  const text = p.is_synthetic ? 'SYNTHETIC DEMONSTRATION · no crop model was run' : `LOCAL SCIENTIFIC SIMULATION · ${p.engine_name} ${p.engine_version} · ${p.model_status}`
  return (
    <span className={`prov-badge ${p.is_synthetic ? 'prov-synthetic' : 'prov-scientific'}`} data-testid="provenance-badge" data-source={p.source} data-synthetic={String(p.is_synthetic)}>
      {text}
    </span>
  )
}

/** Full provenance, model status, seasonal summary and limitations. Everything is copied from the server's envelope; nothing is computed here. */
export function ProvenancePanel({ envelope }: { envelope: SimulationEnvelope }) {
  const p = envelope.provenance
  const r = envelope.result
  const s = r.summary
  return (
    <details className="provenance" open data-testid="provenance-panel">
      <summary>Model provenance</summary>
      <dl>
        <dt>Source</dt>
        <dd data-testid="prov-source">{p.source_label}</dd>
        <dt>Model status</dt>
        <dd data-testid="model-status">
          {p.model_status} &middot; {p.calibration_status}
        </dd>
        <dt>Engine</dt>
        <dd data-testid="prov-engine">
          {p.engine_name} {p.engine_version}
          {p.official_fao ? '' : ' (not the official FAO software)'}
        </dd>
        <dt>Scenario</dt>
        <dd data-testid="prov-scenario">{p.scenario_id}</dd>
        <dt>Weather</dt>
        <dd title={p.weather_series_sha256}>
          {p.weather_dataset_id} &middot; {short(p.weather_series_sha256)}
        </dd>
        <dt>Weather window</dt>
        <dd>
          {fmtDate(p.simulation_start)} &ndash; {fmtDate(p.simulation_end)}
        </dd>
        <dt>Simulation</dt>
        <dd title={envelope.simulation_id} data-testid="prov-id">
          {envelope.simulation_id} {envelope.cached ? '(served from cache)' : '(computed now)'}
        </dd>
        <dt>Result hash</dt>
        <dd title={p.result_sha256}>{short(p.result_sha256)}</dd>
      </dl>
      <h4>Season summary</h4>
      <table data-testid="season-summary">
        <tbody>
          <tr>
            <th scope="row">Season length</th>
            <td>{s.season_length_days} days</td>
          </tr>
          <tr>
            <th scope="row">Rain / ET / runoff</th>
            <td>
              {fmtMm(s.rain_mm)} / {fmtMm(s.evapotranspiration_mm)} / {fmtMm(s.runoff_mm)}
            </td>
          </tr>
          {p.is_synthetic ? (
            <tr>
              <th scope="row">Yield</th>
              <td data-testid="season-yield">not shown: synthetic numbers have no agronomic meaning</td>
            </tr>
          ) : (
            <tr>
              <th scope="row">Dry yield</th>
              <td data-testid="season-yield">{s.dry_yield_t_ha.toFixed(2)} t/ha (potential-level, uncalibrated; not a forecast)</td>
            </tr>
          )}
        </tbody>
      </table>
      <h4>Limitations</h4>
      <ul data-testid="limitations">
        {p.limitations.map((l, i) => (
          <li key={i}>{l}</li>
        ))}
      </ul>
      <p className="prov-license">{p.license_note}</p>
    </details>
  )
}
