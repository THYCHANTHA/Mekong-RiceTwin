import type { EngineCrop, ScenarioId } from '../contracts/simulationApi'
import { SCENARIO_STYLE } from './labData'
import { ALL_SCENARIOS, CROP_LABEL, DEFAULT_PLANTING, PLANTING_MAX, PLANTING_MIN, settingsError, type LabSettings } from './labSettings'

const SCENARIO_HINT: Record<ScenarioId, string> = {
  normal: "the year's real NASA POWER weather (reference, always run)",
  drought: 'synthetic: no rain on days 30-75 after planting',
  excess_water: 'synthetic: rain doubled every day (no yield penalty possible in this engine)',
}

/** Day 13: the inputs of a Scenario Lab run. Every control maps to a field of POST /api/comparisons; nothing else is offered. */
export function LabSetup({ value, onChange, disabled }: { value: LabSettings; onChange: (s: LabSettings) => void; disabled: boolean }) {
  const err = settingsError(value)
  const toggle = (id: ScenarioId, on: boolean) => onChange({ ...value, scenarios: on ? [...value.scenarios, id] : value.scenarios.filter((x) => x !== id) })
  return (
    <section className="panel lab-setup" aria-label="Scenario settings" data-testid="lab-setup">
      <h3>Scenario settings</h3>
      <div className="lab-setup-grid">
        <label className="field">
          <span className="field-label">Planting (transplanting) date</span>
          <input
            type="date"
            min={PLANTING_MIN}
            max={PLANTING_MAX}
            value={value.plantingDate}
            disabled={disabled}
            onChange={(e) => onChange({ ...value, plantingDate: e.target.value })}
            data-testid="setup-planting"
            aria-describedby="setup-planting-hint"
          />
          <span className="field-hint" id="setup-planting-hint">
            {PLANTING_MIN} to {PLANTING_MAX}; default {DEFAULT_PLANTING}. The weather of that year is used.
          </span>
        </label>
        <label className="field">
          <span className="field-label">Crop representation</span>
          <select value={value.engineCrop} disabled={disabled} onChange={(e) => onChange({ ...value, engineCrop: e.target.value as EngineCrop })} data-testid="setup-crop">
            {(Object.keys(CROP_LABEL) as EngineCrop[]).map((c) => (
              <option key={c} value={c}>
                {CROP_LABEL[c].name}
              </option>
            ))}
          </select>
          <span className="field-hint">{CROP_LABEL[value.engineCrop].note}. Default AquaCrop-OSPy parameters, not calibrated for Cambodia.</span>
        </label>
        <fieldset className="field" disabled={disabled}>
          <legend className="field-label">Weather scenarios</legend>
          {ALL_SCENARIOS.map((id) => (
            <label key={id} className="check">
              <input type="checkbox" checked={value.scenarios.includes(id)} disabled={id === 'normal'} onChange={(e) => toggle(id, e.target.checked)} data-testid={`setup-scenario-${id}`} />
              <span>
                <strong>{SCENARIO_STYLE[id].name}</strong> <span className="field-hint">{SCENARIO_HINT[id]}</span>
              </span>
            </label>
          ))}
        </fieldset>
        <div className="field">
          <span className="field-label">Irrigation</span>
          <span data-testid="setup-irrigation">Rainfed in every Scenario Lab run.</span>
          <span className="field-hint">
            This comparison does not take an irrigation setting. Compare irrigation strategies in the <a href="/?view=decision">Decision Lab</a>.
          </span>
        </div>
      </div>
      {err && (
        <p className="form-error" role="alert" data-testid="setup-error">
          {err}
        </p>
      )}
    </section>
  )
}
