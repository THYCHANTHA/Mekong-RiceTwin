import { checkAgainstSchema, type JsonSchema } from '../contracts/schemaCheck'
import capabilitiesSchema from '../contracts/decision_capabilities.schema.json'
import evaluationSchema from '../contracts/decision_evaluation.schema.json'
import reportSchema from '../contracts/decision_report.schema.json'
import type {
  DecisionCapabilities, DecisionExportKind, OptimizationReport, OptimizationRequestBody, StrategyEvaluation, StrategyRequestBody, StrategyRun,
} from '../contracts/decisionApi'
import type { SimulationEnvelope } from '../contracts/simulationApi'
import { validateSimulationResult } from '../contracts/validate'
import { provenanceProblems } from '../provenance/checkProvenance'
import { asError, post, type ExportFile } from './comparisons'
import { ApiRequestError, CLIENT_TIMEOUT_MS, type ApiOptions } from './simulations'

/** A search runs up to ~100 engine seasons sequentially on the server (about 0.15 s each on the development machine); allow generously. */
export const DECISION_TIMEOUT_MS = CLIENT_TIMEOUT_MS * 2
const IRRIGATION_ACCOUNTING_TOLERANCE_MM = 1e-6

/** The SimulationEnvelope-shaped view of one executed strategy, so the Day 7 provenance cross-check and the farm panel are reused unchanged. */
export function runAsEnvelope(run: StrategyRun): SimulationEnvelope {
  return {
    api_version: '1', simulation_id: run.simulation_id, status: 'completed', cached: false, source: 'local_scientific',
    request: { source: 'local_scientific', scenario: run.weather_scenario, engine_crop: run.result.request.crop.engine_crop, planting_date: run.result.request.crop.planting_date },
    provenance: run.provenance, result: run.result,
  }
}

/** Consistency of one executed strategy (shape is checked by the schema first). Nothing is repaired. */
export function runProblems(run: StrategyRun, label: string): string[] {
  const out: string[] = []
  const rep = validateSimulationResult(run.result)
  if (!rep.ok) return [`${label}: the result is not usable: ${rep.errors[0]}`]
  for (const p of provenanceProblems(runAsEnvelope(run), { source: 'local_scientific', scenario: run.weather_scenario })) out.push(`${label}: ${p}`)
  const daily = run.result.daily.water.irrigation_reported_mm
  const sum = daily.reduce((a, b) => a + b, 0)
  if (Math.abs(sum - run.outcome.irrigation_gross_mm) > IRRIGATION_ACCOUNTING_TOLERANCE_MM) out.push(`${label}: the irrigation total differs from the daily irrigation in the result`)
  if (run.irrigation_events.length !== daily.filter((x) => x > 0).length) out.push(`${label}: the irrigation events differ from the daily irrigation in the result`)
  if (run.outcome.yield_t_ha !== run.result.summary.dry_yield_t_ha) out.push(`${label}: the yield differs from the result's season yield`)
  if (run.economics.status !== 'ILLUSTRATIVE_ESTIMATE') out.push(`${label}: economics is not labelled as an illustrative estimate`)
  return out
}

/** Everything that must hold before an optimization report is shown. Returns the list of problems (empty = consistent). */
export function decisionReportProblems(r: OptimizationReport): string[] {
  const out: string[] = []
  if (r.optimization_id !== `opt_${r.report_sha256.slice(0, 20)}`) out.push('optimization_id is not derived from the report hash')
  out.push(...runProblems(r.baseline, 'baseline'), ...runProblems(r.normal_reference, 'NORMAL reference'))
  if (r.normal_reference.weather_scenario !== 'normal') out.push('the NORMAL reference does not use the NORMAL weather')
  if (r.selected) out.push(...runProblems(r.selected, 'selected'))
  if (r.user) out.push(...runProblems(r.user, 'your strategy'))
  const ids = new Set(r.candidates.map((c) => c.candidate_id))
  if (ids.size !== r.candidates.length) out.push('candidate ids are not unique')
  if (r.candidates.length !== r.search.candidate_count) out.push('the candidate list differs from the search summary')
  if (r.status === 'FEASIBLE_STRATEGY_FOUND') {
    const c = r.candidates.find((x) => x.candidate_id === r.selected_candidate_id)
    if (!r.selected || !c) out.push('a strategy was reported as found but none is selected')
    else if (!c.feasible || c.result_sha256 !== r.selected.result.result_sha256 || r.selected.strategy.strategy_id !== c.candidate_id) out.push('the selected strategy does not match its candidate')
  } else if (r.selected || r.selected_candidate_id) out.push(`status ${r.status} must not carry a selected strategy`)
  for (const id of r.pareto.frontier_ids) if (!ids.has(id)) out.push(`Pareto frontier names an unknown candidate ${id}`)
  const frontier = new Set(r.pareto.frontier_ids)
  for (const c of r.candidates) {
    if (c.pareto_optimal !== frontier.has(c.candidate_id)) out.push(`${c.candidate_id}: Pareto flag differs from the frontier list`)
    if (c.status === 'EVALUATED' && (c.weather_series_sha256 !== r.weather_series_sha256 || !c.outcome)) out.push(`${c.candidate_id}: different weather or no outcome`)
    if (c.feasible && (c.status !== 'EVALUATED' || !c.meets_yield_target || !c.within_budget)) out.push(`${c.candidate_id}: marked feasible without meeting both constraints`)
  }
  if (r.statements.length < 3) out.push('the mandatory statements are missing')
  return out
}

export function evaluationProblems(e: StrategyEvaluation): string[] {
  const out = runProblems(e.run, 'strategy')
  if (e.evaluation_id !== `eva_${e.evaluation_sha256.slice(0, 20)}`) out.push('evaluation_id is not derived from the evaluation hash')
  return out
}

async function getJson(path: string, opts: ApiOptions): Promise<{ status: number; ok: boolean; json: unknown }> {
  const f = opts.fetchImpl ?? fetch
  try {
    const res = await f(path, { signal: opts.signal })
    let json: unknown = null
    try {
      json = await res.json()
    } catch {
      if (res.ok) throw new ApiRequestError('BAD_RESPONSE', 'The server answered with something that is not JSON.', res.status)
    }
    return { status: res.status, ok: res.ok, json }
  } catch (e) {
    if (e instanceof ApiRequestError) throw e
    throw new ApiRequestError('NETWORK', 'The simulation server could not be reached. Is the API running?')
  }
}

function checked<T>(json: unknown, schema: unknown, status: number, what: string): T {
  const shape = checkAgainstSchema(json, schema as JsonSchema)
  if (shape.length) throw new ApiRequestError('BAD_RESPONSE', `The ${what} does not match the contract: ${shape[0]}`, status, shape.map((m) => ({ message: m })))
  return json as T
}

export async function fetchCapabilities(opts: ApiOptions = {}): Promise<DecisionCapabilities> {
  const r = await getJson('/api/decisions/capabilities', opts)
  if (!r.ok) throw asError(r.status, r.json)
  return checked<DecisionCapabilities>(r.json, capabilitiesSchema, r.status, 'capabilities response')
}

/** Runs the candidate search on the server and returns the validated report. Every failure is an ApiRequestError; nothing is repaired or replaced. */
export async function runOptimization(body: OptimizationRequestBody, opts: ApiOptions = {}): Promise<OptimizationReport> {
  const r = await post('/api/decisions/optimize', body, { timeoutMs: DECISION_TIMEOUT_MS, ...opts }, false)
  if (!r.ok) throw asError(r.status, r.json)
  const report = checked<OptimizationReport>(r.json, reportSchema, r.status, 'optimization response')
  const problems = decisionReportProblems(report)
  if (problems.length) throw new ApiRequestError('INVALID_RESULT', `The optimization is not usable: ${problems[0]}`, r.status, problems.map((m) => ({ message: m })))
  return report
}

/** Executes one strategy in full (used to inspect any candidate in 3D). `expectedResultSha256` must match: the engine is deterministic, so any difference is refused. */
export async function evaluateStrategy(body: StrategyRequestBody, expectedResultSha256: string | null, opts: ApiOptions = {}): Promise<StrategyEvaluation> {
  const r = await post('/api/decisions/evaluate', body, opts, false)
  if (!r.ok) throw asError(r.status, r.json)
  const e = checked<StrategyEvaluation>(r.json, evaluationSchema, r.status, 'evaluation response')
  const problems = evaluationProblems(e)
  if (expectedResultSha256 !== null && e.run.result.result_sha256 !== expectedResultSha256) problems.push('the re-evaluated result differs from the candidate that was evaluated in the search')
  if (problems.length) throw new ApiRequestError('INVALID_RESULT', `The strategy result is not usable: ${problems[0]}`, r.status, problems.map((m) => ({ message: m })))
  return e
}

export async function fetchDecisionExport(kind: DecisionExportKind, body: OptimizationRequestBody, opts: ApiOptions = {}): Promise<ExportFile> {
  const r = await post(`/api/decisions/export/${kind}`, body, { timeoutMs: DECISION_TIMEOUT_MS, ...opts }, true)
  if (!r.ok) throw asError(r.status, r.json)
  const m = /filename="([^"]+)"/.exec(r.headers.get('content-disposition') ?? '')
  if (!m) throw new ApiRequestError('BAD_RESPONSE', 'The export has no file name.', r.status)
  return { filename: m[1], mediaType: r.headers.get('content-type') ?? 'application/octet-stream', text: r.text }
}

export interface DecisionApi {
  fetchCapabilities: typeof fetchCapabilities
  runOptimization: typeof runOptimization
  evaluateStrategy: typeof evaluateStrategy
  fetchDecisionExport: typeof fetchDecisionExport
}
export const defaultDecisionApi: DecisionApi = { fetchCapabilities, runOptimization, evaluateStrategy, fetchDecisionExport }
