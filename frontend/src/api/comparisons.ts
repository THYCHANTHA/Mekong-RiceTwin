import { checkAgainstSchema, type JsonSchema } from '../contracts/schemaCheck'
import comparisonSchema from '../contracts/simulation_comparison.schema.json'
import errorSchema from '../contracts/simulation_error.schema.json'
import type { ComparisonReport, ComparisonRequestBody, ExportKind, ScenarioOutcome } from '../contracts/comparisonApi'
import type { ErrorResponse, SimulationEnvelope } from '../contracts/simulationApi'
import { validateSimulationResult } from '../contracts/validate'
import { provenanceProblems } from '../provenance/checkProvenance'
import { ApiRequestError, CLIENT_TIMEOUT_MS, type ApiOptions } from './simulations'

/** The comparison runs three engine executions in sequence on the server; allow for them (the server's own per-run limit is 120 s each). */
export const COMPARISON_TIMEOUT_MS = CLIENT_TIMEOUT_MS * 3

/** Shared POST helper (also used by the decision-lab client). */
export async function post(path: string, body: unknown, opts: ApiOptions, wantText: boolean): Promise<{ status: number; ok: boolean; json: unknown; text: string; headers: Headers }> {
  const f = opts.fetchImpl ?? fetch
  const ctl = new AbortController()
  let timedOut = false
  const timer = setTimeout(() => {
    timedOut = true
    ctl.abort()
  }, opts.timeoutMs ?? COMPARISON_TIMEOUT_MS)
  const onAbort = () => ctl.abort()
  opts.signal?.addEventListener('abort', onAbort)
  try {
    const res = await f(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal: ctl.signal })
    const text = await res.text()
    let json: unknown = null
    if (!wantText || !res.ok) {
      try {
        json = JSON.parse(text)
      } catch {
        if (res.ok && !wantText) throw new ApiRequestError('BAD_RESPONSE', 'The server answered with something that is not JSON.', res.status)
      }
    }
    return { status: res.status, ok: res.ok, json, text, headers: res.headers }
  } catch (e) {
    if (e instanceof ApiRequestError) throw e
    if (timedOut) throw new ApiRequestError('CLIENT_TIMEOUT', 'The comparison did not answer in time. It may still be running on the server; try again in a moment.')
    if (opts.signal?.aborted) throw new ApiRequestError('ABORTED', 'The request was cancelled.')
    throw new ApiRequestError('NETWORK', 'The simulation server could not be reached. Is the API running?')
  } finally {
    clearTimeout(timer)
    opts.signal?.removeEventListener('abort', onAbort)
  }
}

export function asError(status: number, json: unknown): ApiRequestError {
  if (json && typeof json === 'object' && checkAgainstSchema(json, errorSchema as unknown as JsonSchema).length === 0) {
    const e = (json as ErrorResponse).error
    return new ApiRequestError(e.code, e.message, status, e.details)
  }
  return new ApiRequestError(`HTTP_${status}`, `The server answered HTTP ${status}.`, status)
}

/** The SimulationEnvelope-shaped view of one outcome, so the Day 7 provenance cross-check can be reused unchanged. */
export function outcomeAsEnvelope(o: ScenarioOutcome, r: ComparisonReport): SimulationEnvelope {
  return {
    api_version: r.api_version, simulation_id: o.simulation_id, status: 'completed', cached: false, source: 'local_scientific',
    request: { source: 'local_scientific', scenario: o.manifest.scenario_id, engine_crop: r.request.engine_crop, planting_date: r.request.planting_date },
    provenance: o.provenance, result: o.result,
  }
}

/** Everything that must hold before a report is shown. Returns the list of problems (empty = consistent). */
export function reportProblems(r: ComparisonReport): string[] {
  const out: string[] = []
  const ids = r.outcomes.map((o) => o.manifest.scenario_id)
  if (ids[0] !== 'normal') out.push('NORMAL must be the first scenario: it is the reference for every difference')
  if (JSON.stringify(ids) !== JSON.stringify(r.request.scenarios)) out.push('the outcomes differ from the scenarios that were requested')
  if (r.manifest.entries.length !== r.outcomes.length) out.push('the manifest and the outcomes differ in length')
  if (r.comparison_id !== `cmp_${r.report_sha256.slice(0, 20)}`) out.push('comparison_id is not derived from the report hash')
  r.outcomes.forEach((o, i) => {
    const id = o.manifest.scenario_id
    const rep = validateSimulationResult(o.result)
    if (!rep.ok) out.push(`${id}: the result is not usable: ${rep.errors[0]}`)
    for (const p of provenanceProblems(outcomeAsEnvelope(o, r), { source: 'local_scientific', scenario: id })) out.push(`${id}: ${p}`)
    const m = r.manifest.entries[i]
    if (m.result_sha256 !== o.result.result_sha256 || m.input_sha256 !== o.result.input_sha256) out.push(`${id}: the manifest hashes differ from the result's own hashes`)
    if (m.transformed_weather_sha256 !== o.result.weather_series_sha256) out.push(`${id}: the manifest weather hash differs from the result's weather hash`)
    if (o.metrics.length === 0) out.push(`${id}: no metrics`)
    if (o.economics.status !== 'ILLUSTRATIVE_ESTIMATE') out.push(`${id}: economics is not labelled as an illustrative estimate`)
  })
  const n = r.series.dates.length
  for (const ch of r.series.channels) for (const v of ch.by_scenario) if (v.values.length !== n) out.push(`series ${ch.id}/${v.scenario_id} has ${v.values.length} values for ${n} dates`)
  if (r.series.day_after_planting.length !== n) out.push('series day numbers differ in length from the dates')
  if (r.statements.length < 3) out.push('the mandatory statements are missing')
  return out
}

/** Runs the three scenarios on the server and returns the validated report. Every failure is an ApiRequestError; nothing is repaired or replaced. */
export async function runComparison(body: ComparisonRequestBody, opts: ApiOptions = {}): Promise<ComparisonReport> {
  const r = await post('/api/comparisons', body, opts, false)
  if (!r.ok) throw asError(r.status, r.json)
  const shape = checkAgainstSchema(r.json, comparisonSchema as unknown as JsonSchema)
  if (shape.length) throw new ApiRequestError('BAD_RESPONSE', `The comparison response does not match the contract: ${shape[0]}`, r.status, shape.map((m) => ({ message: m })))
  const report = r.json as ComparisonReport
  const problems = reportProblems(report)
  if (problems.length) throw new ApiRequestError('INVALID_RESULT', `The comparison is not usable: ${problems[0]}`, r.status, problems.map((m) => ({ message: m })))
  return report
}

export interface ExportFile {
  filename: string
  mediaType: string
  text: string
}

/** Asks the server for one export (built by the single server-side implementation). */
export async function fetchExport(kind: ExportKind, body: ComparisonRequestBody, opts: ApiOptions = {}): Promise<ExportFile> {
  const r = await post(`/api/comparisons/export/${kind}`, body, opts, true)
  if (!r.ok) throw asError(r.status, r.json)
  const disposition = r.headers.get('content-disposition') ?? ''
  const m = /filename="([^"]+)"/.exec(disposition)
  if (!m) throw new ApiRequestError('BAD_RESPONSE', 'The export has no file name.', r.status)
  return { filename: m[1], mediaType: r.headers.get('content-type') ?? 'application/octet-stream', text: r.text }
}

/** Saves text as a file in the browser (an object URL on a temporary link). */
export function saveFile(file: ExportFile, doc: Document = document): void {
  const url = URL.createObjectURL(new Blob([file.text], { type: file.mediaType }))
  const a = doc.createElement('a')
  a.href = url
  a.download = file.filename
  doc.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export interface ComparisonApi {
  runComparison: typeof runComparison
  fetchExport: typeof fetchExport
}
export const defaultComparisonApi: ComparisonApi = { runComparison, fetchExport }
