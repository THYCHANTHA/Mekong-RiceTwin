import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { expect, test, type Page } from '@playwright/test'

/**
 * Day 12: the daily crop and paddy-water twin under the 3D farm, against the REAL engine through the REAL API. Expected values come from an independent API call
 * for the same request; no agricultural number is typed here. Screenshots are written only when RICETWIN_SCREENSHOT_DIR is set (evidence capture).
 */
const SCI = { source: 'local_scientific', scenario: 'normal' }
const EXAG = 3

interface Envelope {
  result: {
    daily: {
      dates: string[]
      weather: { rain_mm: number[] }
      crop: { days_after_planting: number[]; biomass_g_m2: number[]; dry_yield_t_ha: number[] }
      water: { ponded_water_mm: number[]; storage_change_mm: number[]; transpiration_mm: number[] }
    }
    summary: { season_length_days: number }
  }
}
interface Hook {
  canvasMounted: boolean
  dayIndex: number
  plots: Record<string, { waterVisible: boolean; waterY: number }>
}
const hook = (page: Page) => page.evaluate(() => (window as unknown as { __RICETWIN_FARM__?: Hook }).__RICETWIN_FARM__ ?? null)
const shotDir = process.env.RICETWIN_SCREENSHOT_DIR ? resolve(process.env.RICETWIN_SCREENSHOT_DIR) : null

async function goToDay(page: Page, index: number) {
  await page.getByTestId('timeline-slider').evaluate((el: HTMLInputElement, v: number) => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(el, String(v))
    el.dispatchEvent(new Event('input', { bubbles: true }))
    el.dispatchEvent(new Event('change', { bubbles: true }))
  }, index)
  await expect.poll(async () => (await hook(page))?.dayIndex).toBe(index)
}

test.describe('Day 12: daily crop and paddy-water twin', () => {
  test('panels show the engine output of the selected day; a chart click moves the whole farm to that day', async ({ page }) => {
    test.setTimeout(120_000)
    const errors: string[] = []
    page.on('pageerror', (e) => errors.push(String(e)))
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
    await page.goto('/')
    await expect(page.getByTestId('sim-status')).toHaveAttribute('data-phase', 'ready')
    // The synthetic season opens first: the twin is there and the page says it is synthetic.
    await expect(page.getByTestId('daily-twin')).toBeVisible()
    await expect(page.getByTestId('synthetic-notice')).toBeVisible()

    await page.getByTestId('source-select').selectOption('local_scientific')
    await page.getByTestId('btn-run').click()
    await expect(page.getByTestId('scientific-notice')).toBeVisible({ timeout: 60_000 })
    await expect.poll(async () => (await hook(page))?.canvasMounted).toBe(true)
    const gt = (await (await page.request.post('/api/simulations', { data: SCI })).json()) as Envelope
    const d = gt.result.daily

    for (const i of [10, 52, d.dates.length - 1]) {
      await goToDay(page, i)
      await expect(page.getByTestId('crop-dap')).toHaveText(`${d.crop.days_after_planting[i]} of ${gt.result.summary.season_length_days}`)
      await expect(page.getByTestId('crop-biomass')).toHaveText(`${d.crop.biomass_g_m2[i].toFixed(0)} g/m²`)
      await expect(page.getByTestId('crop-yield')).toHaveText(`${d.crop.dry_yield_t_ha[i].toFixed(2)} t/ha`)
      expect(Number(await page.getByTestId('w-rain').getAttribute('data-mm'))).toBe(d.weather.rain_mm[i])
      expect(Number(await page.getByTestId('w-tr').getAttribute('data-mm'))).toBe(d.water.transpiration_mm[i])
      expect(Number(await page.getByTestId('w-change').getAttribute('data-mm'))).toBe(d.water.storage_change_mm[i])
      expect(Number(await page.getByTestId('water-status').getAttribute('data-ponded'))).toBe(d.water.ponded_water_mm[i])
      await expect(page.getByTestId('w-balance')).toHaveAttribute('data-closes', 'true')
    }

    // Click near the left edge of the storage chart: day 0 is selected for the whole page, and the 3D water mesh holds day 0's simulated ponding.
    await goToDay(page, 40)
    const plot = page.getByTestId('chart-water-storage-plot')
    await plot.scrollIntoViewIfNeeded()
    const box = (await plot.boundingBox())!
    await page.mouse.click(box.x + 1, box.y + box.height / 2)
    await expect.poll(async () => (await hook(page))?.dayIndex).toBe(0)
    await expect(page.getByTestId('selected-date')).toHaveAttribute('data-iso', d.dates[0])
    const y0 = (d.water.ponded_water_mm[0] / 1000) * EXAG
    await expect.poll(async () => Math.abs((await hook(page))!.plots.P1.waterY - y0)).toBeLessThan(5e-7)

    if (shotDir) {
      mkdirSync(shotDir, { recursive: true })
      await goToDay(page, 52)
      await page.getByTestId('farm-scene-host').scrollIntoViewIfNeeded()
      await page.waitForTimeout(800)
      await page.screenshot({ path: resolve(shotDir, `farm_overview_day52_${test.info().project.name}.png`) })
      await page.setViewportSize({ width: 1280, height: 2600 }) // the panels sit in the farm's scroll container: a tall viewport shows them whole
      await page.waitForTimeout(500)
      await page.getByTestId('crop-panel').screenshot({ path: resolve(shotDir, `crop_development_day52_${test.info().project.name}.png`) })
      await page.getByTestId('water-panel').screenshot({ path: resolve(shotDir, `paddy_water_day52_${test.info().project.name}.png`) })
    }
    expect(errors, errors.join(' | ')).toEqual([])
  })
})
