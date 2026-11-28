import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { expect, test, type Page } from '@playwright/test'

/**
 * Day 18: presenter mode in the real application, against the real API and engine. The 5-minute script is walked with a presentation clicker's keys
 * (Page Down) only, the tour actions run the engine, and the timer, section and speaker notes are shown. Screenshots only when RICETWIN_SCREENSHOT_DIR is set.
 */
const shotDir = process.env.RICETWIN_SCREENSHOT_DIR ? resolve(process.env.RICETWIN_SCREENSHOT_DIR) : null
async function shot(page: Page, name: string) {
  if (!shotDir) return
  mkdirSync(shotDir, { recursive: true })
  await page.waitForTimeout(700)
  await page.screenshot({ path: resolve(shotDir, `${name}.png`) })
}
async function at(page: Page, id: string, section: number) {
  await expect(page.getByTestId('tour')).toHaveAttribute('data-step', id, { timeout: 30_000 })
  await expect(page.getByTestId('tour-section')).toHaveText(new RegExp(`^Section ${section} of 10`))
}
const clicker = (page: Page) => page.keyboard.press('PageDown')

test('presenter mode: the 5-minute script with a clicker, real engine runs, timer and speaker notes', async ({ page }) => {
  test.setTimeout(300_000)
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(String(e)))
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })

  await page.goto('/?view=overview&tour=0&script=demo5')
  await at(page, 'welcome', 1)
  await expect(page.getByTestId('tour-progress')).toContainText('5-minute demonstration · step 1 of 10')
  await expect(page.getByTestId('tour-timer')).toContainText('of 5:00')
  await expect(page.getByTestId('tour-notes')).toContainText('not yet calibrated for Cambodia')
  await expect(page.getByTestId('ov-status')).toHaveAttribute('data-phase', 'ready', { timeout: 90_000 })
  await shot(page, 'presenter_01_introduction')

  await clicker(page)
  await at(page, 'ov-provenance', 2)
  await clicker(page)
  await page.waitForURL(/\/\?tour=2&script=demo5$/)
  await at(page, 'farm-intro', 3)
  await expect(page.getByTestId('sim-status')).toHaveAttribute('data-phase', 'ready', { timeout: 60_000 })
  await page.getByTestId('tour-action').click()
  await expect(page.getByTestId('sim-status')).toContainText('LOCAL SCIENTIFIC', { timeout: 60_000 })
  await page.getByTestId('tour-title').focus() // back on the card, as after a mouse click the presenter's clicker keeps working
  await clicker(page)
  await at(page, 'farm-scene', 3)
  await shot(page, 'presenter_02_farm_3d')
  await clicker(page)
  await at(page, 'farm-water', 5)
  await expect(page.getByTestId('tour-notes')).toContainText('898 mm of rain')
  await clicker(page)

  await page.waitForURL(/view=lab&tour=5&script=demo5$/)
  await at(page, 'lab-run', 6)
  await page.getByTestId('tour-action').click()
  await expect(page.getByTestId('lab-status')).toHaveAttribute('data-phase', 'ready', { timeout: 120_000 })
  await page.getByTestId('tour-title').focus()
  await clicker(page)
  await at(page, 'lab-kpis', 7)
  // the notes quote the recorded default results; the page shows the same values for the default settings
  await expect(page.getByTestId('tour-notes')).toContainText('7.32')
  await expect(page.getByTestId('kpi-dry_yield_t_ha-value')).toContainText('7.32')
  await shot(page, 'presenter_03_scenario_comparison')
  await clicker(page)

  await page.waitForURL(/view=decision&tour=7&script=demo5$/)
  await at(page, 'decision-run', 8)
  await page.getByTestId('tour-action').click()
  await expect(page.getByTestId('decision-status')).toHaveAttribute('data-phase', 'ready', { timeout: 180_000 })
  await page.getByTestId('tour-title').focus()
  await clicker(page)
  await at(page, 'decision-summary', 9)
  await expect(page.getByTestId('ds-headline')).toContainText('Threshold 30 %')
  await expect(page.getByTestId('ds-headline')).toContainText('100 mm of irrigation in 4 events')
  await shot(page, 'presenter_04_decision_summary')
  await clicker(page)
  await at(page, 'decision-limits', 10)
  // hide the notes for a shared screen
  await page.getByTestId('tour-notes-toggle').click()
  await expect(page.getByTestId('tour-notes')).toHaveText('Show speaker notes')
  await shot(page, 'presenter_05_limitations_notes_hidden')
  await expect(page.getByTestId('tour-next')).toHaveText('Finish the tour')
  expect(errors, errors.join('\n')).toEqual([])
})
