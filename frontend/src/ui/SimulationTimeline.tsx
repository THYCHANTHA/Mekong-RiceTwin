import { useMemo } from 'react'
import { useSimulation } from '../sim/SimulationContext'
import { indexOfDate } from '../sim/timeline'
import { seasonReference } from '../viz/sceneState'
import { STAGE_LABEL, stageForDap, type VisualStage } from '../viz/stage'

/** Segments of consecutive days with the same visual stage, for the coloured bar under the slider. */
function stageSegments(dap: readonly number[], boundaries: ReturnType<typeof seasonReference>['stages']): Array<{ stage: VisualStage; days: number }> {
  const out: Array<{ stage: VisualStage; days: number }> = []
  for (const d of dap) {
    const s = stageForDap(d, boundaries)
    const last = out[out.length - 1]
    if (last && last.stage === s) last.days += 1
    else out.push({ stage: s, days: 1 })
  }
  return out
}

/** Slider + date picker. Both only choose an INDEX into the already-computed result; nothing is calculated here. */
export function SimulationTimeline() {
  const { result, timeline, dispatch, scene } = useSimulation()
  const dates = result.daily.dates
  const segs = useMemo(() => stageSegments(result.daily.crop.days_after_planting, seasonReference(result).stages), [result])
  // Days on which the ENGINE applied irrigation (none for rainfed results, so earlier views are unchanged).
  const irrigationDays = useMemo(() => result.daily.water.irrigation_reported_mm.flatMap((mm, i) => (mm > 0 ? [i] : [])), [result])
  return (
    <div className="timeline" data-testid="timeline">
      <input
        type="range"
        data-testid="timeline-slider"
        aria-label="Simulation day"
        aria-valuetext={`${scene.scientific.date}, day ${scene.scientific.daysAfterPlanting} after planting, ${STAGE_LABEL[scene.visual.stage]}`}
        min={0}
        max={Math.max(0, timeline.dayCount - 1)}
        step={1}
        value={timeline.index}
        onChange={(e) => dispatch({ type: 'select', index: Number(e.target.value) })}
      />
      <div className="stage-bar" aria-hidden="true">
        {segs.map((s, i) => (
          <span key={i} className={`stage-seg stage-${s.stage}`} style={{ flexGrow: s.days }} title={`${STAGE_LABEL[s.stage]} (${s.days} days)`} />
        ))}
        {irrigationDays.map((i) => (
          <span key={`irr-${i}`} className="irrigation-tick" data-testid="timeline-irrigation-tick" data-index={i} style={{ left: `${(dates.length > 1 ? i / (dates.length - 1) : 0) * 100}%` }} />
        ))}
      </div>
      <label className="date-pick">
        Go to date
        <input
          type="date"
          data-testid="date-input"
          min={dates[0]}
          max={dates[dates.length - 1]}
          value={scene.scientific.date}
          onChange={(e) => {
            const i = indexOfDate(dates, e.target.value)
            if (i >= 0) dispatch({ type: 'select', index: i }) // a date outside the simulated period is ignored, never extrapolated
          }}
        />
      </label>
    </div>
  )
}
