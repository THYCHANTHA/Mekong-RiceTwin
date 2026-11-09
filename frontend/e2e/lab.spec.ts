import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { expect, test, type Page, type Route } from '@playwright/test'

/**
 * Day 8 (G7): the scenario laboratory against the REAL engine. Expected values are fetched independently from the same API (POST /api/comparisons) and compared with what the
 * dashboard and the 3D scene show; no agricultural number is typed in this file.
 */
const EXAG = 3 // documented display exaggeration of ponded water (viz/units.ts)
const IDS = ['normal', 'drought', 'excess_water'] as const
type Sid = (typeof IDS)[number]

interface Metric {
  id: string
  value: number | null
  available: boolean
}
interface Outcome {
  manifest: { scenario_id: Sid; name: string; result_sha256: string; input_sha256: string; original_weather_sha256: string; transformed_weather_sha256: string }
  simulation_id: string
  result: {
    daily: { dates: string[]; crop: { days_after_planting: number[]; canopy_cover_fraction: number[] }; water: { ponded_water_mm: number[] } }
    summary: { dry_yield_t_ha: number; phenology: { harvest_index_build_start_dap: number | null; senescence_start_dap: number | null; peak_canopy_cover_fraction: number } }
  }
  metrics: Metric[]
  economics: { harvest_quantity_kg: number; gross_revenue_usd: number; profit_usd: number; total_cost_usd: number }
}
interface Report {
  comparison_id: string
  report_sha256: string
  series: { dates: string[] }
  outcomes: Outcome[]
  manifest: { manifest_sha256: string }
}
interface Hook {
  canvasMounted: boolean
  frames: number
  drawCalls: number
  triangles: number
  dayIndex: number
  date: string
  plantStage: string | null
  plantScaleY: number
  plots: Record<string, { waterVisible: boolean; waterY: number }>
}
const hook = (page: Page) => page.evaluate(() => (window as unknown as { __RICETWIN_FARM__?: Hook }).__RICETWIN_FARM__ ?? null)
const out = (r: Report, id: Sid) => r.outcomes.find((o) => o.manifest.scenario_id === id)!
const metric = (o: Outcome, id: string) => o.metrics.find((m) => m.id === id)!

function trackBrowserErrors(page: Page, ignore: RegExp | null = null) {
  const errors: string[] = []
  page.on('console', (m) => {
    if (m.type() === 'error' && !(ignore && ignore.test(m.text()))) errors.push(`console.error: ${m.text()}`)
  })
  page.on('pageerror', (e) => errors.push(`pageerror: ${String(e)}`))
  return errors
}

async function groundTruth(page: Page, body: object = {}): Promise<Report> {
  const r = await page.request.post('/api/comparisons', { data: body })
  expect(r.status(), await r.text()).toBe(200)
  return (await r.json()) as Report
}

async function openLab(page: Page) {
  await page.goto('/?view=lab')
  await expect(page.getByTestId('lab-status')).toHaveAttribute('data-phase', 'idle')
  await page.getByTestId('lab-run').click()
  await expect(page.getByTestId('lab-status')).toHaveAttribute('data-phase', 'ready', { timeout: 120_000 })
  await expect.poll(async () => (await hook(page))?.canvasMounted).toBe(true)
}

async function goToDay(page: Page, index: number) {
  await page.getByTestId('timeline-slider').evaluate((el: HTMLInputElement, v: number) => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(el, String(v))
    el.dispatchEvent(new Event('input', { bubbles: true }))
    el.dispatchEvent(new Event('change', { bubbles: true }))
  }, index)
  await expect.poll(async () => (await hook(page))?.dayIndex).toBe(index)
}

/** The documented visual-stage rule (docs/visualization/visualization_mapping.md), applied to the engine's own phenology. */
function expectedStage(o: Outcome, dap: number): string {
  const ph = o.result.summary.phenology
  const cc = o.result.daily.crop.canopy_cover_fraction
  const days = o.result.daily.crop.days_after_planting
  const peak = ph.peak_canopy_cover_fraction
  const tillering = days[cc.findIndex((c) => c >= 0.25 * peak)]
  const repro = Math.max(tillering, ph.harvest_index_build_start_dap ?? ph.senescence_start_dap ?? Infinity)
  const ripening = Math.max(repro, ph.senescence_start_dap ?? Infinity)
  return dap >= ripening ? 'ripening' : dap >= repro ? 'reproductive' : dap >= tillering ? 'tillering' : 'seedling'
}

async function sceneAtActiveScenario(page: Page, o: Outcome, date: string) {
  const i = o.result.daily.dates.indexOf(date)
  const pond = o.result.daily.water.ponded_water_mm[i]
  await expect(page.getByTestId('val-ponded')).toHaveText(`${pond.toFixed(1)} mm`)
  if (pond > 0) {
    await expect.poll(async () => (await hook(page))!.plots.P1.waterVisible).toBe(true)
    await expect.poll(async () => (await hook(page))!.plots.P1.waterY).toBeCloseTo((pond / 1000) * EXAG, 5)
  } else {
    await expect.poll(async () => (await hook(page))!.plots.P1.waterVisible).toBe(false)
  }
  await expect.poll(async () => (await hook(page))!.plantStage, { message: `plant stage for ${o.manifest.name} on ${date}` }).toBe(expectedStage(o, o.result.daily.crop.days_after_planting[i]))
  return i
}

test.describe('G7: the scenario laboratory', () => {
  test('executes NORMAL, DROUGHT and EXCESS WATER and displays the returned values, labels and provenance', async ({ page }) => {
    const errors = trackBrowserErrors(page)
    await openLab(page)
    const gt = await groundTruth(page)
    await expect(page.getByTestId('lab-status')).toContainText(gt.comparison_id)

    // Warnings and model status are visible.
    await expect(page.getByTestId('notice-stress')).toContainText('CONTROLLED STRESS-TEST SCENARIOS')
    await expect(page.getByTestId('notice-stress')).toContainText('not weather forecasts')
    await expect(page.getByTestId('notice-model')).toContainText('PROVISIONAL')
    await expect(page.getByTestId('notice-model')).toContainText('AquaCrop-OSPy 3.1.0')
    await expect(page.getByTestId('notice-flood')).toContainText('Flood damage is NOT simulated and NOT claimed')
    await expect(page.getByTestId('econ-statement')).toContainText('Not real Cambodian farm profit')
    await expect(page.getByTestId('econ-statement')).toContainText('ILLUSTRATIVE PLACEHOLDERS')

    // Three scenarios, three different real results.
    expect(new Set(gt.outcomes.map((o) => o.simulation_id)).size).toBe(3)
    for (const id of IDS) {
      const o = out(gt, id)
      const y = metric(o, 'dry_yield_t_ha').value!
      await expect(page.getByTestId(`scenario-${id}-yield`)).toContainText(y.toFixed(2))
      await expect(page.getByTestId(`chart-yield-dry_yield_t_ha-${id}`)).toHaveAttribute('data-value', String(y))
      for (const mid of ['total_rainfall_mm', 'total_evapotranspiration_mm', 'total_runoff_mm', 'total_deep_percolation_mm']) {
        await expect(page.getByTestId(`chart-water-balance-${mid}-${id}`)).toHaveAttribute('data-value', String(metric(o, mid).value))
      }
      await expect(page.getByTestId(`cmp-dry_yield_t_ha-${id}`)).toContainText(y.toFixed(2))
      await expect(page.getByTestId(`econ-profit-${id}`)).toHaveAttribute('data-raw', String(o.economics.profit_usd))
      await expect(page.getByTestId(`manifest-${id}-transformed`)).toHaveAttribute('title', o.manifest.transformed_weather_sha256)
    }
    expect(metric(out(gt, 'drought'), 'dry_yield_t_ha').value!).toBeLessThan(metric(out(gt, 'normal'), 'dry_yield_t_ha').value! * 0.6)
    expect(metric(out(gt, 'excess_water'), 'total_rainfall_mm').value!).toBeCloseTo(2 * metric(out(gt, 'normal'), 'total_rainfall_mm').value!, 6)

    // Switching the active scenario changes the KPIs and the 3D scenario marker, from the returned results.
    for (const id of IDS) {
      await page.getByTestId(`scenario-${id}`).click()
      await expect(page.getByTestId('kpis')).toHaveAttribute('data-scenario', id)
      await expect(page.getByTestId('lab-farm')).toHaveAttribute('data-scenario', id)
      await expect(page.getByTestId('kpi-dry_yield_t_ha-value')).toHaveAttribute('data-raw', String(metric(out(gt, id), 'dry_yield_t_ha').value))
      await expect(page.getByTestId('prov-id')).toContainText(out(gt, id).simulation_id)
    }
    // An unavailable indicator is shown as such.
    await expect(page.getByTestId('kpi-irrigation_water_productivity_kg_m3-value')).toHaveAttribute('data-available', 'false')
    await expect(page.getByTestId('kpi-irrigation_water_productivity_kg_m3-reason')).toContainText('no irrigation')
    expect(errors, errors.join(' | ')).toEqual([])
  })

  test('the ONE 3D scene follows the active scenario and the selected date: water, plant stage and daily values', async ({ page }) => {
    const errors = trackBrowserErrors(page)
    await openLab(page)
    const gt = await groundTruth(page)
    const [n, d, e] = IDS.map((id) => out(gt, id))
    // A day where the scenarios genuinely differ: the drought scenario is dry while the others hold water.
    const i = n.result.daily.water.ponded_water_mm.findIndex((v, k) => d.result.daily.water.ponded_water_mm[k] === 0 && v > 20 && e.result.daily.water.ponded_water_mm[k] > v)
    expect(i, 'the real results must contain a day where DROUGHT has no ponding and the others do').toBeGreaterThan(0)
    await goToDay(page, i)
    const date = gt.series.dates[i]
    for (const id of IDS) {
      await page.getByTestId(`scenario-${id}`).click()
      await expect(page.getByTestId('selected-date')).toHaveAttribute('data-iso', date) // the SAME calendar date after every switch
      await expect.poll(async () => (await hook(page))!.date).toBe(date)
      await sceneAtActiveScenario(page, out(gt, id), date)
      for (const p of ['P1', 'P2', 'P6']) expect((await hook(page))!.plots[p].waterY, `${p} shows the same field-average depth`).toBeCloseTo((await hook(page))!.plots.P1.waterY, 9)
    }
    // A day where the plant STAGE differs between scenarios (drought senesces earlier): the scene must show each scenario's own stage.
    const dapDiff = n.result.daily.crop.days_after_planting.find((dap) => expectedStage(n, dap) !== expectedStage(d, dap))
    expect(dapDiff, 'the real phenology must make DROUGHT reach a later stage earlier than NORMAL').toBeDefined()
    const j = n.result.daily.crop.days_after_planting.indexOf(dapDiff!)
    await goToDay(page, j)
    const stages: string[] = []
    for (const id of ['normal', 'drought'] as const) {
      await page.getByTestId(`scenario-${id}`).click()
      await sceneAtActiveScenario(page, out(gt, id), gt.series.dates[j])
      stages.push((await hook(page))!.plantStage!)
    }
    expect(stages[0]).not.toBe(stages[1])
    expect(errors, errors.join(' | ')).toEqual([])
  })

  test('timeline behaviour: date changes with the slider and next/prev, and charts mark and select the same day', async ({ page }) => {
    const errors = trackBrowserErrors(page)
    await openLab(page)
    const gt = await groundTruth(page)
    const dates = gt.series.dates
    await expect(page.getByTestId('selected-date')).toHaveAttribute('data-iso', dates[0])
    await goToDay(page, 45)
    await expect(page.getByTestId('selected-date')).toHaveAttribute('data-iso', dates[45])
    for (const c of ['chart-biomass', 'chart-canopy', 'chart-ponding', 'chart-cumulative-et']) await expect(page.getByTestId(`${c}-marker`)).toHaveAttribute('data-date', dates[45])
    await page.getByTestId('btn-next').click()
    await expect(page.getByTestId('selected-date')).toHaveAttribute('data-iso', dates[46])
    await page.getByTestId('btn-prev').click()
    await page.getByTestId('btn-prev').click()
    await expect(page.getByTestId('selected-date')).toHaveAttribute('data-iso', dates[44])
    // The same-date readout below a chart carries the three scenarios' values for the selected date.
    const ro = await page.getByTestId('chart-ponding-readout').innerText()
    for (const id of IDS) {
      const o = out(gt, id)
      const v = o.result.daily.water.ponded_water_mm[o.result.daily.dates.indexOf(dates[44])]
      expect(ro).toContain(`${v.toFixed(v >= 100 ? 0 : 1).replace(/\.0$/, '')} mm`)
    }
    // Clicking a chart changes the day for the whole page, including the 3D scene.
    await page.getByTestId('chart-ponding-plot').scrollIntoViewIfNeeded()
    const box = (await page.getByTestId('chart-ponding-plot').boundingBox())!
    await page.mouse.click(box.x + box.width * 0.8, box.y + box.height * 0.5)
    await expect.poll(async () => (await hook(page))!.dayIndex).toBeGreaterThan(70)
    const idx = (await hook(page))!.dayIndex
    await expect(page.getByTestId('selected-date')).toHaveAttribute('data-iso', dates[idx])
    await expect(page.getByTestId('chart-biomass-marker')).toHaveAttribute('data-date', dates[idx])
    // Reset returns to day 1.
    await page.getByTestId('btn-reset').click()
    await expect(page.getByTestId('selected-date')).toHaveAttribute('data-iso', dates[0])
    expect(errors, errors.join(' | ')).toEqual([])
  })

  test('exports: the four downloads carry provenance, dates, engine version, weather hashes, definitions, units and limitations', async ({ page }) => {
    const errors = trackBrowserErrors(page)
    await openLab(page)
    const gt = await groundTruth(page)
    const download = async (kind: string) => {
      const [dl] = await Promise.all([page.waitForEvent('download'), page.getByTestId(`export-${kind}`).click()])
      expect(dl.suggestedFilename()).toMatch(new RegExp(`^mekong_ricetwin_${kind}_${gt.comparison_id}\\.(csv|json)$`))
      return readFileSync((await dl.path())!, 'utf8')
    }
    const summary = await download('summary_csv')
    const header = summary.split('\n').filter((l) => l.startsWith('#')).join('\n')
    for (const needle of ['AquaCrop-OSPy 3.1.0', gt.comparison_id, gt.report_sha256, 'PROVISIONAL', 'STATEMENT: DROUGHT and EXCESS WATER are controlled synthetic', 'no validated paddy waterlogging yield response', 'ILLUSTRATIVE ESTIMATE', 'LIMITATION:', 'last simulated day per scenario']) {
      expect(header, needle).toContain(needle)
    }
    for (const o of gt.outcomes) for (const h of [o.manifest.original_weather_sha256, o.manifest.transformed_weather_sha256, o.manifest.input_sha256, o.manifest.result_sha256]) expect(header).toContain(h)
    const yieldRow = summary.split('\n').find((l) => l.startsWith('drought,DROUGHT,crop,dry_yield_t_ha'))!
    expect(yieldRow).toContain(`,${out(gt, 'drought').result.summary.dry_yield_t_ha},`)
    expect(yieldRow).toContain(',t/ha,')

    const daily = await download('daily_csv')
    const body = daily.split('\n').filter((l) => !l.startsWith('#') && l.trim())
    expect(body.length).toBe(1 + gt.series.dates.length)
    expect(body[0]).toContain('biomass_g_m2__drought')
    expect(body[1].startsWith('2021-06-15,1,')).toBe(true)
    expect(daily).toContain('units:')
    expect(daily).toContain('AquaCrop-OSPy 3.1.0')

    const manifest = JSON.parse(await download('manifest_json'))
    expect(manifest.manifest.manifest_sha256).toBe(gt.manifest.manifest_sha256)
    expect(manifest.export_header.engine).toEqual({ name: 'AquaCrop-OSPy', version: '3.1.0' })
    expect(manifest.export_header.limitations.length).toBeGreaterThan(3)

    const full = JSON.parse(await download('report_json'))
    expect(full.report.report_sha256).toBe(gt.report_sha256)
    expect(full.report.outcomes.length).toBe(3)
    expect(full.report.outcomes[1].result.daily.dates.length).toBe(out(gt, 'drought').result.daily.dates.length)
    expect(errors, errors.join(' | ')).toEqual([])
  })

  test('changing the economics assumptions recalculates in place: the 3D scene, selected day and active scenario are kept', async ({ page }) => {
    await openLab(page)
    const gt = await groundTruth(page)
    await goToDay(page, 40)
    await page.getByTestId('scenario-drought').click()
    const framesBefore = (await hook(page))!.frames
    await page.getByTestId('econ-price').fill('0.5')
    await page.getByTestId('econ-apply').click()
    for (const id of IDS) await expect(page.getByTestId(`econ-revenue-${id}`)).toHaveAttribute('data-raw', String(out(gt, id).economics.harvest_quantity_kg * 0.5))
    await expect(page.getByTestId('econ-statement')).toContainText('set by you')
    await expect(page.getByTestId('selected-date')).toHaveAttribute('data-iso', gt.series.dates[40])
    await expect(page.getByTestId('kpis')).toHaveAttribute('data-scenario', 'drought')
    await expect.poll(async () => (await hook(page))!.frames).toBeGreaterThan(framesBefore) // the same scene keeps rendering (not torn down)
    // Invalid assumptions are refused without a request.
    await page.getByTestId('econ-price').fill('-3')
    await page.getByTestId('econ-apply').click()
    await expect(page.getByTestId('econ-error')).toContainText('Selling price')
  })

  test('a failing scientific API shows an error and no data', async ({ page }) => {
    const errors = trackBrowserErrors(page, /Failed to load resource: the server responded with a status of 503/)
    await page.route('**/api/comparisons', async (route: Route) => {
      await route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: { code: 'ENGINE_UNAVAILABLE', message: 'the crop engine is not available: test', details: [] } }) })
    })
    await page.goto('/?view=lab')
    await page.getByTestId('lab-run').click()
    await expect(page.getByTestId('lab-error')).toHaveAttribute('data-code', 'ENGINE_UNAVAILABLE')
    await expect(page.getByTestId('lab-error')).toContainText('Nothing is substituted')
    for (const id of ['kpis', 'lab-farm', 'scenario-selector', 'comparison-table', 'chart-yield', 'economics', 'exports']) await expect(page.getByTestId(id), id).toHaveCount(0)
    await expect(page.locator('canvas')).toHaveCount(0)
    expect(errors, errors.join(' | ')).toEqual([])
  })

  test('repeated clicks on Run send one request', async ({ page }) => {
    let posts = 0
    await page.route('**/api/comparisons', async (route: Route) => {
      if (route.request().method() === 'POST' && !route.request().url().includes('/export/')) {
        posts += 1
        await new Promise((r) => setTimeout(r, 600))
      }
      await route.continue()
    })
    await page.goto('/?view=lab')
    await page.getByTestId('lab-run').evaluate((el: HTMLButtonElement) => {
      el.click()
      el.click()
      el.click()
    })
    await expect(page.getByTestId('lab-status')).toHaveAttribute('data-phase', 'ready', { timeout: 120_000 })
    expect(posts).toBe(1)
  })

  test('the existing 3D farm view is unchanged and reachable from the lab', async ({ page }) => {
    await page.goto('/?view=lab')
    await page.getByTestId('nav-farm').click()
    await expect(page.getByTestId('sim-status')).toHaveAttribute('data-phase', 'ready')
    await expect(page.getByTestId('synthetic-notice')).toBeVisible()
    await expect(page.getByTestId('farm-scene-host').locator('canvas')).toBeVisible()
  })

  test('PERFORMANCE record: API time, scenario switching latency and frame rate with the lab layout (evidence, not a promise)', async ({ page }, testInfo) => {
    const errors = trackBrowserErrors(page)
    // API: a configuration the server has not seen (cold: three engine runs) and then the same request again (cached).
    const t0 = Date.now()
    await groundTruth(page, { planting_date: '2020-07-10' })
    const apiColdMs = Date.now() - t0
    const t1 = Date.now()
    await groundTruth(page, { planting_date: '2020-07-10' })
    const apiCachedMs = Date.now() - t1

    await page.goto('/?view=lab')
    const clickAt = Date.now()
    await page.getByTestId('lab-run').click()
    await expect(page.getByTestId('lab-status')).toHaveAttribute('data-phase', 'ready', { timeout: 120_000 })
    await expect(page.getByTestId('chart-economics')).toBeVisible()
    const clickToDashboardMs = Date.now() - clickAt
    await expect.poll(async () => (await hook(page))?.canvasMounted).toBe(true)
    await goToDay(page, 60)

    // Scenario switching: time from the click until the DOM shows the new scenario AND the 3D scene (water mesh + plant stage) has rendered it.
    const switches: number[] = []
    for (let k = 0; k < 12; k++) {
      const id = IDS[(k + 1) % 3]
      const ms = await page.evaluate(async (target) => {
        const w = window as unknown as { __RICETWIN_FARM__: Hook }
        const before = performance.now()
        const framesAtClick = w.__RICETWIN_FARM__.frames
        ;(document.querySelector(`[data-testid="scenario-${target}"]`) as HTMLButtonElement).click()
        await new Promise<void>((res) => {
          const tick = () => {
            const farm = document.querySelector('[data-testid="lab-farm"]') as HTMLElement
            if (farm.dataset.scenario === target && w.__RICETWIN_FARM__.frames >= framesAtClick + 2) res()
            else requestAnimationFrame(tick)
          }
          tick()
        })
        return performance.now() - before
      }, id)
      switches.push(ms)
      await expect(page.getByTestId('kpis')).toHaveAttribute('data-scenario', id)
    }
    // Frame rate with the whole lab page mounted (3D scene + 8 charts + tables).
    const a = (await hook(page))!.frames
    const ta = Date.now()
    await page.waitForTimeout(3000)
    const b = (await hook(page))!.frames
    const fps = ((b - a) * 1000) / (Date.now() - ta)
    const sorted = [...switches].sort((x, y) => x - y)
    const canvasCount = await page.locator('canvas').count()
    expect(canvasCount, 'the lab must mount exactly ONE 3D scene').toBe(1)
    const sceneInfo = (await hook(page))!
    const record = {
      project: testInfo.project.name,
      viewport: page.viewportSize(),
      apiColdMsThreeScenarios: apiColdMs,
      apiCachedMs,
      clickRunToFullDashboardMs: clickToDashboardMs,
      scenarioSwitchMs: { samples: switches.map((x) => +x.toFixed(1)), median: +sorted[sorted.length >> 1].toFixed(1), max: +sorted.at(-1)!.toFixed(1) },
      framesPerSecondWithLabPage: +fps.toFixed(2),
      labPageScene: { canvasCount, drawCalls: sceneInfo.drawCalls, triangles: sceneInfo.triangles },
      measuredAtUtc: new Date().toISOString(),
      note: 'Wall-clock measurements driven by Playwright on one machine, headless. Scenario switch = click until the DOM shows the new scenario and at least two 3D frames were rendered after it. Not a benchmark.',
    }
    // Committed evidence is written ONLY when the gate names its folder (RICETWIN_PERF_EVIDENCE_DIR); otherwise into the git-ignored test-results, so no run can overwrite earlier days' evidence.
    const dir = process.env.RICETWIN_PERF_EVIDENCE_DIR ? resolve(process.env.RICETWIN_PERF_EVIDENCE_DIR) : resolve(process.cwd(), 'test-results', 'perf')
    mkdirSync(dir, { recursive: true })
    writeFileSync(resolve(dir, `perf_lab_${testInfo.project.name}.json`), JSON.stringify(record, null, 2) + '\n')
    await testInfo.attach('performance', { body: JSON.stringify(record, null, 2), contentType: 'application/json' })
    expect(fps).toBeGreaterThan(0.5) // smoke floor only, not a performance claim
    expect(errors, errors.join(' | ')).toEqual([])
  })
})
