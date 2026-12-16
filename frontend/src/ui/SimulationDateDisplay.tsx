import { useSimulation } from '../sim/SimulationContext'
import { STAGE_LABEL } from '../viz/stage'
import { fmtDate } from '../viz/format'

export function SimulationDateDisplay() {
  const { scene, timeline } = useSimulation()
  const s = scene.scientific
  return (
    <section className="date-display panel-card" aria-label="Selected simulation day" data-testid="date-display">
      <div className="date-heading">
        <div>
          <span className="panel-eyebrow">Selected day</span>
          <div className="date-main" data-testid="selected-date" data-iso={s.date}>{fmtDate(s.date)}</div>
        </div>
        <span className={`stage-pill stage-${scene.visual.stage}`} data-testid="visual-stage">{STAGE_LABEL[scene.visual.stage]}</span>
      </div>
      <div className="date-sub">
        <span data-testid="day-counter">
          Day {s.dayIndex + 1} of {timeline.dayCount}
        </span>
        <span data-testid="crop-age">Crop age: {s.daysAfterPlanting} days after planting</span>
      </div>
    </section>
  )
}
