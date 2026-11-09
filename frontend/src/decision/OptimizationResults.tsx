import { useState } from 'react'
import type { CandidateEvaluation, OptimizationReport } from '../contracts/decisionApi'
import { fmt, fmtUsd } from './decisionData'

type Filter = 'all' | 'feasible' | 'infeasible' | 'frontier'
const STATUS_TEXT: Record<OptimizationReport['status'], string> = {
  FEASIBLE_STRATEGY_FOUND: 'A feasible strategy was found within the evaluated candidates',
  NO_FEASIBLE_STRATEGY: 'NO_FEASIBLE_STRATEGY - no evaluated candidate meets both constraints',
  BASELINE_YIELD_ZERO: 'BASELINE_YIELD_ZERO - the reference yield is zero; the target is undefined',
}

interface Props {
  report: OptimizationReport
  activeCandidateId: string | null
  inspectingId: string | null
  onInspect: (c: CandidateEvaluation) => void
}

/** Status, the server's explanation, the objective and the COMPLETE candidate evaluation set (feasible and infeasible). Every number is a field of the report. */
export function OptimizationResults({ report: r, activeCandidateId, inspectingId, onInspect }: Props) {
  const [filter, setFilter] = useState<Filter>('all')
  const rows = r.candidates.filter((c) =>
    filter === 'all' ? true : filter === 'feasible' ? c.feasible : filter === 'infeasible' ? !c.feasible : c.pareto_optimal,
  )
  const counts = { all: r.candidates.length, feasible: r.search.feasible_count, infeasible: r.candidates.length - r.search.feasible_count, frontier: r.pareto.frontier_ids.length }
  return (
    <section className="panel" aria-label="Optimization results" data-testid="optimization-results" data-status={r.status}>
      <h3>Candidate evaluation</h3>
      <p className={`status-banner status-${r.status}`} role="status" data-testid="optimization-status">
        {STATUS_TEXT[r.status]}
      </p>
      <ul data-testid="explanation">
        {r.explanation.map((x, i) => (
          <li key={i}>{x}</li>
        ))}
      </ul>
      <dl className="kv" data-testid="objective">
        <dt>Objective</dt>
        <dd className="mono">{r.objective.formula}</dd>
        <dt>Decision variable</dt>
        <dd>{r.objective.decision_variable}</dd>
        <dt>Baseline</dt>
        <dd>{r.objective.baseline_definition}</dd>
        <dt>Baseline yield</dt>
        <dd data-testid="baseline-yield">{fmt(r.baseline_yield_t_ha, 3)} t/ha (threshold {fmt(r.yield_threshold_t_ha, 3)} t/ha)</dd>
        <dt>Budget rule</dt>
        <dd>{r.objective.budget_rule}</dd>
        <dt>Ties</dt>
        <dd>{r.objective.tie_break}</dd>
        <dt>Search</dt>
        <dd>
          <ul>
            {r.search.families.map((f) => (
              <li key={f}>{f}</li>
            ))}
          </ul>
        </dd>
        <dt>Performance</dt>
        <dd data-testid="performance">
          {r.performance.engine_executions} engine runs, {r.performance.cache_hits} cache hits ({(r.performance.cache_hit_rate * 100).toFixed(0)} %), {r.performance.wall_seconds.toFixed(1)} s on the server
        </dd>
        <dt>Scope</dt>
        <dd>{r.objective.scope}</dd>
      </dl>
      <div className="row" role="group" aria-label="Filter candidates">
        {(['all', 'feasible', 'infeasible', 'frontier'] as Filter[]).map((f) => (
          <button key={f} type="button" aria-pressed={filter === f} data-testid={`filter-${f}`} onClick={() => setFilter(f)}>
            {f} ({counts[f]})
          </button>
        ))}
      </div>
      <div className="table-scroll">
        <table className="data-table" data-testid="candidate-table">
          <thead>
            <tr>
              <th>#</th>
              <th>Strategy</th>
              <th className="num">Yield t/ha</th>
              <th className="num">% of baseline</th>
              <th className="num">Irrigation mm</th>
              <th className="num">Events</th>
              <th className="num">WP kg/m3</th>
              <th className="num">Est. profit</th>
              <th>Constraints</th>
              <th>3D</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((c) => (
              <tr key={c.candidate_id} data-testid="candidate-row" data-id={c.candidate_id} data-feasible={c.feasible} data-pareto={c.pareto_optimal}
                aria-selected={c.candidate_id === activeCandidateId}>
                <td>{c.index}</td>
                <td>
                  {c.strategy.name}
                  {c.candidate_id === r.selected_candidate_id && <> <span className="tag tag-ok">selected</span></>}
                  {c.pareto_optimal && <> <span className="tag">Pareto</span></>}
                  {c.strategy.provenance.origin === 'user_defined' && <> <span className="tag">yours</span></>}
                </td>
                <td className="num">{fmt(c.outcome?.yield_t_ha, 3)}</td>
                <td className="num">{c.yield_ratio_vs_baseline === null ? 'n/a' : `${(c.yield_ratio_vs_baseline * 100).toFixed(1)} %`}</td>
                <td className="num" data-testid="candidate-irrigation">{fmt(c.outcome?.irrigation_gross_mm, 1)}{c.outcome?.season_cap_reached ? ' (cap)' : ''}</td>
                <td className="num">{c.outcome?.irrigation_event_count ?? 'n/a'}</td>
                <td className="num">{fmt(c.outcome?.water_productivity_kg_m3, 2)}</td>
                <td className="num">{fmtUsd(c.economics_summary?.estimated_net_profit_usd)}</td>
                <td>{c.status === 'FAILED' ? `FAILED (${c.error_code})` : c.feasible ? <span className="tag tag-ok">feasible</span> : c.infeasibility_reasons.join('; ')}</td>
                <td>
                  <button type="button" disabled={c.status !== 'EVALUATED' || inspectingId === c.candidate_id} data-testid={`inspect-${c.candidate_id}`} onClick={() => onInspect(c)}>
                    {inspectingId === c.candidate_id ? 'Loading...' : 'Show'}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="hint">Profit is an ILLUSTRATIVE ESTIMATE from placeholder prices, not farmer income. Yields are simulated by a provisional, uncalibrated model.</p>
    </section>
  )
}
