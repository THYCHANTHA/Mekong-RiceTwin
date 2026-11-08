import { useRef, useState } from 'react'
import { fetchExport, saveFile, type ExportFile } from '../api/comparisons'
import { ApiRequestError } from '../api/simulations'
import { EXPORT_KINDS, type ComparisonRequestBody, type ExportKind } from '../contracts/comparisonApi'

export const EXPORT_LABEL: Record<ExportKind, string> = {
  summary_csv: 'Scenario summary (CSV)',
  daily_csv: 'Daily records (CSV)',
  manifest_json: 'Scenario manifest (JSON)',
  report_json: 'Complete comparison (JSON)',
}

interface Props {
  request: ComparisonRequestBody
  /** Injectable for tests: how a downloaded file is saved and fetched. */
  fetchImpl?: typeof fetchExport
  save?: (f: ExportFile) => void
}

/**
 * Downloads are built ONCE by the server (provenance, dates, engine version, weather hashes, scenario definitions, units and limitations are in every file). The same request is
 * used, so the server answers from its cache and never re-runs the engine. One download at a time.
 */
export function ExportButtons({ request, fetchImpl = fetchExport, save = saveFile }: Props) {
  const [busy, setBusy] = useState<ExportKind | null>(null)
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)
  const lock = useRef(false)
  const go = async (kind: ExportKind) => {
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
    <section className="exports" aria-label="Downloads" data-testid="exports">
      <h3>Download</h3>
      <div className="export-row">
        {EXPORT_KINDS.map((k) => (
          <button key={k} type="button" data-testid={`export-${k}`} disabled={busy !== null} onClick={() => go(k)}>
            {busy === k ? 'Preparing...' : EXPORT_LABEL[k]}
          </button>
        ))}
      </div>
      <p className="hint">Every file states that the scenarios are controlled synthetic stress tests, the engine and its version, the weather hashes, the units and the scientific limitations.</p>
      {message && (
        <p role={message.ok ? 'status' : 'alert'} className={message.ok ? 'export-ok' : 'form-error'} data-testid="export-message">
          {message.text}
        </p>
      )}
    </section>
  )
}
