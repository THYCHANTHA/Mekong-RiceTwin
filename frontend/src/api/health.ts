export interface HealthResponse {
  status: 'ok'
  service: string
  /** Day 19: project version; optional so an older API is still accepted. */
  version?: string
}

export type HealthState =
  | { kind: 'loading' }
  | { kind: 'ok'; service: string; version?: string }
  | { kind: 'error'; message: string }

/** Validates an unknown JSON value against the /api/health contract. Never guesses. */
export function parseHealth(value: unknown): HealthResponse {
  if (typeof value !== 'object' || value === null) throw new Error('health: not an object')
  const v = value as Record<string, unknown>
  if (v.status !== 'ok') throw new Error(`health: status is ${JSON.stringify(v.status)}, expected "ok"`)
  if (typeof v.service !== 'string' || v.service.length === 0) throw new Error('health: missing service')
  if (v.version !== undefined && (typeof v.version !== 'string' || !/^\d+\.\d+\.\d+$/.test(v.version))) throw new Error('health: version is not MAJOR.MINOR.PATCH')
  return typeof v.version === 'string' ? { status: 'ok', service: v.service, version: v.version } : { status: 'ok', service: v.service }
}

export async function fetchHealth(fetchImpl: typeof fetch = fetch): Promise<HealthResponse> {
  const res = await fetchImpl('/api/health')
  if (!res.ok) throw new Error(`health: HTTP ${res.status}`)
  return parseHealth(await res.json())
}
