import { describe, expect, it, vi } from 'vitest'
import { decisionReportProblems, evaluateStrategy, fetchCapabilities, fetchDecisionExport, runAsEnvelope, runOptimization } from './decisions'
import { ApiRequestError } from './simulations'
import { provenanceProblems } from '../provenance/checkProvenance'
import { clone, decisionCapabilities, decisionReport, jsonResponse } from '../test-utils/fakes'
import type { StrategyEvaluation } from '../contracts/decisionApi'

const fetchOf = (body: unknown, status = 200) => vi.fn(async () => jsonResponse(body, status)) as unknown as typeof fetch

describe('decision API client (recorded REAL report)', () => {
  it('accepts the real report and its runs pass the Day 7 provenance check', async () => {
    expect(decisionReportProblems(decisionReport)).toEqual([])
    const f = fetchOf(decisionReport)
    const r = await runOptimization({ season_water_budget_mm: 500 }, { fetchImpl: f })
    expect(r.optimization_id).toBe(decisionReport.optimization_id)
    const [path, init] = (f as unknown as { mock: { calls: [string, RequestInit][] } }).mock.calls[0]
    expect(path).toBe('/api/decisions/optimize')
    expect(JSON.parse(String(init.body))).toEqual({ season_water_budget_mm: 500 })
    for (const run of [r.baseline, r.normal_reference, r.selected!]) expect(provenanceProblems(runAsEnvelope(run), { source: 'local_scientific', scenario: run.weather_scenario })).toEqual([])
  })

  it.each([
    ['a hash-derived id is altered', (r: typeof decisionReport) => void (r.optimization_id = 'opt_x')],
    ['the selected run belongs to another candidate', (r: typeof decisionReport) => void (r.selected_candidate_id = r.candidates[0].candidate_id)],
    ['a status claims no result but a strategy is selected', (r: typeof decisionReport) => void (r.status = 'NO_FEASIBLE_STRATEGY')],
    ['a candidate is marked feasible without meeting the target', (r: typeof decisionReport) => {
      const c = r.candidates.find((x) => !x.feasible)!
      c.feasible = true
    }],
    ['a Pareto flag disagrees with the frontier', (r: typeof decisionReport) => void (r.candidates[0].pareto_optimal = !r.candidates[0].pareto_optimal)],
    ['the irrigation total disagrees with the daily series', (r: typeof decisionReport) => void (r.selected!.outcome.irrigation_gross_mm += 5)],
    ['a run is relabelled synthetic', (r: typeof decisionReport) => void (r.baseline.provenance.is_synthetic = true)],
    ['a result hash is tampered', (r: typeof decisionReport) => void (r.baseline.provenance.result_sha256 = '0'.repeat(64))],
    ['economics lose the illustrative label', (r: typeof decisionReport) => void ((r.selected!.economics as unknown as { status: string }).status = 'ACTUAL')],
  ])('refuses the report when %s (no data is shown)', async (_, mutate) => {
    const bad = clone(decisionReport)
    mutate(bad)
    await expect(runOptimization({}, { fetchImpl: fetchOf(bad) })).rejects.toMatchObject({ code: expect.stringMatching(/INVALID_RESULT|BAD_RESPONSE/) })
  })

  it('maps server errors, shape errors and network failures to stable codes', async () => {
    const err = { error: { code: 'INVALID_CONFIGURATION', message: 'too many', details: [{ field: 'search', message: 'x' }] } }
    await expect(runOptimization({}, { fetchImpl: fetchOf(err, 422) })).rejects.toMatchObject({ code: 'INVALID_CONFIGURATION', status: 422 })
    await expect(runOptimization({}, { fetchImpl: fetchOf({ nope: 1 }) })).rejects.toMatchObject({ code: 'BAD_RESPONSE' })
    const down = vi.fn(async () => {
      throw new TypeError('fetch failed')
    }) as unknown as typeof fetch
    await expect(runOptimization({}, { fetchImpl: down })).rejects.toBeInstanceOf(ApiRequestError)
    await expect(fetchCapabilities({ fetchImpl: down })).rejects.toMatchObject({ code: 'NETWORK' })
  })

  it('validates the capabilities response', async () => {
    const c = await fetchCapabilities({ fetchImpl: fetchOf(decisionCapabilities) })
    expect(c.methods.filter((m) => m.supported_in_lab).map((m) => m.id).sort()).toEqual(['fixed_schedule', 'optimized', 'rainfed', 'threshold'])
    await expect(fetchCapabilities({ fetchImpl: fetchOf({ ...decisionCapabilities, extra: 1 }) })).rejects.toMatchObject({ code: 'BAD_RESPONSE' })
  })

  it('an inspected candidate must reproduce the hash recorded in the search', async () => {
    const run = clone(decisionReport.selected!)
    const evaluation = { api_version: '1', evaluation_id: 'eva_0123456789abcdef0123', context: decisionReport.request.context, run: { ...run, role: 'inspected' },
      normal_reference_result_sha256: decisionReport.normal_reference.result.result_sha256, economics_inputs: decisionReport.economics_inputs, water_cost: decisionReport.water_cost,
      statements: decisionReport.statements, limitations: decisionReport.limitations, evaluation_sha256: '0123456789abcdef0123' + 'f'.repeat(44) } as StrategyEvaluation
    const body = { context: decisionReport.request.context, strategy: run.strategy }
    await expect(evaluateStrategy(body, run.result.result_sha256, { fetchImpl: fetchOf(evaluation) })).resolves.toBeTruthy()
    await expect(evaluateStrategy(body, 'f'.repeat(64), { fetchImpl: fetchOf(evaluation) })).rejects.toMatchObject({ code: 'INVALID_RESULT' })
  })

  it('exports carry the server file name', async () => {
    const f = vi.fn(async () => new Response('a,b\n', { status: 200, headers: { 'content-type': 'text/csv', 'content-disposition': 'attachment; filename="mekong_ricetwin_candidates_csv_opt_1.csv"' } })) as unknown as typeof fetch
    const file = await fetchDecisionExport('candidates_csv', {}, { fetchImpl: f })
    expect(file).toEqual({ filename: 'mekong_ricetwin_candidates_csv_opt_1.csv', mediaType: 'text/csv', text: 'a,b\n' })
    const g = vi.fn(async () => new Response('x', { status: 200 })) as unknown as typeof fetch
    await expect(fetchDecisionExport('pareto_csv', {}, { fetchImpl: g })).rejects.toMatchObject({ code: 'BAD_RESPONSE' })
  })
})
