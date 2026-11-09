import type { StrategyRun } from '../contracts/decisionApi'
import { useSimulation } from '../sim/SimulationContext'
import { fmt, scheduleText } from './decisionData'

/** Everything about the strategy currently driving the farm: configuration, provenance, hashes, the engine's applied irrigation events and the selected day's outputs. */
export function StrategyInspector({ run, label }: { run: StrategyRun; label: string }) {
  const { scene, dispatch, result } = useSimulation()
  const s = run.strategy
  const sci = scene.scientific
  return (
    <section className="panel" aria-label="Strategy inspector" data-testid="strategy-inspector" data-strategy={s.strategy_id} data-result={run.result.result_sha256}>
      <h3>{label}: {s.name}</h3>
      <dl className="kv">
        <dt>Method</dt>
        <dd data-testid="inspector-method">{s.method}</dd>
        <dt>Settings</dt>
        <dd>{scheduleText(s)}</dd>
        <dt>Seasonal cap</dt>
        <dd>{s.season_water_budget_mm === null ? 'none' : `${s.season_water_budget_mm} mm (engine-enforced)`}</dd>
        <dt>Efficiency</dt>
        <dd>{s.application_efficiency_pct} %</dd>
        <dt>Origin</dt>
        <dd>{s.provenance.origin} / {s.provenance.family}: {s.provenance.note}</dd>
        <dt>Weather</dt>
        <dd>{run.weather_scenario.toUpperCase()} · series {run.result.weather_series_sha256.slice(0, 16)}…</dd>
        <dt>Engine</dt>
        <dd>{run.provenance.engine_name} {run.provenance.engine_version} · {run.provenance.model_status}</dd>
        <dt>Input / result</dt>
        <dd className="mono">{run.result.input_sha256.slice(0, 16)}… / {run.result.result_sha256.slice(0, 16)}…</dd>
        <dt>Season</dt>
        <dd data-testid="inspector-season">
          {fmt(run.outcome.yield_t_ha, 3)} t/ha · {fmt(run.outcome.irrigation_gross_mm, 1)} mm irrigation in {run.outcome.irrigation_event_count} events
          {run.outcome.planned_irrigation_mm !== null && ` (${run.outcome.planned_irrigation_mm} mm planned)`}
          {run.outcome.season_cap_reached && ' · seasonal cap reached'}
        </dd>
      </dl>
      <h4>Selected day (field average)</h4>
      <dl className="kv" data-testid="inspector-day" data-date={sci.date}>
        <dt>Date</dt>
        <dd>{sci.date} (day {sci.daysAfterPlanting} after planting)</dd>
        <dt>Irrigation</dt>
        <dd data-testid="inspector-day-irrigation" data-mm={sci.irrigationGrossMm}>{sci.irrigationGrossMm > 0 ? `${fmt(sci.irrigationGrossMm, 1)} mm gross (${fmt(sci.irrigationToFieldMm, 1)} mm into the field)` : 'none'}</dd>
        <dt>Rain</dt>
        <dd>{fmt(sci.rainMm, 1)} mm</dd>
        <dt>Ponded water</dt>
        <dd>{fmt(sci.pondedWaterMm, 1)} mm</dd>
        <dt>Canopy / biomass</dt>
        <dd>{fmt(sci.canopyCoverFraction * 100, 0)} % · {fmt(sci.biomassGm2, 0)} g/m2</dd>
      </dl>
      <h4>Irrigation events applied by the engine ({run.irrigation_events.length})</h4>
      {run.irrigation_events.length === 0 ? (
        <p className="hint">None (no irrigation was applied).</p>
      ) : (
        <div className="row" data-testid="inspector-events">
          {run.irrigation_events.map((e) => (
            <button key={e.date} type="button" className="tag" title="Go to this day" data-testid="inspector-event"
              onClick={() => dispatch({ type: 'select', index: result.daily.dates.indexOf(e.date) })}>
              {e.date.slice(5)} · {e.gross_mm.toFixed(1)} mm
            </button>
          ))}
        </div>
      )}
      <p className="hint">Plots in the 3D farm are subdivisions of ONE field-average result: every plot shows the same irrigation and ponding.</p>
    </section>
  )
}
