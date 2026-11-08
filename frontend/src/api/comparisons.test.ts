import { afterEach, describe, expect, it, vi } from 'vitest'
import { ApiRequestError } from './simulations'
import { fetchExport, outcomeAsEnvelope, reportProblems, runComparison, saveFile } from './comparisons'
import { clone, comparisonReport, jsonResponse } from '../test-utils/fakes'

const fetchOf = (r: Response) => vi.fn(async () => r) as unknown as typeof fetch
const failure = async (p: Promise<unknown>): Promise<ApiRequestError> => {
  try {
    await p
  } catch (e) {
    expect(e).toBeInstanceOf(ApiRequestError)
    return e as ApiRequestError
  }
  throw new Error('expected the call to fail')
}

describe('runComparison: actual API response', () => {
  it('returns the validated report and POSTs the requested configuration', async () => {
    const f = fetchOf(jsonResponse(comparisonReport))
    const r = await runComparison({ engine_crop: 'PaddyRice' }, { fetchImpl: f })
    expect(r.outcomes.map((o) => o.manifest.scenario_id)).toEqual(['normal', 'drought', 'excess_water'])
    const [url, init] = (f as unknown as { mock: { calls: Array<[string, RequestInit]> } }).mock.calls[0]
    expect(url).toBe('/api/comparisons')
    expect(JSON.parse(init.body as string)).toEqual({ engine_crop: 'PaddyRice' })
  })

  it('the recorded real report is internally consistent (no problems)', () => {
    expect(reportProblems(comparisonReport)).toEqual([])
  })

  it('exposes each outcome as the envelope shape the Day 7 provenance check understands', () => {
    const e = outcomeAsEnvelope(comparisonReport.outcomes[1], comparisonReport)
    expect(e.source).toBe('local_scientific')
    expect(e.request.scenario).toBe('drought')
    expect(e.simulation_id).toBe(comparisonReport.outcomes[1].simulation_id)
  })
})

describe('runComparison: failures are reported, never repaired or replaced', () => {
  it('maps the server error to its stable code, message and details', async () => {
    const body = { error: { code: 'WEATHER_DATA_UNAVAILABLE', message: 'the weather data cannot be used', details: [{ field: 'weather_dataset', message: 'checksum' }] } }
    const e = await failure(runComparison({}, { fetchImpl: fetchOf(jsonResponse(body, 503)) }))
    expect(e).toMatchObject({ code: 'WEATHER_DATA_UNAVAILABLE', status: 503 })
    expect(e.details[0]).toMatchObject({ field: 'weather_dataset' })
  })

  it.each([403, 422, 500, 504])('keeps the server code for HTTP %i', async (status) => {
    const e = await failure(runComparison({}, { fetchImpl: fetchOf(jsonResponse({ error: { code: `E${status}`, message: 'm', details: [] } }, status)) }))
    expect(e.code).toBe(`E${status}`)
  })

  it('reports an unreachable server, non-JSON, wrong shape and timeouts distinctly', async () => {
    expect((await failure(runComparison({}, { fetchImpl: vi.fn(async () => Promise.reject(new TypeError('x'))) as unknown as typeof fetch }))).code).toBe('NETWORK')
    expect((await failure(runComparison({}, { fetchImpl: fetchOf(new Response('<html>', { status: 200 })) }))).code).toBe('BAD_RESPONSE')
    const bad = clone(comparisonReport) as unknown as Record<string, unknown>
    delete bad.series
    expect((await failure(runComparison({}, { fetchImpl: fetchOf(jsonResponse(bad)) }))).code).toBe('BAD_RESPONSE')
    const hang = vi.fn((_u: string, init: RequestInit) => new Promise<Response>((_r, rej) => init.signal?.addEventListener('abort', () => rej(new DOMException('a', 'AbortError'))))) as unknown as typeof fetch
    expect((await failure(runComparison({}, { fetchImpl: hang, timeoutMs: 20 }))).code).toBe('CLIENT_TIMEOUT')
  })

  it('refuses a report whose result is unusable', async () => {
    const bad = clone(comparisonReport)
    bad.outcomes[1].result.daily.crop.biomass_g_m2.pop()
    const e = await failure(runComparison({}, { fetchImpl: fetchOf(jsonResponse(bad)) }))
    expect(e.code).toBe('INVALID_RESULT')
    expect(e.message).toContain('drought')
  })
})

describe('reportProblems', () => {
  const mutate = (fn: (r: typeof comparisonReport) => void) => {
    const r = clone(comparisonReport)
    fn(r)
    return reportProblems(r).join(' | ')
  }
  it.each<[string, (r: typeof comparisonReport) => void, RegExp]>([
    ['NORMAL not first', (r) => void r.outcomes.reverse(), /NORMAL must be the first/],
    ['outcomes differ from the request', (r) => void (r.request.scenarios = ['normal', 'drought']), /differ from the scenarios that were requested/],
    ['comparison id not derived from the hash', (r) => void (r.comparison_id = 'cmp_x'), /comparison_id/],
    ['manifest hash differs from the result', (r) => void (r.manifest.entries[1].result_sha256 = '0'.repeat(64)), /manifest hashes differ/],
    ['manifest weather hash differs', (r) => void (r.manifest.entries[2].transformed_weather_sha256 = '1'.repeat(64)), /manifest weather hash/],
    ['a synthetic label on a scientific outcome', (r) => void (r.outcomes[1].provenance.is_synthetic = true), /synthetic/],
    ['economics not labelled illustrative', (r) => void ((r.outcomes[0].economics as { status: string }).status = 'REAL'), /illustrative estimate/],
    ['a series of the wrong length', (r) => void r.series.channels[0].by_scenario[0].values.pop(), /values for 104 dates/],
    ['mandatory statements missing', (r) => void (r.statements = []), /mandatory statements/],
  ])('flags: %s', (_n, fn, re) => {
    expect(mutate(fn)).toMatch(re)
  })
})

describe('fetchExport and saveFile', () => {
  const file = (text = 'a,b\n1,2\n') => new Response(text, { status: 200, headers: { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': 'attachment; filename="mekong_ricetwin_summary_csv_cmp_1.csv"' } })

  it('returns the server-built file with its name and media type', async () => {
    const f = fetchOf(file())
    const r = await fetchExport('summary_csv', { engine_crop: 'PaddyRice' }, { fetchImpl: f })
    expect(r).toEqual({ filename: 'mekong_ricetwin_summary_csv_cmp_1.csv', mediaType: 'text/csv; charset=utf-8', text: 'a,b\n1,2\n' })
    expect((f as unknown as { mock: { calls: Array<[string]> } }).mock.calls[0][0]).toBe('/api/comparisons/export/summary_csv')
  })

  it('maps export errors and rejects a response without a file name', async () => {
    const e = await failure(fetchExport('daily_csv', {}, { fetchImpl: fetchOf(jsonResponse({ error: { code: 'LOCAL_ONLY', message: 'm', details: [] } }, 403)) }))
    expect(e.code).toBe('LOCAL_ONLY')
    const none = await failure(fetchExport('daily_csv', {}, { fetchImpl: fetchOf(new Response('x', { status: 200 })) }))
    expect(none.code).toBe('BAD_RESPONSE')
  })

  afterEach(() => vi.restoreAllMocks())
  it('saveFile creates a temporary link with the file name and downloads the bytes', () => {
    const created: string[] = []
    ;(URL as unknown as { createObjectURL: (b: Blob) => string }).createObjectURL = vi.fn(() => {
      created.push('blob:x')
      return 'blob:x'
    })
    ;(URL as unknown as { revokeObjectURL: (u: string) => void }).revokeObjectURL = vi.fn()
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined)
    let seen: HTMLAnchorElement | null = null
    const doc = { createElement: (t: string) => (seen = document.createElement(t) as HTMLAnchorElement), body: document.body } as unknown as Document
    saveFile({ filename: 'x.csv', mediaType: 'text/csv', text: 'a' }, doc)
    expect(created.length).toBe(1)
    expect(click).toHaveBeenCalledTimes(1)
    expect((seen as unknown as HTMLAnchorElement).download).toBe('x.csv')
  })
})
