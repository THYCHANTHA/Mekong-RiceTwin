import { dapToIso, type ScheduleRow } from './decisionData'

interface Props {
  rows: ScheduleRow[]
  onChange: (rows: ScheduleRow[]) => void
  plantingDate: string
  maxDepthMm: number
}

/**
 * Edits a fixed schedule as (day after planting, gross depth) rows; the calendar date shown is the conversion the request will use. Inputs only: the server
 * validates the schedule (season window, duplicates, depth limit) and the ENGINE decides what is applied (e.g. nothing after maturity).
 */
export function IrrigationScheduleEditor({ rows, onChange, plantingDate, maxDepthMm }: Props) {
  const set = (i: number, patch: Partial<ScheduleRow>) => onChange(rows.map((r, k) => (k === i ? { ...r, ...patch } : r)))
  const next = rows.length ? Math.max(...rows.map((r) => r.dap)) + 7 : 15
  return (
    <fieldset data-testid="schedule-editor">
      <legend>Fixed irrigation schedule</legend>
      <p className="hint">Day 1 = planting day ({plantingDate}). Depth is the gross amount applied (mm), at most {maxDepthMm} mm per event.</p>
      <div className="schedule-list">
        {rows.map((r, i) => (
          <div className="row" key={i} data-testid="schedule-row">
            <label>
              Day
              <input type="number" min={1} max={150} step={1} value={r.dap} aria-label={`Event ${i + 1} day after planting`} data-testid={`schedule-dap-${i}`}
                onChange={(e) => set(i, { dap: Number(e.target.value) })} />
            </label>
            <span className="mono">{Number.isFinite(r.dap) && r.dap >= 1 ? dapToIso(plantingDate, r.dap) : '-'}</span>
            <label>
              mm
              <input type="number" min={1} max={maxDepthMm} step={1} value={r.depthMm} aria-label={`Event ${i + 1} depth in mm`} data-testid={`schedule-depth-${i}`}
                onChange={(e) => set(i, { depthMm: Number(e.target.value) })} />
            </label>
            <button type="button" aria-label={`Remove event ${i + 1}`} data-testid={`schedule-remove-${i}`} onClick={() => onChange(rows.filter((_, k) => k !== i))}>
              Remove
            </button>
          </div>
        ))}
      </div>
      <div className="row">
        <button type="button" data-testid="schedule-add" disabled={rows.length >= 120} onClick={() => onChange([...rows, { dap: Math.min(150, next), depthMm: Math.min(25, maxDepthMm) }])}>
          Add event
        </button>
        <button type="button" data-testid="schedule-clear" disabled={!rows.length} onClick={() => onChange([])}>
          Remove all
        </button>
        <span className="hint" data-testid="schedule-planned">
          {rows.length} events, {rows.reduce((a, r) => a + (Number.isFinite(r.depthMm) ? r.depthMm : 0), 0)} mm planned (input total, before any cap)
        </span>
      </div>
    </fieldset>
  )
}
