import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { DecisionApi } from '../api/decisions'
import type { OptimizationReport } from '../contracts/decisionApi'
import { clone, decisionCapabilities as caps, decisionReport as report } from '../test-utils/fakes'
import { DecisionLab } from './DecisionLab'
import { DecisionSummary } from './DecisionSummary'
import { decisionSummary, irrigationCalendar, rainfedCandidate } from './decisionTradeoffs'

/** Day 15: the decision summary on the REAL recorded optimization (Challenge A: DROUGHT weather, keep 95 %, budget 500 mm). */
beforeEach(() => {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null as never)
})
afterEach(() => vi.restoreAllMocks())

function lab(r: OptimizationReport = report) {
  const api = {
    fetchCapabilities: vi.fn(async () => clone(caps)),
    runOptimization: vi.fn(async () => clone(r)),
    evaluateStrategy: vi.fn(),
    fetchDecisionExport: vi.fn(),
  } as unknown as DecisionApi
  return api
}

describe('trade-offs are differences of report fields', () => {
  const s = decisionSummary(report)
  const sel = report.selected!.outcome
  const base = report.baseline.outcome
  const rf = rainfedCandidate(report)!

  it('water saved, yield kept and profit difference against the full-irrigation reference', () => {
    expect(s.chosenLabel).toBe('selected')
    expect(s.waterSavedMm).toBe(base.irrigation_gross_mm - sel.irrigation_gross_mm)
    expect(s.waterSavedM3Ha).toBe(s.waterSavedMm! * 10)
    expect(s.waterSavedPct).toBeCloseTo((s.waterSavedMm! / base.irrigation_gross_mm) * 100, 12)
    expect(s.yieldRetainedPct).toBeCloseTo((sel.yield_t_ha / report.baseline_yield_t_ha) * 100, 12)
    expect(s.yieldRetainedPct!).toBeGreaterThanOrEqual(report.request.yield_retention_target * 100)
    expect(s.profitVsBaseline).toBeCloseTo(report.selected!.economics.profit_per_ha_usd - report.baseline.economics.profit_per_ha_usd, 9)
  })

  it('the rainfed comparison uses the rainfed candidate of the SAME weather, never the NORMAL reference', () => {
    expect(rf.strategy.method).toBe('rainfed')
    expect(report.normal_reference.weather_scenario).not.toBe(report.request.context.weather_scenario)
    expect(s.gainVsRainfed).toBeCloseTo(sel.yield_t_ha - rf.outcome!.yield_t_ha, 12)
    expect(s.grainPerM3).toBeCloseTo((s.gainVsRainfed! * 1000) / (sel.irrigation_gross_mm * 10), 12)
  })

  it('the irrigation calendar lists the engine-applied events with their derived crop stage', () => {
    const cal = irrigationCalendar(report.selected!)
    expect(cal.map((e) => [e.date, e.dap, e.grossMm])).toEqual(report.selected!.irrigation_events.map((e) => [e.date, e.day_after_planting, e.gross_mm]))
    for (const e of cal) expect(['Seedling', 'Tillering', 'Reproductive development', 'Ripening']).toContain(e.stage)
  })

  it('no feasible strategy and no visitor strategy: no trade-offs are invented', () => {
    const r = clone(report)
    r.status = 'NO_FEASIBLE_STRATEGY'
    r.selected = null
    r.selected_candidate_id = null
    const n = decisionSummary(r)
    expect(n.chosen).toBeNull()
    expect([n.waterSavedMm, n.yieldRetainedPct, n.gainVsRainfed, n.grainPerM3, n.profitVsBaseline]).toEqual([null, null, null, null, null])
    render(<DecisionSummary report={r} />)
    expect(screen.getByTestId('ds-headline').textContent).toContain('No strategy is recommended')
    expect(screen.queryByTestId('ds-cards')).toBeNull()
  })
})

describe('Decision Lab shows the summary first and the daily twin of the strategy in the farm', () => {
  it('summary values, calendar and the server explanation; the twin follows the strategy switch', async () => {
    render(<DecisionLab api={lab()} />)
    await screen.findByTestId('decision-bar')
    fireEvent.click(screen.getByTestId('decision-run'))
    await waitFor(() => expect(screen.getByTestId('decision-status').getAttribute('data-phase')).toBe('ready'))
    const s = decisionSummary(report)
    const summary = screen.getByTestId('decision-summary')
    expect(summary.textContent).toContain(report.selected!.strategy.name)
    expect(screen.getByTestId('ds-water-saved').textContent).toBe(`${s.waterSavedMm!.toFixed(0)} mm`)
    expect(screen.getByTestId('ds-yield-kept').textContent).toBe(`${s.yieldRetainedPct!.toFixed(1)} %`)
    expect(screen.getAllByTestId('ds-event')).toHaveLength(report.selected!.irrigation_events.length)
    for (const line of report.explanation) expect(within(summary).getByTestId('explanation').textContent).toContain(line)
    expect(summary.textContent).toContain('not field-validated')
    // the summary comes before the farm in the page
    expect(summary.compareDocumentPosition(screen.getByTestId('decision-farm')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()

    const twin = screen.getByTestId('decision-twin')
    expect(twin.getAttribute('data-run')).toBe('selected')
    expect(within(twin).getByTestId('irrigation-requirement').textContent).toContain('soil-moisture threshold')
    fireEvent.click(screen.getByTestId('show-normal_reference'))
    expect(screen.getByTestId('decision-twin').getAttribute('data-run')).toBe('normal_reference')
    expect(within(screen.getByTestId('decision-twin')).getByTestId('irrigation-requirement').textContent).toContain('Rainfed run')
  })
})
