import type { ComparisonReport } from '../contracts/comparisonApi'
import type { ScenarioId } from '../contracts/simulationApi'
import { SCENARIO_STYLE, metricOf, yieldDeltaText } from './labData'
import { fmtNumber } from './chartMath'

interface Props {
  report: ComparisonReport
  active: ScenarioId
  onSelect: (id: ScenarioId) => void
}

/** Switches the ACTIVE scenario: the 3D farm, the day inspector and the highlighted KPIs follow. All three results are already computed; switching never runs the engine. */
export function ScenarioSelector({ report, active, onSelect }: Props) {
  return (
    <div className="scenario-selector" role="radiogroup" aria-label="Active scenario" data-testid="scenario-selector">
      {report.outcomes.map((o) => {
        const id = o.manifest.scenario_id
        const style = SCENARIO_STYLE[id]
        const y = metricOf(o, 'dry_yield_t_ha')
        const isActive = id === active
        return (
          <button
            key={id}
            type="button"
            role="radio"
            aria-checked={isActive}
            className={`scenario-btn${isActive ? ' active' : ''}`}
            data-testid={`scenario-${id}`}
            data-active={String(isActive)}
            style={{ borderColor: isActive ? style.cssVar : undefined }}
            onClick={() => onSelect(id)}
          >
            <span className="scenario-name">
              <svg width="28" height="8" aria-hidden="true">
                <line x1="0" x2="28" y1="4" y2="4" stroke={style.cssVar} strokeWidth="3" strokeDasharray={style.dash || undefined} />
              </svg>
              {style.name}
            </span>
            <span className="scenario-kind">{style.kindLabel}</span>
            <span className="scenario-yield" data-testid={`scenario-${id}-yield`}>
              {y?.available && y.value !== null ? `${fmtNumber(y.value, 2)} t/ha` : 'yield unavailable'}
              {id !== 'normal' && <em> {yieldDeltaText(o)} vs NORMAL</em>}
            </span>
          </button>
        )
      })}
    </div>
  )
}
