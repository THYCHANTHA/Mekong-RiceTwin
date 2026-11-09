import type { MethodCapability } from '../contracts/decisionApi'
import { GROWTH_STAGES, type StrategyChoice, type StrategyDraft } from './decisionData'
import { IrrigationScheduleEditor } from './IrrigationScheduleEditor'

interface Props {
  methods: MethodCapability[]
  choice: StrategyChoice
  onChoice: (c: StrategyChoice) => void
  draft: StrategyDraft
  onDraft: (d: StrategyDraft) => void
  plantingDate: string
  maxEventMm: number
}

const ORDER: StrategyChoice[] = ['rainfed', 'fixed_schedule', 'threshold', 'optimized']

/** Choose the strategy to try. The list of methods and the reasons some are unavailable come from the server (what the INSTALLED engine supports). */
export function IrrigationStrategySelector({ methods, choice, onChoice, draft, onDraft, plantingDate, maxEventMm }: Props) {
  const byId = new Map(methods.map((m) => [m.id, m]))
  const unsupported = methods.filter((m) => !m.supported_in_lab)
  const set = (p: Partial<StrategyDraft>) => onDraft({ ...draft, ...p })
  return (
    <section className="panel" aria-label="Irrigation strategy" data-testid="strategy-selector">
      <h3>1. Irrigation strategy</h3>
      <fieldset>
        <legend className="hint">What do you want to try?</legend>
        {ORDER.filter((id) => byId.get(id)?.supported_in_lab).map((id) => (
          <label key={id} className="choice">
            <input type="radio" name="strategy" value={id} checked={choice === id} onChange={() => onChoice(id)} data-testid={`strategy-${id}`} />
            <span>
              <strong>{byId.get(id)!.label}</strong> <span className="hint">{byId.get(id)!.reason}</span>
            </span>
          </label>
        ))}
      </fieldset>
      {choice === 'optimized' && <p className="hint">The bounded candidate search alone: rainfed, threshold and fixed-schedule candidates, every one run by the engine.</p>}
      {choice !== 'optimized' && choice !== 'rainfed' && (
        <p className="hint">Your strategy is evaluated as designed, next to the search candidates, and checked against the same budget and yield target.</p>
      )}
      {choice === 'threshold' && (
        <fieldset data-testid="threshold-editor">
          <legend>Soil-moisture targets (% of total available water)</legend>
          <p className="hint">The engine irrigates when root-zone depletion exceeds (100 - target) %. It does not keep a ponding depth.</p>
          {GROWTH_STAGES.map((stage, i) => (
            <label key={stage} className="row">
              <span style={{ minWidth: '11em' }}>{stage}</span>
              <input type="range" min={5} max={100} step={5} value={draft.targetsPct[i]} aria-label={`${stage} target`} data-testid={`threshold-${i}`}
                onChange={(e) => {
                  const t = [...draft.targetsPct] as StrategyDraft['targetsPct']
                  t[i] = Number(e.target.value)
                  set({ targetsPct: t })
                }} />
              <span className="mono">{draft.targetsPct[i]} %</span>
            </label>
          ))}
        </fieldset>
      )}
      {choice === 'fixed_schedule' && (
        <IrrigationScheduleEditor rows={draft.events} onChange={(events) => set({ events })} plantingDate={plantingDate} maxDepthMm={draft.maxDepthPerEventMm} />
      )}
      {(choice === 'threshold' || choice === 'fixed_schedule') && (
        <fieldset>
          <legend>Application</legend>
          <label className="row">
            Max depth per event (mm)
            <input type="number" min={1} max={maxEventMm} step={1} value={draft.maxDepthPerEventMm} data-testid="max-depth" onChange={(e) => set({ maxDepthPerEventMm: Number(e.target.value) })} />
          </label>
          <label className="row">
            Application efficiency (%)
            <input type="number" min={1} max={100} step={1} value={draft.efficiencyPct} data-testid="efficiency" onChange={(e) => set({ efficiencyPct: Number(e.target.value) })} />
          </label>
          <label className="row">
            <input type="checkbox" checked={draft.capToBudget} data-testid="cap-to-budget" onChange={(e) => set({ capToBudget: e.target.checked })} />
            Stop irrigating when the seasonal budget is used (engine cap)
          </label>
        </fieldset>
      )}
      <details>
        <summary>Not available with the installed engine ({unsupported.length})</summary>
        <ul data-testid="unsupported-methods">
          {unsupported.map((m) => (
            <li key={m.id}>
              <strong>{m.label}</strong>: {m.reason}
            </li>
          ))}
        </ul>
      </details>
    </section>
  )
}
