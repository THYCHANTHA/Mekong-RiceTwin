import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { expect, test, type Page } from '@playwright/test'

/**
 * Day 13: the agricultural overview and the interactive Scenario Lab (planting date, crop, run comparison) against the REAL engine through the REAL API.
 * Expected values come from independent API calls with the same request. Screenshots only when RICETWIN_SCREENSHOT_DIR is set.
 */
interface Outcome {
  manifest: { scenario_id: string; planting_date: string; crop: { engine_crop: string } }
  metrics: Array<{ id: string; value: number | null }>
  economics: { gross_revenue_usd: number; total_cost_usd: number; profit_usd: number; profit_per_ha_usd: number }
  result: { summary: { season_length_days: number } }
}
interface Report { outcomes: Outcome[] }
const shotDir = process.env.RICETWIN_SCREENSHOT_DIR ? resolve(process.env.RICETWIN_SCREENSHOT_DIR) : null
const metric = (o: Outcome, id: string) => o.metrics.find((m) => m.id === id)!.value

async function truth(page: Page, body: object): Promise<Report> {
  const r = await page.request.post('/api/comparisons', { data: body })
  expect(r.status(), await r.text()).toBe(200)
  return (await r.json()) as Report
}

function trackErrors(page: Page) {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(String(e)))
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
  return errors
}

test.describe('Day 13: overview dashboard and interactive Scenario Lab', () => {
  test('overview: default season, values equal the API; another crop and planting date on request', async ({ page }) => {
    test.setTimeout(120_000)
    const errors = trackErrors(page)
    await page.goto('/?view=overview')
    await expect(page.getByTestId('ov-status')).toHaveAttribute('data-phase', 'ready', { timeout: 60_000 })
    const def = (await truth(page, { scenarios: ['normal'] })).outcomes[0]
    expect(Number(await page.getByTestId('ov-revenue').getAttribute('data-value'))).toBe(def.economics.gross_revenue_usd)
    expect(Number(await page.getByTestId('ov-profit').getAttribute('data-value'))).toBe(def.economics.profit_usd)
    await expect(page.getByTestId('ov-production-figures')).toContainText(`${metric(def, 'dry_yield_t_ha')!.toFixed(2)} t/ha`)
    await expect(page.getByTestId('ov-provenance')).toContainText('PROVISIONAL')

    await page.getByTestId('ov-planting').fill('2020-07-01')
    await page.getByTestId('ov-crop-select').selectOption('PaddyRiceGDD')
    await page.getByTestId('ov-run').click()
    await expect(page.getByTestId('ov-provenance')).toContainText('planted 2020-07-01', { timeout: 60_000 })
    const gdd = (await truth(page, { planting_date: '2020-07-01', engine_crop: 'PaddyRiceGDD', scenarios: ['normal'] })).outcomes[0]
    await expect(page.getByTestId('ov-provenance')).toContainText('PaddyRiceGDD')
    await expect(page.getByTestId('ov-crop')).toContainText(`${gdd.result.summary.season_length_days}-day season`)
    expect(Number(await page.getByTestId('ov-profit').getAttribute('data-value'))).toBe(gdd.economics.profit_usd)

    if (shotDir) {
      mkdirSync(shotDir, { recursive: true })
      await page.getByTestId('timeline-slider').evaluate((el: HTMLInputElement) => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(el, '55')
        el.dispatchEvent(new Event('input', { bubbles: true }))
        el.dispatchEvent(new Event('change', { bubbles: true }))
      })
      await page.setViewportSize({ width: 1280, height: 1500 })
      await page.waitForTimeout(400)
      await page.screenshot({ path: resolve(shotDir, `overview_dashboard_${test.info().project.name}.png`), fullPage: true })
    }
    expect(errors, errors.join(' | ')).toEqual([])
  })

  test('lab: planting date and crop go to the API; two kept runs are compared with the API values; daily twin of the active scenario', async ({ page }) => {
    test.setTimeout(180_000)
    const errors = trackErrors(page)
    let lastBody: Record<string, unknown> | null = null
    page.on('request', (r) => { if (r.url().endsWith('/api/comparisons') && r.method() === 'POST') lastBody = JSON.parse(r.postData() ?? '{}') })
    await page.goto('/?view=lab')
    await page.getByTestId('lab-run').click()
    await expect(page.getByTestId('lab-status')).toHaveAttribute('data-phase', 'ready', { timeout: 120_000 })
    expect(lastBody).toEqual({})
    await expect(page.getByTestId('lab-twin')).toBeVisible()
    await page.getByTestId('lab-keep').click()

    await page.getByTestId('setup-planting').fill('2020-07-01')
    await page.getByTestId('setup-crop').selectOption('PaddyRiceGDD')
    await page.getByTestId('lab-run').click()
    await expect(page.getByTestId('lab-run-settings')).toContainText('2020-07-01', { timeout: 120_000 })
    expect(lastBody).toEqual({ planting_date: '2020-07-01', engine_crop: 'PaddyRiceGDD' })
    await page.getByTestId('lab-keep').click()

    const a = (await truth(page, {})).outcomes.find((o) => o.manifest.scenario_id === 'normal')!
    const b = (await truth(page, { planting_date: '2020-07-01', engine_crop: 'PaddyRiceGDD' })).outcomes.find((o) => o.manifest.scenario_id === 'normal')!
    const table = page.getByTestId('compare-table')
    await expect(table).toBeVisible()
    const cell = (id: string, k: number) => table.locator(`[data-testid^="compare-${id}-"]`).nth(k)
    expect(Number(await cell('yield', 0).getAttribute('data-value'))).toBe(metric(a, 'dry_yield_t_ha'))
    expect(Number(await cell('yield', 1).getAttribute('data-value'))).toBe(metric(b, 'dry_yield_t_ha'))
    expect(Number(await cell('duration', 1).getAttribute('data-value'))).toBe(metric(b, 'crop_duration_days'))
    expect(Number(await cell('profit', 0).getAttribute('data-value'))).toBe(a.economics.profit_per_ha_usd)
    await expect(page.getByTestId('compare-explain')).toContainText('not field-validated')

    if (shotDir) {
      mkdirSync(shotDir, { recursive: true })
      await page.setViewportSize({ width: 1280, height: 1800 })
      await page.getByTestId('lab-setup').screenshot({ path: resolve(shotDir, `lab_settings_${test.info().project.name}.png`) })
      await page.getByTestId('run-comparison').scrollIntoViewIfNeeded()
      await page.waitForTimeout(400)
      await page.getByTestId('run-comparison').screenshot({ path: resolve(shotDir, `scenario_comparison_${test.info().project.name}.png`) })
      await page.getByTestId('lab-twin').screenshot({ path: resolve(shotDir, `lab_daily_twin_${test.info().project.name}.png`) })
    }
    expect(errors, errors.join(' | ')).toEqual([])
  })
})
