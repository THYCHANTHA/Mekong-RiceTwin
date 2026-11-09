import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { expect, test, type Page } from '@playwright/test'

/**
 * Day 9 (G8): the Smart Farm Decision Lab against the REAL engine. The request the page sends is captured and replayed independently against the same API
 * (ground truth); the dashboard and the REAL three.js objects (water mesh height, inflow marker, timeline day) are compared with it. No agricultural number is typed here.
 */
const EXAG = 3 // documented display exaggeration of ponded water (viz/units.ts)

interface Run {
  role: string
  strategy: { strategy_id: string; method: string }
  result: { result_sha256: string; daily: { dates: string[]; water: { ponded_water_mm: number[]; irrigation_reported_mm: number[] } } }
  irrigation_events: Array<{ date: string; gross_mm: number }>
}
interface Report {
  optimization_id: string
  report_sha256: string
  status: string
  selected_candidate_id: string | null
  selected: Run | null
  user: Run | null
  baseline: Run
  normal_reference: Run
  candidates: Array<{ candidate_id: string; status: string; feasible: boolean; pareto_optimal: boolean; result_sha256: string | null; outcome: { irrigation_gross_mm: number } | null }>
  pareto: { frontier_ids: string[] }
  request: { season_water_budget_mm: number }
}
interface Hook {
  canvasMounted: boolean
  frames: number
  dayIndex: number
  date: string
  plots: Record<string, { waterVisible: boolean; waterY: number }>
  irrigationInflowVisible: boolean
  irrigationMm: number
}
const hook = (page: Page) => page.evaluate(() => (window as unknown as { __RICETWIN_FARM__?: Hook }).__RICETWIN_FARM__ ?? null)

function trackBrowserErrors(page: Page, ignore: RegExp | null = null) {
  const errors: string[] = []
  page.on('console', (m) => {
    if (m.type() === 'error' && !(ignore && ignore.test(m.text()))) errors.push(`console.error: ${m.text()}`)
  })
  page.on('pageerror', (e) => errors.push(`pageerror: ${String(e)}`))
  return errors
}

/**
 * The SwiftShader project runs Chromium's old headless shell, which STOPS issuing requestAnimationFrame callbacks when nothing changes on screen and no
 * input arrives (diagnosed Day 10: 0 rAF callbacks in 3 s; any mouse input resumes rendering). Values written by the render loop (mesh height, inflow
 * visibility) therefore need a frame to be drawn. `frameNudge` moves the mouse by one pixel over the page HEADER (never over the 3D canvas, so the camera
 * is not touched) before each read. The assertions are unchanged; a normal browser renders continuously and does not need it.
 */
let nudgeX = 0
async function frameNudge(page: Page) {
  nudgeX = 1 - nudgeX
  await page.mouse.move(10 + nudgeX, 10)
}

async function goToDay(page: Page, index: number) {
  await page.getByTestId('timeline-slider').evaluate((el: HTMLInputElement, v: number) => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(el, String(v))
    el.dispatchEvent(new Event('input', { bubbles: true }))
    el.dispatchEvent(new Event('change', { bubbles: true }))
  }, index)
  await expect.poll(async () => (await hook(page))?.dayIndex).toBe(index)
}

async function fill(page: Page, testId: string, value: string) {
  const el = page.getByTestId(testId)
  await el.fill(value)
  await expect(el).toHaveValue(value)
}

/** Steps 1-6 of the brief: open, choose a strategy, budget, target, run, observe. Returns the request the page sent and the independently fetched report. */
async function configureAndRun(page: Page): Promise<{ body: Record<string, unknown>; truth: Report }> {
  await page.goto('/?view=decision') // 1. open the lab
  await expect(page.getByTestId('decision-status')).toHaveAttribute('data-phase', 'idle')
  await page.getByTestId('weather-select').selectOption('drought')
  await page.getByTestId('strategy-fixed_schedule').check() // 2. choose an irrigation strategy (the default weekly schedule from the editor)
  await expect(page.getByTestId('schedule-editor')).toBeVisible()
  await fill(page, 'budget-input', '150') // 3. water budget
  await fill(page, 'target-input', '95') // 4. yield-retention target
  const sent = page.waitForRequest((r) => r.url().endsWith('/api/decisions/optimize') && r.method() === 'POST')
  await page.getByTestId('decision-run').click() // 5. start the optimization
  await expect(page.getByTestId('decision-loading')).toBeVisible()
  const body = JSON.parse((await sent).postData() ?? '{}') as Record<string, unknown>
  await expect(page.getByTestId('decision-status')).toHaveAttribute('data-phase', 'ready', { timeout: 150_000 })
  expect(body.season_water_budget_mm).toBe(150)
  expect(body.yield_retention_target).toBe(0.95)
  expect((body.user_strategy as { method: string }).method).toBe('fixed_schedule')
  const r = await page.request.post('/api/decisions/optimize', { data: body }) // ground truth: the same request, replayed independently
  expect(r.status(), await r.text()).toBe(200)
  return { body, truth: (await r.json()) as Report }
}

test.describe('G8: the Smart Farm Decision Lab', () => {
  test('choose, configure, run, observe REAL candidates, switch strategies, see the 3D water and timeline follow, export', async ({ page }) => {
    test.setTimeout(240_000)
    const errors = trackBrowserErrors(page)
    const { body, truth } = await configureAndRun(page)

    // 6. the page shows the server's real results (deterministic: replaying the request gives the same report)
    await expect(page.getByTestId('decision-status')).toContainText(truth.optimization_id)
    await expect(page.getByTestId('candidate-row')).toHaveCount(truth.candidates.length)
    await expect(page.getByTestId('optimization-results')).toHaveAttribute('data-status', truth.status)
    const rows = page.getByTestId('candidate-row')
    for (const c of truth.candidates) {
      const row = rows.and(page.locator(`[data-id="${c.candidate_id}"]`))
      await expect(row).toHaveAttribute('data-feasible', String(c.feasible))
      await expect(row).toHaveAttribute('data-pareto', String(c.pareto_optimal))
    }
    await expect(page.getByTestId('pareto-point').and(page.locator('[data-pareto="true"]'))).toHaveCount(truth.pareto.frontier_ids.length)
    const user = truth.candidates.find((c) => c.candidate_id === 'visitor_strategy')!
    expect(user.outcome!.irrigation_gross_mm).toBeGreaterThan(0)
    if (user.outcome!.irrigation_gross_mm > truth.request.season_water_budget_mm + 1e-6) await expect(rows.and(page.locator('[data-id="visitor_strategy"]'))).toContainText('above the 150 mm budget')

    // the farm opens on the first available run; every run's water and irrigation is the engine's
    await expect.poll(async () => (await hook(page))?.canvasMounted).toBe(true)
    const first = truth.selected ?? truth.user!
    const firstKey = truth.selected ? 'selected' : 'user'
    await expect(page.getByTestId('decision-farm')).toHaveAttribute('data-run', firstKey)
    await expect(page.getByTestId('strategy-inspector')).toHaveAttribute('data-result', first.result.result_sha256)

    // 7-9. pick a day where the active run irrigated and the NORMAL reference has a different ponded depth, then switch: water level, inflow marker, timeline date follow
    const ref = truth.normal_reference
    const day = first.result.daily.dates.findIndex((d, i) => first.result.daily.water.irrigation_reported_mm[i] > 0 && ref.result.daily.dates.includes(d) &&
      Math.abs(first.result.daily.water.ponded_water_mm[i] - ref.result.daily.water.ponded_water_mm[ref.result.daily.dates.indexOf(d)]) > 1)
    expect(day, 'an irrigation day where the two runs differ').toBeGreaterThanOrEqual(0)
    const date = first.result.daily.dates[day]
    await goToDay(page, day)
    // Mesh values are written by the render loop: wait for a frame that drew this day (see frameNudge for the headless-shell behaviour).
    const firstY = (first.result.daily.water.ponded_water_mm[day] / 1000) * EXAG
    await expect.poll(async () => { await frameNudge(page); return Math.abs((await hook(page))!.plots.P1.waterY - firstY) }).toBeLessThan(5e-7)
    await expect.poll(async () => { await frameNudge(page); return (await hook(page))!.irrigationInflowVisible }).toBe(true)
    const before = (await hook(page))!
    expect(before.date).toBe(date)
    expect(before.irrigationMm).toBe(first.result.daily.water.irrigation_reported_mm[day])
    await expect(page.getByTestId('irrigation-hud')).toBeVisible()
    await expect(page.getByTestId('timeline-irrigation-tick')).toHaveCount(first.irrigation_events.length)

    await page.getByTestId('show-normal_reference').click()
    await expect(page.getByTestId('decision-farm')).toHaveAttribute('data-run', 'normal_reference')
    const refDay = ref.result.daily.dates.indexOf(date)
    await expect.poll(async () => (await hook(page))?.date).toBe(date) // the timeline keeps the CALENDAR date
    await expect.poll(async () => (await hook(page))?.dayIndex).toBe(refDay)
    const refY = (ref.result.daily.water.ponded_water_mm[refDay] / 1000) * EXAG
    await expect.poll(async () => { await frameNudge(page); return Math.abs((await hook(page))!.plots.P1.waterY - refY) }).toBeLessThan(5e-7) // the next rendered frame holds the new run's water
    await expect.poll(async () => { await frameNudge(page); return (await hook(page))!.irrigationInflowVisible }).toBe(false)
    const after = (await hook(page))!
    expect(Math.abs(after.plots.P1.waterY - before.plots.P1.waterY)).toBeGreaterThan(0.002) // the 3D water level changed with the strategy
    expect(after.irrigationInflowVisible).toBe(false) // rainfed: no irrigation event
    await expect(page.getByTestId('irrigation-hud')).toBeHidden()
    await expect(page.getByTestId('timeline-irrigation-tick')).toHaveCount(0)
    await expect(page.getByTestId('inspector-day')).toHaveAttribute('data-date', date)

    // inspect another candidate: executed in full on the server; its hash must equal the one recorded in the search
    const other = truth.candidates.find((c) => c.status === 'EVALUATED' && c.candidate_id !== truth.selected_candidate_id && c.outcome!.irrigation_gross_mm > 0)!
    await page.getByTestId(`inspect-${other.candidate_id}`).click()
    await expect(page.getByTestId('decision-farm')).toHaveAttribute('data-run', 'inspected', { timeout: 60_000 })
    await expect(page.getByTestId('strategy-inspector')).toHaveAttribute('data-result', other.result_sha256!)
    await expect.poll(async () => (await hook(page))?.date).toBe(date)

    // 10. export the comparison report: the downloaded file is the server's, for the same request, with hashes and limitations
    const dl = page.waitForEvent('download')
    await page.getByTestId('dexport-comparison_report').click()
    const file = await dl
    expect(file.suggestedFilename()).toBe(`mekong_ricetwin_comparison_report_${truth.optimization_id}.md`)
    const text = readFileSync((await file.path())!, 'utf8')
    for (const needle of [truth.optimization_id, truth.baseline.result.result_sha256, ref.result.result_sha256, 'PROVISIONAL', 'NOT AGRICULTURAL ADVICE', '## Limitations', 'gross']) expect(text).toContain(needle)
    await expect(page.getByTestId('dexport-message')).toContainText('Saved')
    const dl2 = page.waitForEvent('download')
    await page.getByTestId('dexport-candidates_csv').click()
    const csv = readFileSync((await (await dl2).path())!, 'utf8')
    expect(csv.split('\n').filter((l) => l && !l.startsWith('#')).length - 1).toBe(truth.candidates.length)
    expect(body.user_strategy).toBeTruthy()
    expect(errors, errors.join(' | ')).toEqual([])
  })

  test('a challenge loads editable settings; an impossible target is reported as NO_FEASIBLE_STRATEGY with nothing selected', async ({ page }) => {
    test.setTimeout(180_000)
    const errors = trackBrowserErrors(page)
    await page.goto('/?view=decision')
    await page.getByTestId('challenge-B').click()
    await expect(page.getByTestId('challenges')).toContainText('EXPERIMENT - NOT AGRICULTURAL ADVICE')
    await expect(page.getByTestId('budget-input')).toHaveValue('100')
    await fill(page, 'budget-input', '20')
    await fill(page, 'target-input', '100')
    await page.getByTestId('decision-run').click()
    await expect(page.getByTestId('decision-status')).toHaveAttribute('data-phase', 'ready', { timeout: 150_000 })
    await expect(page.getByTestId('optimization-results')).toHaveAttribute('data-status', 'NO_FEASIBLE_STRATEGY')
    await expect(page.getByTestId('explanation')).toContainText('Nothing was relaxed')
    await expect(page.getByTestId('show-selected')).toHaveCount(0)
    await expect(page.getByTestId('pareto-selected')).toHaveCount(0)
    await expect(page.getByTestId('candidate-row').and(page.locator('[data-feasible="true"]'))).toHaveCount(0)
    expect(errors, errors.join(' | ')).toEqual([])
  })

  test('a failing API shows an error and NO data; an invalid configuration is explained', async ({ page }) => {
    const errors = trackBrowserErrors(page, /Failed to load resource/)
    await page.route('**/api/decisions/optimize', (route) => route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ error: { code: 'ENGINE_ERROR', message: 'the crop engine failed: provoked', details: [] } }) }))
    await page.goto('/?view=decision')
    await page.getByTestId('decision-run').click()
    await expect(page.getByTestId('decision-error')).toHaveAttribute('data-code', 'ENGINE_ERROR')
    await expect(page.getByTestId('candidate-table')).toHaveCount(0)
    await expect(page.locator('canvas')).toHaveCount(0)
    await page.unroute('**/api/decisions/optimize')
    // a schedule date outside the season is rejected by the server before anything runs
    await page.getByTestId('strategy-fixed_schedule').check()
    await fill(page, 'schedule-dap-0', '150')
    await fill(page, 'schedule-dap-1', '150')
    await page.getByTestId('decision-run').click()
    await expect(page.getByTestId('decision-error')).toHaveAttribute('data-code', /INVALID_(REQUEST|CONFIGURATION)/)
    expect(errors, errors.join(' | ')).toEqual([])
  })

  test('PERFORMANCE record: search latency (cold and cached), strategy switching and frame rate (evidence, not a promise)', async ({ page }, testInfo) => {
    test.setTimeout(240_000)
    const errors = trackBrowserErrors(page)
    const body = { context: { weather_scenario: 'drought', planting_date: '2020-07-01' }, yield_retention_target: 0.95, season_water_budget_mm: 400 }
    const t0 = Date.now()
    const cold = await page.request.post('/api/decisions/optimize', { data: body, timeout: 200_000 })
    const apiColdMs = Date.now() - t0
    expect(cold.status()).toBe(200)
    const coldReport = await cold.json()
    const t1 = Date.now()
    const warm = await (await page.request.post('/api/decisions/optimize', { data: body })).json()
    const apiCachedMs = Date.now() - t1
    expect(warm.report_sha256).toBe(coldReport.report_sha256) // deterministic

    await page.goto('/?view=decision')
    await page.getByTestId('challenge-A').click()
    const clickAt = Date.now()
    await page.getByTestId('decision-run').click()
    await expect(page.getByTestId('decision-status')).toHaveAttribute('data-phase', 'ready', { timeout: 150_000 })
    await expect(page.getByTestId('pareto-chart')).toBeVisible()
    const clickToResultsMs = Date.now() - clickAt
    await expect.poll(async () => (await hook(page))?.canvasMounted).toBe(true)
    await goToDay(page, 60)
    const keys = ['baseline', 'normal_reference', 'selected']
    const switches: number[] = []
    for (let k = 0; k < 9; k++) {
      const key = keys[k % 3]
      switches.push(await page.evaluate(async (target) => {
        const w = window as unknown as { __RICETWIN_FARM__: Hook }
        const t = performance.now()
        const f0 = w.__RICETWIN_FARM__.frames
        ;(document.querySelector(`[data-testid="show-${target}"]`) as HTMLButtonElement).click()
        await new Promise<void>((res) => {
          const tick = () => ((document.querySelector('[data-testid="decision-farm"]') as HTMLElement).dataset.run === target && w.__RICETWIN_FARM__.frames >= f0 + 2 ? res() : requestAnimationFrame(tick))
          tick()
        })
        return performance.now() - t
      }, key))
    }
    const a = (await hook(page))!.frames
    const ta = Date.now()
    await page.waitForTimeout(3000)
    const fps = (((await hook(page))!.frames - a) * 1000) / (Date.now() - ta)
    const sorted = [...switches].sort((x, y) => x - y)
    expect(await page.locator('canvas').count(), 'the decision lab mounts exactly ONE 3D scene').toBe(1)
    const record = {
      project: testInfo.project.name,
      viewport: page.viewportSize(),
      search: { candidates: coldReport.search.candidate_count, engineExecutionsCold: coldReport.performance.engine_executions, serverWallSecondsCold: coldReport.performance.wall_seconds,
        cacheHitRateWarm: warm.performance.cache_hit_rate, engineExecutionsWarm: warm.performance.engine_executions },
      apiColdMs, apiCachedMs, clickRunToResultsMs: clickToResultsMs,
      strategySwitchMs: { samples: switches.map((x) => +x.toFixed(1)), median: +sorted[sorted.length >> 1].toFixed(1), max: +sorted.at(-1)!.toFixed(1) },
      framesPerSecondWithDecisionPage: +fps.toFixed(2),
      measuredAtUtc: new Date().toISOString(),
      note: 'Wall-clock measurements driven by Playwright on one machine, headless. Cold = a planting date no earlier test used (every run executes); cached = the same request again. Not a benchmark.',
    }
    // Committed evidence is written ONLY when the gate names its folder (RICETWIN_PERF_EVIDENCE_DIR); otherwise into the git-ignored test-results, so no run can overwrite earlier days' evidence.
    const dir = process.env.RICETWIN_PERF_EVIDENCE_DIR ? resolve(process.env.RICETWIN_PERF_EVIDENCE_DIR) : resolve(process.cwd(), 'test-results', 'perf')
    mkdirSync(dir, { recursive: true })
    writeFileSync(resolve(dir, `perf_decision_${testInfo.project.name}.json`), JSON.stringify(record, null, 2) + '\n')
    await testInfo.attach('performance', { body: JSON.stringify(record, null, 2), contentType: 'application/json' })
    expect(fps).toBeGreaterThan(0.5)
    expect(errors, errors.join(' | ')).toEqual([])
  })
})
