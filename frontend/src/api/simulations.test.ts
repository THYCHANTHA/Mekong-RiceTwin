import { describe, expect, it, vi } from 'vitest'
import { ApiRequestError, fetchSources, runSimulation } from './simulations'
import { SOURCES_OK, clone, jsonResponse, ospyEnvelope, syntheticEnvelope } from '../test-utils/fakes'

const SCI = { source: 'local_scientific' as const }
const SYN = { source: 'synthetic_demonstration' as const }
const fetchOf = (r: Response | (() => Response | Promise<Response>)) => vi.fn(async () => (typeof r === 'function' ? r() : r)) as unknown as typeof fetch
const failure = async (p: Promise<unknown>): Promise<ApiRequestError> => {
  try {
    await p
  } catch (e) {
    expect(e).toBeInstanceOf(ApiRequestError)
    return e as ApiRequestError
  }
  throw new Error('expected the call to fail')
}

describe('runSimulation: actual API responses', () => {
  it('returns the validated envelope for the local scientific source', async () => {
    const env = await runSimulation(SCI, { fetchImpl: fetchOf(jsonResponse(ospyEnvelope)) })
    expect(env.provenance.engine_name).toBe('AquaCrop-OSPy')
    expect(env.provenance.is_synthetic).toBe(false)
    expect(env.result.daily.dates.length).toBe(104)
  })

  it('returns the validated envelope for the synthetic source', async () => {
    const env = await runSimulation(SYN, { fetchImpl: fetchOf(jsonResponse(syntheticEnvelope)) })
    expect(env.provenance.is_synthetic).toBe(true)
  })

  it('POSTs JSON to /api/simulations with exactly the requested configuration', async () => {
    const f = fetchOf(jsonResponse(ospyEnvelope))
    await runSimulation({ source: 'local_scientific', scenario: 'normal' }, { fetchImpl: f })
    const [url, init] = (f as unknown as { mock: { calls: Array<[string, RequestInit]> } }).mock.calls[0]
    expect(url).toBe('/api/simulations')
    expect(init.method).toBe('POST')
    expect(JSON.parse(init.body as string)).toEqual({ source: 'local_scientific', scenario: 'normal' })
  })
})

describe('runSimulation: failures are reported, never repaired or replaced', () => {
  it('maps the server error body to its stable code, message and details', async () => {
    const body = { error: { code: 'WEATHER_DATA_UNAVAILABLE', message: 'weather data cannot be used', details: [{ field: 'weather_dataset', message: 'checksum mismatch' }] } }
    const e = await failure(runSimulation(SCI, { fetchImpl: fetchOf(jsonResponse(body, 503)) }))
    expect(e.code).toBe('WEATHER_DATA_UNAVAILABLE')
    expect(e.status).toBe(503)
    expect(e.message).toContain('weather data')
    expect(e.details[0]).toMatchObject({ field: 'weather_dataset' })
  })

  it.each([422, 500, 504])('keeps the server code for HTTP %i', async (status) => {
    const e = await failure(runSimulation(SCI, { fetchImpl: fetchOf(jsonResponse({ error: { code: `E${status}`, message: 'm', details: [] } }, status)) }))
    expect(e.code).toBe(`E${status}`)
  })

  it('falls back to an HTTP code when the error body is not the documented shape', async () => {
    const e = await failure(runSimulation(SCI, { fetchImpl: fetchOf(jsonResponse({ detail: 'x' }, 502)) }))
    expect(e.code).toBe('HTTP_502')
  })

  it('reports an unreachable server as NETWORK', async () => {
    const e = await failure(runSimulation(SCI, { fetchImpl: vi.fn(async () => Promise.reject(new TypeError('Failed to fetch'))) as unknown as typeof fetch }))
    expect(e.code).toBe('NETWORK')
  })

  it('reports a non-JSON success as BAD_RESPONSE', async () => {
    const e = await failure(runSimulation(SCI, { fetchImpl: fetchOf(new Response('<html>', { status: 200 })) }))
    expect(e.code).toBe('BAD_RESPONSE')
  })

  it('rejects a response that does not match the contract (BAD_RESPONSE)', async () => {
    const bad = clone(ospyEnvelope) as unknown as Record<string, unknown>
    delete bad.provenance
    const e = await failure(runSimulation(SCI, { fetchImpl: fetchOf(jsonResponse(bad)) }))
    expect(e.code).toBe('BAD_RESPONSE')
  })

  it('rejects a result whose daily series are inconsistent (INVALID_RESULT)', async () => {
    const bad = clone(ospyEnvelope)
    bad.result.daily.crop.biomass_g_m2.pop()
    const e = await failure(runSimulation(SCI, { fetchImpl: fetchOf(jsonResponse(bad)) }))
    expect(e.code).toBe('INVALID_RESULT')
    expect(e.message).toContain('biomass_g_m2')
  })

  it('an empty season is INVALID_RESULT, never an empty scene', async () => {
    const bad = clone(ospyEnvelope)
    for (const g of ['weather', 'crop', 'water'] as const) for (const k of Object.keys(bad.result.daily[g])) (bad.result.daily[g] as unknown as Record<string, unknown[]>)[k] = []
    bad.result.daily.dates = []
    const e = await failure(runSimulation(SCI, { fetchImpl: fetchOf(jsonResponse(bad)) }))
    expect(e.code).toBe('INVALID_RESULT')
  })

  it('times out on the client with CLIENT_TIMEOUT', async () => {
    const hang = vi.fn((_u: string, init: RequestInit) => new Promise<Response>((_res, rej) => init.signal?.addEventListener('abort', () => rej(new DOMException('aborted', 'AbortError'))))) as unknown as typeof fetch
    const e = await failure(runSimulation(SCI, { fetchImpl: hang, timeoutMs: 30 }))
    expect(e.code).toBe('CLIENT_TIMEOUT')
  })

  it('reports a cancelled request as ABORTED', async () => {
    const hang = vi.fn((_u: string, init: RequestInit) => new Promise<Response>((_res, rej) => init.signal?.addEventListener('abort', () => rej(new DOMException('aborted', 'AbortError'))))) as unknown as typeof fetch
    const ctl = new AbortController()
    const p = runSimulation(SCI, { fetchImpl: hang, signal: ctl.signal })
    ctl.abort()
    expect((await failure(p)).code).toBe('ABORTED')
  })
})

describe('runSimulation: provenance is checked on arrival (PROVENANCE_MISMATCH)', () => {
  it('refuses a synthetic result delivered for a scientific request', async () => {
    const e = await failure(runSimulation(SCI, { fetchImpl: fetchOf(jsonResponse(syntheticEnvelope)) }))
    expect(e.code).toBe('PROVENANCE_MISMATCH')
    expect(e.message).toContain('asked for "local_scientific"')
  })

  it('refuses an engine result delivered for a synthetic request', async () => {
    expect((await failure(runSimulation(SYN, { fetchImpl: fetchOf(jsonResponse(ospyEnvelope)) }))).code).toBe('PROVENANCE_MISMATCH')
  })

  it('refuses a scientific envelope whose provenance claims to be synthetic', async () => {
    const bad = clone(ospyEnvelope)
    bad.provenance.is_synthetic = true
    bad.provenance.is_crop_model_output = false
    expect((await failure(runSimulation(SCI, { fetchImpl: fetchOf(jsonResponse(bad)) }))).code).toBe('PROVENANCE_MISMATCH')
  })

  it('refuses a result whose hash differs from the provenance', async () => {
    const bad = clone(ospyEnvelope)
    bad.provenance.result_sha256 = '0'.repeat(64)
    expect((await failure(runSimulation(SCI, { fetchImpl: fetchOf(jsonResponse(bad)) }))).code).toBe('PROVENANCE_MISMATCH')
  })

  it('refuses an envelope that claims to be the official FAO engine', async () => {
    const bad = clone(ospyEnvelope)
    bad.provenance.official_fao = true
    expect((await failure(runSimulation(SCI, { fetchImpl: fetchOf(jsonResponse(bad)) }))).code).toBe('PROVENANCE_MISMATCH')
  })

  it('refuses a different scenario than the one requested', async () => {
    const e = await failure(runSimulation({ source: 'local_scientific', scenario: 'drought' }, { fetchImpl: fetchOf(jsonResponse(ospyEnvelope)) }))
    expect(e.code).toBe('PROVENANCE_MISMATCH')
    expect(e.message).toContain('scenario')
  })

  it('refuses a scientific result that is not marked PROVISIONAL', async () => {
    const bad = clone(ospyEnvelope) as unknown as { provenance: { model_status: string } }
    bad.provenance.model_status = 'NOT_APPLICABLE_SYNTHETIC'
    expect((await failure(runSimulation(SCI, { fetchImpl: fetchOf(jsonResponse(bad)) }))).code).toBe('PROVENANCE_MISMATCH')
  })

  it('refuses a simulation id that is not derived from the result hash', async () => {
    const bad = clone(ospyEnvelope)
    bad.simulation_id = 'sim_00000000000000000000'
    expect((await failure(runSimulation(SCI, { fetchImpl: fetchOf(jsonResponse(bad)) }))).code).toBe('PROVENANCE_MISMATCH')
  })
})

describe('fetchSources', () => {
  it('returns the validated list of sources', async () => {
    const r = await fetchSources({ fetchImpl: fetchOf(jsonResponse(SOURCES_OK)) })
    expect(r.sources.map((s) => s.id)).toEqual(['synthetic_demonstration', 'local_scientific'])
  })
  it('reports a malformed list as BAD_RESPONSE and a failure by its code', async () => {
    expect((await failure(fetchSources({ fetchImpl: fetchOf(jsonResponse({ sources: 3 })) }))).code).toBe('BAD_RESPONSE')
    expect((await failure(fetchSources({ fetchImpl: fetchOf(jsonResponse({ error: { code: 'X', message: 'm', details: [] } }, 500)) }))).code).toBe('X')
  })
})
