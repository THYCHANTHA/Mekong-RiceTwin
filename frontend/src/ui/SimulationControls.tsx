import { useSimulation } from '../sim/SimulationContext'
import { SPEEDS_DAYS_PER_SECOND } from '../sim/timeline'

export function SimulationControls() {
  const { timeline, dispatch } = useSimulation()
  const atStart = timeline.index === 0
  const atEnd = timeline.index === timeline.dayCount - 1
  return (
    <div className="controls" role="group" aria-label="Simulation playback">
      <button type="button" className="control-btn control-btn-icon" data-testid="btn-reset" onClick={() => dispatch({ type: 'reset' })} disabled={atStart && !timeline.playing} title="Back to the first day" aria-label="Reset to first day">
        <span aria-hidden="true">|&lt;</span>
      </button>
      <button type="button" className="control-btn control-btn-icon" data-testid="btn-prev" onClick={() => dispatch({ type: 'prev' })} disabled={atStart} aria-label="Previous day">
        <span aria-hidden="true">&lt;</span>
      </button>
      <button type="button" className="control-btn control-btn-primary" data-testid="btn-play" onClick={() => dispatch({ type: 'toggle' })} aria-pressed={timeline.playing}>
        {timeline.playing ? 'Pause' : 'Play'}
      </button>
      <button type="button" className="control-btn control-btn-icon" data-testid="btn-next" onClick={() => dispatch({ type: 'next' })} disabled={atEnd} aria-label="Next day">
        <span aria-hidden="true">&gt;</span>
      </button>
      <label className="speed">
        Speed
        <select data-testid="speed-select" value={timeline.speed} onChange={(e) => dispatch({ type: 'speed', speed: Number(e.target.value) })}>
          {SPEEDS_DAYS_PER_SECOND.map((s) => (
            <option key={s} value={s}>
              {s} days/s
            </option>
          ))}
        </select>
      </label>
    </div>
  )
}
