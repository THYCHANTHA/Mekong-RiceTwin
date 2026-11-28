import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { expect, test, type Page } from '@playwright/test'

/**
 * Day 14: the realism pass keeps the scene tied to the model. On the REAL engine run, the soil material (colour, cracks) and the plant tint must follow the
 * selected day's simulated soil water, ponding and transpiration, computed here from an independent API response with the documented mappings.
 * Screenshots of three model states are written only when RICETWIN_SCREENSHOT_DIR is set.
 */
const SOIL_RANGE_MIN_MM = 10
const CRACK_WETNESS = 0.5
interface Env {
  result: { daily: { dates: string[]; water: { ponded_water_mm: number[]; soil_water_mm: number[]; transpiration_mm: number[]; transpiration_potential_mm: number[] } } }
}
interface Hook {
  canvasMounted: boolean
  dayIndex: number
  soil: { wetness: number; cracksOpacity: number; cracksVisible: boolean; color: string }
  plantStressTint: number
  plantStage: string | null
  shadows: boolean
  frames: number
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

test('the soil, cracks and leaf tint follow the simulated water state of the selected day', async ({ page }, testInfo) => {
  test.setTimeout(120_000)
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(String(e)))
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
  await page.goto('/')
  await expect(page.getByTestId('sim-status')).toHaveAttribute('data-phase', 'ready')
  await page.getByTestId('source-select').selectOption('local_scientific')
  await page.getByTestId('btn-run').click()
  await expect(page.getByTestId('scientific-notice')).toBeVisible({ timeout: 60_000 })
  await expect.poll(async () => (await hook(page))?.canvasMounted).toBe(true)
  const gt = (await (await page.request.post('/api/simulations', { data: { source: 'local_scientific', scenario: 'normal' } })).json()) as Env
  const w = gt.result.daily.water
  const min = Math.min(...w.soil_water_mm)
  const max = Math.max(...w.soil_water_mm)
  const expected = (i: number) => {
    const ponded = w.ponded_water_mm[i] > 1e-6
    const wet = ponded || max - min < SOIL_RANGE_MIN_MM ? 1 : Math.min(1, Math.max(0, (w.soil_water_mm[i] - min) / (max - min)))
    const cracks = ponded ? 0 : Math.min(1, Math.max(0, (CRACK_WETNESS - wet) / CRACK_WETNESS))
    const trx = w.transpiration_potential_mm[i]
    return { wet, cracks, stress: trx > 1e-9 ? Math.min(1, Math.max(0, 1 - w.transpiration_mm[i] / trx)) : 0 }
  }
  const ponded = w.ponded_water_mm.findIndex((p, i) => p > 50 && i > 40)
  const driest = w.soil_water_mm.indexOf(min)
  const ripening = gt.result.daily.dates.length - 6
  const nudge = async () => page.mouse.move(10 + Math.random(), 10) // frame on the software renderer (see decision.spec frameNudge)
  for (const [name, i] of [['ponded', ponded], ['driest', driest], ['ripening', ripening]] as const) {
    await goToDay(page, i)
    const e = expected(i)
    await expect.poll(async () => { await nudge(); return Math.abs((await hook(page))!.soil.wetness - e.wet) }, { message: `${name} wetness` }).toBeLessThan(1e-9)
    const h = (await hook(page))!
    expect(h.soil.cracksVisible, `${name} cracks visible`).toBe(e.cracks > 0.01)
    expect(Math.abs(h.soil.cracksOpacity - Math.min(1, e.cracks * 0.9)), `${name} crack opacity`).toBeLessThan(1e-6)
    expect(Math.abs(h.plantStressTint - e.stress), `${name} stress tint`).toBeLessThan(1e-9)
    if (shotDir) {
      mkdirSync(shotDir, { recursive: true })
      await page.waitForTimeout(600)
      await page.getByTestId('farm-scene-host').screenshot({ path: resolve(shotDir, `farm_${name}_day${i + 1}_${testInfo.project.name}.png`) })
    }
  }
  expect(driest).toBeGreaterThanOrEqual(0)
  const shadows = (await hook(page))!.shadows
  expect(shadows).toBe(testInfo.project.name !== 'chromium-swiftshader') // shadow maps only on the hardware renderer
  expect(errors, errors.join(' | ')).toEqual([])
})
