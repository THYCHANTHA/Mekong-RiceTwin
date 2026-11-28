import type { OptimizationReport } from '../contracts/decisionApi'
import { fmt, fmtUsd } from './decisionData'
import { M3_PER_MM_HA, decisionSummary } from './decisionTradeoffs'

const signed = (v: number, d: number, unit: string) => `${v >= 0 ? '+' : '-'}${fmt(Math.abs(v), d)} ${unit}`
const signedUsd = (v: number) => `${v >= 0 ? '+' : '-'}${fmtUsd(Math.abs(v))}`

function Card({ label, value, sub, source, testId }: { label: string; value: string; sub?: string; source: string; testId: string }) {
  return (
    <div className="twin-stat" title={`Source: ${source}`}>
      <span className="twin-stat-label">{label}</span>
      <span className="twin-stat-value" data-testid={testId}>
        {value}
      </span>
      {sub && <span className="twin-stat-sub">{sub}</span>}
    </div>
  )
}

/**
 * Day 15: what the evaluation decided and what it trades off, at the top of the results. Values are report fields or named differences of them
 * (decisionSummary.ts); the server's explanation follows as written. A simulated experiment, not agricultural advice.
 */
export function DecisionSummary({ report: r }: { report: OptimizationReport }) {
  const s = decisionSummary(r)
  const chosen = s.chosen
  return (
    <section className="panel decision-summary" aria-label="Decision summary" data-testid="decision-summary" data-status={r.status}>
      <h3>
        Decision summary <span className="experiment-label">SIMULATED - NOT ADVICE</span>
      </h3>
      {chosen ? (
        <p className="ds-headline" data-testid="ds-headline">
          {s.chosenLabel === 'selected' ? 'Selected strategy' : 'Your strategy (no candidate met both constraints)'}: <strong>{chosen.strategy.name}</strong>, under{' '}
          {r.request.context.weather_scenario.toUpperCase().replace('_', ' ')} weather, {fmt(chosen.outcome.irrigation_gross_mm, 0)} mm of irrigation in{' '}
          {chosen.outcome.irrigation_event_count} event{chosen.outcome.irrigation_event_count === 1 ? '' : 's'}.
        </p>
      ) : (
        <p className="ds-headline" data-testid="ds-headline">
          <strong>No strategy is recommended by this evaluation:</strong> {r.status === 'NO_FEASIBLE_STRATEGY' ? 'no evaluated candidate met both the yield target and the water budget.' : 'the reference yield is zero, so the target is undefined.'} Nothing was relaxed.
        </p>
      )}

      {chosen && (
        <div className="twin-stats" data-testid="ds-cards">
          <Card label="Water saved vs full irrigation" value={s.waterSavedMm === null ? 'n/a' : `${fmt(s.waterSavedMm, 0)} mm`}
            sub={s.waterSavedMm === null ? undefined : `${s.waterSavedPct === null ? '' : `${fmt(s.waterSavedPct, 0)} % less · `}${fmt(s.waterSavedM3Ha!, 0)} m³/ha (1 mm = ${M3_PER_MM_HA} m³/ha)`}
            source="baseline.outcome.irrigation_gross_mm - chosen.outcome.irrigation_gross_mm" testId="ds-water-saved" />
          <Card label="Yield kept vs full irrigation" value={s.yieldRetainedPct === null ? 'n/a' : `${fmt(s.yieldRetainedPct, 1)} %`}
            sub={s.yieldDiffVsBaseline === null ? undefined : `${signed(s.yieldDiffVsBaseline, 2, 't/ha')} (target ${fmt(r.request.yield_retention_target * 100, 0)} %)`}
            source="chosen.outcome.yield_t_ha / baseline_yield_t_ha" testId="ds-yield-kept" />
          <Card label="Gain over rainfed (same weather)" value={s.gainVsRainfed === null ? 'not available' : signed(s.gainVsRainfed, 2, 't/ha')}
            sub={s.rainfed?.outcome ? `rainfed ${fmt(s.rainfed.outcome.yield_t_ha, 2)} t/ha with 0 mm` : 'the rainfed candidate is missing or failed'}
            source="chosen.outcome.yield_t_ha - yield of the rainfed candidate in this search" testId="ds-gain-rainfed" />
          <Card label="Extra grain per m³ of irrigation" value={s.grainPerM3 === null ? 'not defined' : `${fmt(s.grainPerM3, 2)} kg/m³`}
            sub="gain over rainfed / irrigation volume" source="(gain over rainfed x 1000 kg/t) / (irrigation mm x 10 m3/ha)" testId="ds-grain-per-m3" />
          <Card label="Illustrative profit vs full irrigation" value={s.profitVsBaseline === null ? 'n/a' : `${signedUsd(s.profitVsBaseline)}/ha`}
            sub={s.profitVsRainfed === null ? 'placeholder prices' : `${signedUsd(s.profitVsRainfed)}/ha vs rainfed · placeholder prices`}
            source="economics.profit_per_ha_usd differences (server economics, ILLUSTRATIVE)" testId="ds-profit" />
        </div>
      )}

      {chosen && (
        <div className="ds-calendar" data-testid="ds-calendar">
          <h4>Irrigation calendar of this strategy (engine-applied)</h4>
          {s.calendar.length === 0 ? (
            <p>No irrigation was applied: the engine never reached the strategy's trigger in this season.</p>
          ) : (
            <ol>
              {s.calendar.map((e) => (
                <li key={e.date} data-testid="ds-event">
                  <span className="mono">{e.date}</span> · day {e.dap} after planting · {fmt(e.grossMm, 0)} mm gross · crop stage (derived): {e.stage}
                </li>
              ))}
            </ol>
          )}
        </div>
      )}

      <h4>Why this result</h4>
      <ul data-testid="explanation">
        {r.explanation.map((x, i) => (
          <li key={i}>{x}</li>
        ))}
      </ul>
      <p className="twin-stat-sub">
        Model differences from the PROVISIONAL, uncalibrated engine under one weather scenario; not field-validated, not measured water savings. Compare all
        strategies below, inspect any candidate, or <a href="#decision-exports">download the full report</a>.
      </p>
    </section>
  )
}
