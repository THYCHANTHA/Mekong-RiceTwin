import { checkAgainstSchema, type JsonSchema } from '../contracts/schemaCheck'
import envelopeSchema from '../contracts/simulation_envelope.schema.json'
import errorSchema from '../contracts/simulation_error.schema.json'
import sourcesSchema from '../contracts/simulation_sources.schema.json'
import type { ErrorBody, ErrorResponse, RunRequestBody, SimulationEnvelope, SourcesResponse } from '../contracts/simulationApi'
import { validateSimulationResult } from '../contracts/validate'
import { provenanceProblems } from '../provenance/checkProvenance'

/** Longer than the server's own limit (120 s) so the server's 504 normally arrives first. */
export const CLIENT_TIMEOUT_MS = 150_000

/** A failed request, in a form the UI can show. `code` is stable: the server's error code, or one of the client codes below. */
export class ApiRequestError extends Error {
  readonly code: string
  readonly status: number | null
  readonly details: Array<Record<string, unknown>>
  constructor(code: string, message: string, status: number | null = null, details: Array<Record<string, unknown>> = []) {
    super(message)
    this.name = 'ApiRequestError'
    this.code = code
    this.status = status
    this.details = details
  }
}
/** Client-side codes: NETWORK (server unreachable), CLIENT_TIMEOUT, BAD_RESPONSE (not JSON / wrong shape), INVALID_RESULT (fails the contract), PROVENANCE_MISMATCH, ABORTED. */

export interface ApiOptions {
  fetchImpl?: typeof fetch
  signal?: AbortSignal
  timeoutMs?: number
}

async function call(path: string, init: RequestInit, opts: ApiOptions): Promise<{ status: number; ok: boolean; body: unknown }> {
  const f = opts.fetchImpl ?? fetch
  const ctl = new AbortController()
  let timedOut = false
  const timer = setTimeout(() => {
    timedOut = true
    ctl.abort()
  }, opts.timeoutMs ?? CLIENT_TIMEOUT_MS)
  const onAbort = () => ctl.abort()
  opts.signal?.addEventListener('abort', onAbort)
  try {
    const res = await f(path, { ...init, signal: ctl.signal })
    let body: unknown = null
    try {
      body = await res.json()
    } catch {
      if (res.ok) throw new ApiRequestError('BAD_RESPONSE', 'The server answered with something that is not JSON.', res.status)
    }
    return { status: res.status, ok: res.ok, body }
  } catch (e) {
    if (e instanceof ApiRequestError) throw e
    if (timedOut) throw new ApiRequestError('CLIENT_TIMEOUT', 'The simulation did not answer in time. It may still be running on the server; try again in a moment.')
    if (opts.signal?.aborted) throw new ApiRequestError('ABORTED', 'The request was cancelled.')
    throw new ApiRequestError('NETWORK', 'The simulation server could not be reached. Is the API running?')
  } finally {
    clearTimeout(timer)
    opts.signal?.removeEventListener('abort', onAbort)
  }
}

function asApiError(status: number, body: unknown): ApiRequestError {
  if (body && typeof body === 'object' && checkAgainstSchema(body, errorSchema as unknown as JsonSchema).length === 0) {
    const e = (body as ErrorResponse).error as ErrorBody
    return new ApiRequestError(e.code, e.message, status, e.details)
  }
  return new ApiRequestError(`HTTP_${status}`, `The server answered HTTP ${status}.`, status)
}

export async function fetchSources(opts: ApiOptions = {}): Promise<SourcesResponse> {
  const r = await call('/api/simulations/sources', { method: 'GET' }, opts)
  if (!r.ok) throw asApiError(r.status, r.body)
  const errs = checkAgainstSchema(r.body, sourcesSchema as unknown as JsonSchema)
  if (errs.length) throw new ApiRequestError('BAD_RESPONSE', `The list of data sources has an unexpected shape: ${errs[0]}`, r.status)
  return r.body as SourcesResponse
}

/**
 * Runs one full season on the server and returns the validated envelope. Every failure is an ApiRequestError.
 * Nothing is repaired, filled in or replaced: if this throws, the caller shows the error and no data.
 */
export async function runSimulation(body: RunRequestBody, opts: ApiOptions = {}): Promise<SimulationEnvelope> {
  const r = await call('/api/simulations', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }, opts)
  if (!r.ok) throw asApiError(r.status, r.body)
  const shape = checkAgainstSchema(r.body, envelopeSchema as unknown as JsonSchema)
  if (shape.length) throw new ApiRequestError('BAD_RESPONSE', `The simulation response does not match the contract: ${shape[0]}`, r.status, shape.map((m) => ({ message: m })))
  const env = r.body as SimulationEnvelope
  const rep = validateSimulationResult(env.result)
  if (!rep.ok) throw new ApiRequestError('INVALID_RESULT', `The simulation result is not usable: ${rep.errors[0]}`, r.status, rep.errors.map((m) => ({ message: m })))
  const problems = provenanceProblems(env, body)
  if (problems.length) throw new ApiRequestError('PROVENANCE_MISMATCH', `The result's provenance is inconsistent: ${problems[0]}`, r.status, problems.map((m) => ({ message: m })))
  return env
}

export interface SimulationApi {
  fetchSources: typeof fetchSources
  runSimulation: typeof runSimulation
}

export const defaultApi: SimulationApi = { fetchSources, runSimulation }
