import { expect, test, type Page, type Route } from '@playwright/test'

/**
 * Day 7: the 3D farm driven by the simulation API. The expected values come from the SAME API (fetched independently by the test for the same
 * configuration), so these tests check that what the scene shows is what the engine produced, with no agricultural number typed in here.
 */
const SYN = { source: 'synthetic_demonstration' }
const SCI = { source: 'local_scientific', scenario: 'normal' }
const EXAG = 3 // documented display exaggeration (viz/units.ts)
const SYNTHETIC_NOTICE = 'SYNTHETIC DEMONSTRATION DATA — NOT MEASURED FARM OBSERVATIONS.'

interface Envelope {
  simulation_id: string
  provenance: { engine_name: string; engine_version: string; is_synthetic: boolean; result_sha256: string }
  result: {
    daily: { dates: string[]; crop: { days_after_planting: number[]; canopy_cover_fraction: number[] }; water: { ponded_water_mm: number[]; runoff_mm: number[] } }
    summary: { dry_yield_t_ha: number; phenology: { harvest_index_build_start_dap: number; senescence_start_dap: number; peak_canopy_cover_fraction: number } }
  }
}
interface Hook {
  canvasMounted: boolean
  frames: number
  dayIndex: number
  date: string
  plantStage: string | null
  plantScaleY: number
  plots: Record<string, { waterVisible: boolean; waterY: number }>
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

async function groundTruth(page: Page, body: object): Promise<Envelope> {
  const r = await page.request.post('/api/simulations', { data: body })
  expect(r.status(), await r.text()).toBe(200)
  return (await r.json()) as Envelope
}

async function goToDay(page: Page, index: number) {
  await page.getByTestId('timeline-slider').evaluate((el: HTMLInputElement, v: number) => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(el, String(v))
    el.dispatchEvent(new Event('input', { bubbles: true }))
    el.dispatchEvent(new Event('change', { bubbles: true }))
  }, index)
  await expect.poll(async () => (await hook(page))?.dayIndex).toBe(index)
}

async function runScientific(page: Page, scenario = 'normal') {
  await page.getByTestId('source-select').selectOption('local_scientific')
  if (scenario !== 'normal') await page.getByTestId('scenario-select').selectOption(scenario)
  await page.getByTestId('btn-run').click()
  await expect(page.getByTestId('scientific-notice')).toBeVisible({ timeout: 60_000 })
  await expect(page.getByTestId('sim-status')).toHaveAttribute('data-phase', 'ready')
  await expect.poll(async () => (await hook(page))?.canvasMounted).toBe(true)
}

test.describe('G6: the 3D farm driven by the simulation API', () => {
  test('synthetic mode loads first and is clearly labelled synthetic', async ({ page }) => {
    const errors = trackBrowserErrors(page)
    await page.goto('/')
    await expect(page.getByTestId('sim-status')).toHaveAttribute('data-phase', 'ready')
    await expect(page.getByTestId('synthetic-notice')).toContainText(SYNTHETIC_NOTICE)
    await expect(page.getByTestId('scientific-notice')).toHaveCount(0)
    const badge = page.getByTestId('provenance-badge')
    await expect(badge).toHaveAttribute('data-source', 'synthetic_demonstration')
    await expect(badge).toHaveAttribute('data-synthetic', 'true')
    await expect(page.getByTestId('model-status')).toContainText('NOT_APPLICABLE_SYNTHETIC')
    await expect(page.getByTestId('source-select')).toHaveValue('synthetic_demonstration')
    await expect(page.getByTestId('farm-scene-host').locator('canvas')).toBeVisible()
    const gt = await groundTruth(page, SYN)
    expect(gt.provenance.is_synthetic).toBe(true)
    await expect(page.getByTestId('prov-id')).toContainText(gt.simulation_id)
    expect(errors, errors.join(' | ')).toEqual([])
  })

  test('local scientific mode: loading indicator, provenance, model status, and the scene follows the ACTUAL engine output day by day', async ({ page }) => {
    const errors = trackBrowserErrors(page)
    // Delay the scientific request a little so the loading indicator is observable.
    await page.route('**/api/simulations', async (route: Route) => {
      if (route.request().method() === 'POST' && (route.request().postData() ?? '').includes('local_scientific')) await new Promise((r) => setTimeout(r, 900))
      await route.continue()
    })
    await page.goto('/')
    await expect(page.getByTestId('sim-status')).toHaveAttribute('data-phase', 'ready')
    await page.getByTestId('source-select').selectOption('local_scientific')
    await page.getByTestId('btn-run').click()
    await expect(page.getByTestId('sim-loading')).toBeVisible()
    await expect(page.getByTestId('btn-run')).toBeDisabled()
    await expect(page.getByTestId('scientific-notice')).toBeVisible({ timeout: 60_000 })

    // Provenance and model status are visible, and the synthetic banner is gone.
    await expect(page.getByTestId('synthetic-notice')).toHaveCount(0)
    const badge = page.getByTestId('provenance-badge')
    await expect(badge).toHaveAttribute('data-source', 'local_scientific')
    await expect(badge).toHaveAttribute('data-synthetic', 'false')
    await expect(badge).toContainText('AquaCrop-OSPy 3.1.0')
    await expect(badge).toContainText('PROVISIONAL')
    await expect(page.getByTestId('model-status')).toContainText('PROVISIONAL')
    await expect(page.getByTestId('model-status')).toContainText('NOT_CALIBRATED_NOT_LOCALLY_VALIDATED')
    await expect(page.getByTestId('limitations')).toContainText('BLOCKED BY PERMISSION')

    const gt = await groundTruth(page, SCI)
    expect(gt.provenance.engine_name).toBe('AquaCrop-OSPy')
    await expect(page.getByTestId('prov-id')).toContainText(gt.simulation_id)
    const { dates } = gt.result.daily
    const pond = gt.result.daily.water.ponded_water_mm
    const dap = gt.result.daily.crop.days_after_planting
    await expect.poll(async () => (await hook(page))?.canvasMounted).toBe(true)

    // The season starts on the real planting date and the date follows the timeline.
    expect(dates[0]).toBe('2021-06-15')
    await expect(page.getByTestId('selected-date')).toHaveAttribute('data-iso', dates[0])
    await expect(page.getByTestId('season-yield')).toContainText(gt.result.summary.dry_yield_t_ha.toFixed(2))

    // Water: the real mesh height equals the engine's ponded_water_mm (x documented exaggeration), at several days with different depths.
    const deepest = pond.indexOf(Math.max(...pond))
    const shallow = pond.findIndex((v) => v > 0 && v < pond[deepest] - 25)
    const days = [...new Set([0, shallow, deepest, Math.floor(dates.length / 2), dates.length - 1])].filter((i) => i >= 0)
    const seen = new Set<number>()
    for (const i of days) {
      await goToDay(page, i)
      await expect(page.getByTestId('selected-date')).toHaveAttribute('data-iso', dates[i])
      await expect(page.getByTestId('crop-age')).toContainText(`${dap[i]} days after planting`)
      await expect(page.getByTestId('water-depth-readout')).toHaveAttribute('data-mm', String(pond[i]))
      await expect(page.getByTestId('val-ponded')).toHaveText(`${pond[i].toFixed(1)} mm`)
      if (pond[i] > 0) {
        await expect.poll(async () => (await hook(page))!.plots.P1.waterVisible).toBe(true)
        await expect.poll(async () => (await hook(page))!.plots.P1.waterY).toBeCloseTo((pond[i] / 1000) * EXAG, 5)
      } else {
        await expect.poll(async () => (await hook(page))!.plots.P1.waterVisible).toBe(false)
      }
      seen.add(Math.round(pond[i]))
    }
    expect(seen.size, 'the days checked must have different water depths').toBeGreaterThanOrEqual(3)

    // Crop appearance follows the engine's own phenology milestones.
    const ph = gt.result.summary.phenology
    const at = (d: number) => dap.indexOf(d)
    const stages: Array<[number, string]> = [
      [0, 'seedling'],
      [at(ph.harvest_index_build_start_dap - 5), 'tillering'],
      [at(ph.harvest_index_build_start_dap + 2), 'reproductive'],
      [at(ph.senescence_start_dap + 5), 'ripening'],
    ]
    for (const [i, stage] of stages) {
      expect(i).toBeGreaterThanOrEqual(0)
      await goToDay(page, i)
      await expect.poll(async () => (await hook(page))!.plantStage, { message: `stage on day index ${i}` }).toBe(stage)
    }
    await goToDay(page, 0)
    const small = (await hook(page))!.plantScaleY
    await goToDay(page, gt.result.daily.crop.canopy_cover_fraction.indexOf(ph.peak_canopy_cover_fraction))
    await expect.poll(async () => (await hook(page))!.plantScaleY).toBeGreaterThan(small)
    expect(errors, errors.join(' | ')).toEqual([])
  })

  test('a scenario is executed by the engine and labelled (drought)', async ({ page }) => {
    await page.goto('/')
    await expect(page.getByTestId('sim-status')).toHaveAttribute('data-phase', 'ready')
    await runScientific(page, 'drought')
    const normal = await groundTruth(page, SCI)
    const drought = await groundTruth(page, { source: 'local_scientific', scenario: 'drought' })
    await expect(page.getByTestId('prov-scenario')).toHaveText('drought')
    await expect(page.getByTestId('prov-id')).toContainText(drought.simulation_id)
    await expect(page.getByTestId('season-yield')).toContainText(drought.result.summary.dry_yield_t_ha.toFixed(2))
    expect(drought.result.summary.dry_yield_t_ha).toBeLessThan(normal.result.summary.dry_yield_t_ha)
    await expect(page.getByTestId('limitations')).toContainText('multiplies the rainfall')
  })

  test('switching back to the synthetic source restores the synthetic label', async ({ page }) => {
    await page.goto('/')
    await expect(page.getByTestId('sim-status')).toHaveAttribute('data-phase', 'ready')
    await runScientific(page)
    await page.getByTestId('source-select').selectOption('synthetic_demonstration')
    await page.getByTestId('btn-run').click()
    await expect(page.getByTestId('synthetic-notice')).toBeVisible()
    await expect(page.getByTestId('scientific-notice')).toHaveCount(0)
    await expect(page.getByTestId('provenance-badge')).toHaveAttribute('data-synthetic', 'true')
  })

  test('a failing scientific API shows an error and NO data: synthetic data is never substituted', async ({ page }) => {
    // The failing HTTP response itself is logged by Chromium as a console error; that single known message is excluded, everything else must be silent.
    const errors = trackBrowserErrors(page, /Failed to load resource: the server responded with a status of 503/)
    await page.route('**/api/simulations', async (route: Route) => {
      if (route.request().method() === 'POST' && (route.request().postData() ?? '').includes('local_scientific')) {
        await route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: { code: 'WEATHER_DATA_UNAVAILABLE', message: 'the weather data cannot be used; nothing was executed', details: [] } }) })
      } else await route.continue()
    })
    await page.goto('/')
    await expect(page.getByTestId('sim-status')).toHaveAttribute('data-phase', 'ready')
    await page.getByTestId('source-select').selectOption('local_scientific')
    await page.getByTestId('btn-run').click()
    const card = page.getByTestId('sim-error')
    await expect(card).toBeVisible()
    await expect(card).toHaveAttribute('data-code', 'WEATHER_DATA_UNAVAILABLE')
    await expect(card).toContainText('Synthetic data is never substituted')
    await expect(page.getByTestId('sim-status')).toHaveAttribute('data-phase', 'error')
    for (const id of ['synthetic-notice', 'scientific-notice', 'provenance-badge', 'timeline', 'farm-scene-host']) await expect(page.getByTestId(id), id).toHaveCount(0)
    await expect(page.locator('canvas')).toHaveCount(0)
    expect(errors, errors.join(' | ')).toEqual([])
  })

  test('repeated clicks on Run send one request', async ({ page }) => {
    let posts = 0
    await page.route('**/api/simulations', async (route: Route) => {
      if (route.request().method() === 'POST' && (route.request().postData() ?? '').includes('local_scientific')) {
        posts += 1
        await new Promise((r) => setTimeout(r, 700))
      }
      await route.continue()
    })
    await page.goto('/')
    await expect(page.getByTestId('sim-status')).toHaveAttribute('data-phase', 'ready')
    await page.getByTestId('source-select').selectOption('local_scientific')
    await page.getByTestId('btn-run').evaluate((el: HTMLButtonElement) => {
      el.click()
      el.click()
      el.click()
    })
    await expect(page.getByTestId('scientific-notice')).toBeVisible({ timeout: 60_000 })
    expect(posts).toBe(1)
  })

  test('the scientific option is disabled, with the reason, when the server says it is unavailable', async ({ page }) => {
    await page.route('**/api/simulations/sources', async (route: Route) => {
      const r = await route.fetch()
      const body = await r.json()
      body.sources[1].available = false
      body.sources[1].unavailable_reason = 'the crop engine is not available: test'
      await route.fulfill({ response: r, json: body })
    })
    await page.goto('/')
    await expect(page.getByTestId('source-unavailable')).toContainText('the crop engine is not available')
    await expect(page.getByTestId('source-select').locator('option[value="local_scientific"]')).toBeDisabled()
  })
})
