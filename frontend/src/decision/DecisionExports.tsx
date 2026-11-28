import { useRef, useState } from 'react'
import { saveFile, type ExportFile } from '../api/comparisons'
import { fetchDecisionExport } from '../api/decisions'
import { ApiRequestError } from '../api/simulations'
import { DECISION_EXPORT_KINDS, type DecisionExportKind, type OptimizationRequestBody } from '../contracts/decisionApi'

export const DECISION_EXPORT_LABEL: Record<DecisionExportKind, string> = {
  strategy_json: 'Strategy configuration (JSON)',
  candidates_csv: 'Candidate evaluation (CSV)',
  optimization_json: 'Optimization results (JSON)',
  pareto_csv: 'Pareto frontier (CSV)',
  comparison_report: 'Comparison report (Markdown)',
}

interface Props {
  request: OptimizationRequestBody
  fetchImpl?: typeof fetchDecisionExport
  save?: (f: ExportFile) => void
}

/** Downloads are built ONCE, by the server, from the same request (served from its run cache). One download at a time. */
export function DecisionExports({ request, fetchImpl = fetchDecisionExport, save = saveFile }: Props) {
  const [busy, setBusy] = useState<DecisionExportKind | null>(null)
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)
  const lock = useRef(false)
  const go = async (kind: DecisionExportKind) => {
    if (lock.current) return
    lock.current = true
    setBusy(kind)
    setMessage(null)
    try {
      const file = await fetchImpl(kind, request)
      save(file)
      setMessage({ ok: true, text: `Saved ${file.filename}` })
    } catch (e) {
      setMessage({ ok: false, text: e instanceof ApiRequestError ? `Export failed (${e.code}): ${e.message}` : `Export failed: ${String(e)}` })
    } finally {
      lock.current = false
      setBusy(null)
    }
  }
  return (
    <section className="exports panel" aria-label="Downloads" data-testid="decision-exports" id="decision-exports">
      <h3>Download</h3>
      <div className="export-row">
        {DECISION_EXPORT_KINDS.map((k) => (
          <button key={k} type="button" data-testid={`dexport-${k}`} disabled={busy !== null} onClick={() => go(k)}>
            {busy === k ? 'Preparing...' : DECISION_EXPORT_LABEL[k]}
          </button>
        ))}
      </div>
      <p className="hint">Every file states the engine and version, weather, input and result hashes, irrigation schedules, units, the objective, the search parameters, the economic assumptions and the limitations.</p>
      {message && (
        <p role={message.ok ? 'status' : 'alert'} className={message.ok ? 'export-ok' : 'form-error'} data-testid="dexport-message">
          {message.text}
        </p>
      )}
    </section>
  )
}
