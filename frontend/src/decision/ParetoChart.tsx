import { useMemo, useState } from 'react'
import type { CandidateEvaluation, OptimizationReport } from '../contracts/decisionApi'
import { fmtNumber, linearScale, niceTicks } from '../lab/chartMath'

const W = 640
const H = 320
const M = { l: 52, r: 18, t: 16, b: 40 }
const PW = W - M.l - M.r
const PH = H - M.t - M.b

interface Props {
  report: OptimizationReport
  activeCandidateId: string | null
  onInspect: (c: CandidateEvaluation) => void
}

/**
 * Simulated yield (y) against seasonal gross irrigation (x) for EVERY evaluated candidate. Identity is never colour alone: feasible = filled, infeasible = hollow,
 * the frontier is a dashed line through the server's frontier points, the selected candidate has a ring and a label. Budget and yield threshold are reference
 * lines. Positions come from the report; the frontier membership is the server's, not recomputed here.
 */
export function ParetoChart({ report: r, activeCandidateId, onInspect }: Props) {
  const [hover, setHover] = useState<string | null>(null)
  const pts = useMemo(() => r.candidates.filter((c) => c.status === 'EVALUATED' && c.outcome), [r])
  const geo = useMemo(() => {
    const xs = pts.map((c) => c.outcome!.irrigation_gross_mm).concat([r.request.season_water_budget_mm])
    const ys = pts.map((c) => c.outcome!.yield_t_ha).concat(r.yield_threshold_t_ha !== null ? [r.yield_threshold_t_ha] : [])
    const xt = niceTicks(0, Math.max(...xs), 6)
    const yt = niceTicks(Math.min(...ys), Math.max(...ys), 5)
    return { xt, yt, x: linearScale(xt.domain, [0, PW]), y: linearScale(yt.domain, [PH, 0]) }
  }, [pts, r])
  const byId = new Map(pts.map((c) => [c.candidate_id, c]))
  const frontier = r.pareto.frontier_ids.map((id) => byId.get(id)).filter((c): c is CandidateEvaluation => !!c)
  const path = frontier.map((c, i) => `${i ? 'L' : 'M'}${geo.x.map(c.outcome!.irrigation_gross_mm).toFixed(1)} ${geo.y.map(c.outcome!.yield_t_ha).toFixed(1)}`).join('')
  const sel = r.selected_candidate_id ? byId.get(r.selected_candidate_id) : undefined
  const h = hover ? byId.get(hover) : undefined
  return (
    <figure className="chart" data-testid="pareto-chart">
      <figcaption className="chart-title">
        Pareto frontier: simulated yield vs irrigation <span className="chart-unit">(t/ha vs mm per season)</span>
      </figcaption>
      <div className="chart-wrap">
        <svg viewBox={`0 0 ${W} ${H}`} className="chart-svg" role="img" aria-label={`Yield against irrigation for ${pts.length} candidates; ${frontier.length} on the frontier.`}>
          <g transform={`translate(${M.l},${M.t})`}>
            {geo.yt.ticks.map((t) => (
              <g key={`y${t}`}>
                <line x1={0} x2={PW} y1={geo.y.map(t)} y2={geo.y.map(t)} className="grid" />
                <text x={-8} y={geo.y.map(t) + 4} textAnchor="end" className="tick">{fmtNumber(t, 1)}</text>
              </g>
            ))}
            {geo.xt.ticks.map((t) => (
              <text key={`x${t}`} x={geo.x.map(t)} y={PH + 18} textAnchor="middle" className="tick">{fmtNumber(t, 0)}</text>
            ))}
            <text x={PW / 2} y={PH + 34} textAnchor="middle" className="tick">seasonal irrigation, gross (mm)</text>
            <line x1={geo.x.map(r.request.season_water_budget_mm)} x2={geo.x.map(r.request.season_water_budget_mm)} y1={0} y2={PH} className="refline" data-testid="pareto-budget-line" />
            <text x={geo.x.map(r.request.season_water_budget_mm) - 4} y={12} textAnchor="end" className="tick">budget {r.request.season_water_budget_mm} mm</text>
            {r.yield_threshold_t_ha !== null && (
              <g>
                <line x1={0} x2={PW} y1={geo.y.map(r.yield_threshold_t_ha)} y2={geo.y.map(r.yield_threshold_t_ha)} className="refline" data-testid="pareto-target-line" />
                <text x={PW - 4} y={geo.y.map(r.yield_threshold_t_ha) + 14} textAnchor="end" className="tick">target {(r.request.yield_retention_target * 100).toFixed(0)} % of baseline</text>
              </g>
            )}
            <path d={path} className="pareto-frontier" data-testid="pareto-frontier-line" />
            {pts.map((c) => (
              <g key={c.candidate_id} className="pareto-point" data-testid="pareto-point" data-id={c.candidate_id} data-feasible={c.feasible} data-pareto={c.pareto_optimal}
                onPointerEnter={() => setHover(c.candidate_id)} onPointerLeave={() => setHover(null)} onClick={() => onInspect(c)}>
                <circle cx={geo.x.map(c.outcome!.irrigation_gross_mm)} cy={geo.y.map(c.outcome!.yield_t_ha)} r={12} fill="transparent" />
                <circle cx={geo.x.map(c.outcome!.irrigation_gross_mm)} cy={geo.y.map(c.outcome!.yield_t_ha)} r={c.candidate_id === activeCandidateId ? 7 : 5}
                  className={c.feasible ? 'pareto-feasible' : 'pareto-infeasible'} />
              </g>
            ))}
            {sel && (
              <g data-testid="pareto-selected">
                <circle cx={geo.x.map(sel.outcome!.irrigation_gross_mm)} cy={geo.y.map(sel.outcome!.yield_t_ha)} r={10} className="pareto-selected" />
                <text x={geo.x.map(sel.outcome!.irrigation_gross_mm) + 13} y={geo.y.map(sel.outcome!.yield_t_ha) + 4} className="endlabel">selected</text>
              </g>
            )}
          </g>
        </svg>
        {h && (
          <div className="tooltip" role="tooltip" data-testid="pareto-tooltip" style={{ left: `${((M.l + geo.x.map(h.outcome!.irrigation_gross_mm)) / W) * 100}%` }}>
            <strong>{h.strategy.name}</strong>
            <div>Yield {h.outcome!.yield_t_ha.toFixed(3)} t/ha · {h.outcome!.irrigation_gross_mm.toFixed(1)} mm · WP {h.outcome!.water_productivity_kg_m3?.toFixed(2) ?? 'n/a'} kg/m3</div>
            <div>{h.feasible ? 'feasible' : h.infeasibility_reasons.join('; ')}{h.pareto_optimal ? ' · on the frontier' : ` · dominated by ${h.dominated_by.join(', ')}`}</div>
          </div>
        )}
      </div>
      <ul className="legend" aria-label="Legend: Pareto chart">
        <li><svg width="14" height="14" aria-hidden="true"><circle cx="7" cy="7" r="5" className="pareto-feasible" /></svg>feasible (meets both constraints)</li>
        <li><svg width="14" height="14" aria-hidden="true"><circle cx="7" cy="7" r="5" className="pareto-infeasible" /></svg>infeasible</li>
        <li><svg width="26" height="8" aria-hidden="true"><line x1="0" x2="26" y1="4" y2="4" className="pareto-frontier" /></svg>non-dominated (Pareto) frontier</li>
        <li><svg width="22" height="22" aria-hidden="true"><circle cx="11" cy="11" r="9" className="pareto-selected" /></svg>selected</li>
      </ul>
      <p className="hint">{r.pareto.dominance_definition}</p>
      <ul className="hint">{r.pareto.notes.map((n) => <li key={n}>{n}</li>)}</ul>
    </figure>
  )
}
