import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { expect, test, type Page } from '@playwright/test'

/**
 * Day 17: the guided tour in the real application, against the REAL API and crop engine. The whole tour is walked with the keyboard only (Tab and Enter),
 * the tour's actions operate the real controls, and every highlighted element is a real element of the page. Screenshots only when
 * RICETWIN_SCREENSHOT_DIR is set.
 */
const shotDir = process.env.RICETWIN_SCREENSHOT_DIR ? resolve(process.env.RICETWIN_SCREENSHOT_DIR) : null
async function shot(page: Page, name: string) {
  if (!shotDir) return
  mkdirSync(shotDir, { recursive: true })
  await page.waitForTimeout(700) // let a smooth scroll finish (evidence image only)
  await page.screenshot({ path: resolve(shotDir, `${name}.png`) })
}

/** Press Tab until the given tour button has the focus (at most 5 times), then Enter. Fails if it cannot be reached by keyboard. */
async function keyboardPress(page: Page, testId: string) {
  for (let i = 0; i < 5; i++) {
    if (await page.getByTestId(testId).evaluate((el) => el === document.activeElement)) break
    await page.keyboard.press('Tab')
  }
  await expect(page.getByTestId(testId)).toBeFocused()
  await page.keyboard.press('Enter')
}

async function atStep(page: Page, id: string) {
  await expect(page.getByTestId('tour')).toHaveAttribute('data-step', id, { timeout: 30_000 })
  // focus is on the step title, so a screen reader announces the new step
  await expect(page.getByTestId('tour-title')).toBeFocused()
}

async function highlighted(page: Page, target: string) {
  const el = page.getByTestId(target).first()
  await expect(el).toHaveClass(/tour-highlight/, { timeout: 90_000 })
  // the tour brings the element into view
  await expect(el).toBeInViewport()
}

test('guided tour: all four views, keyboard only, real engine runs through the tour actions', async ({ page }) => {
  test.setTimeout(420_000)
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(String(e)))
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })

  // the header link starts the tour
  await page.goto('/?view=decision')
  await expect(page.getByTestId('tour-start')).toHaveAttribute('href', '/?view=overview&tour=0')
  await page.goto('/?view=overview&tour=0')
  await atStep(page, 'welcome')
  await expect(page.getByTestId('tour-badge-provisional')).toBeVisible()
  await expect(page.getByTestId('tour-prev')).toBeDisabled()
  await expect(page.getByTestId('ov-status')).toHaveAttribute('data-phase', 'ready', { timeout: 60_000 })
  await shot(page, '01_overview_welcome')

  // ---- Overview: settings, crop, water, production, economics, provenance
  for (const [id, target] of [['ov-settings', 'ov-bar'], ['ov-crop', 'ov-crop'], ['ov-water', 'ov-water'], ['ov-production', 'ov-production'], ['ov-economics', 'ov-economics'], ['ov-provenance', 'ov-provenance']]) {
    await keyboardPress(page, 'tour-next')
    await atStep(page, id)
    await highlighted(page, target)
    if (id === 'ov-crop') await shot(page, '02_overview_crop')
    if (id === 'ov-economics') {
      await expect(page.getByTestId('tour-badge-illustrative')).toBeVisible()
      await shot(page, '03_overview_economics')
    }
  }
  // the next step is on another page, and the button says so
  await expect(page.getByTestId('tour-next')).toHaveText('Next: 3D farm')
  await keyboardPress(page, 'tour-next')

  // ---- 3D farm: synthetic first, then the tour runs the crop model with the real controls
  await page.waitForURL(/\/\?tour=7$/)
  await atStep(page, 'farm-intro')
  await expect(page.getByTestId('sim-status')).toHaveAttribute('data-phase', 'ready', { timeout: 60_000 })
  await expect(page.getByTestId('sim-status')).toContainText('SYNTHETIC')
  await expect(page.getByTestId('tour-badge-synthetic')).toBeVisible()
  await shot(page, '04_farm_synthetic_first')
  await keyboardPress(page, 'tour-action')
  await expect(page.getByTestId('tour-action-status')).toHaveAttribute('data-phase', 'done', { timeout: 30_000 })
  await expect(page.getByTestId('source-select')).toHaveValue('local_scientific')
  await expect(page.getByTestId('sim-status')).toContainText('LOCAL SCIENTIFIC', { timeout: 60_000 })
  await expect(page.getByTestId('sim-status')).toHaveAttribute('data-phase', 'ready')
  for (const [id, target] of [['farm-scene', 'farm-scene-host'], ['farm-timeline', 'timeline'], ['farm-crop', 'crop-panel'], ['farm-water', 'water-panel']]) {
    await keyboardPress(page, 'tour-next')
    await atStep(page, id)
    await highlighted(page, target)
    if (id === 'farm-scene') {
      await page.waitForTimeout(1500) // let the 3D scene draw before the screenshot
      await shot(page, '05_farm_scene_scientific')
    }
    if (id === 'farm-water') await shot(page, '06_farm_paddy_water')
  }
  await keyboardPress(page, 'tour-next')

  // ---- Scenario Lab: setup, run (tour action), indicators, keep + second planting date + compare (tour action)
  await page.waitForURL(/view=lab&tour=12$/)
  await atStep(page, 'lab-setup')
  await highlighted(page, 'lab-setup')
  await shot(page, '07_lab_setup')
  await keyboardPress(page, 'tour-next')
  await atStep(page, 'lab-run')
  await keyboardPress(page, 'tour-action')
  await expect(page.getByTestId('lab-status')).toHaveAttribute('data-phase', 'ready', { timeout: 90_000 })
  await keyboardPress(page, 'tour-next')
  await atStep(page, 'lab-kpis')
  await highlighted(page, 'kpis')
  await shot(page, '08_lab_indicators')
  await keyboardPress(page, 'tour-next')
  await atStep(page, 'lab-compare')
  await keyboardPress(page, 'tour-action')
  await expect(page.getByTestId('tour-action-status')).toHaveAttribute('data-phase', 'done', { timeout: 120_000 })
  await expect(page.getByTestId('setup-planting')).toHaveValue('2021-07-15')
  await keyboardPress(page, 'tour-next')
  await atStep(page, 'lab-runs')
  await highlighted(page, 'run-comparison')
  await expect(page.getByTestId('run-comparison')).toContainText('2021-06-15')
  await expect(page.getByTestId('run-comparison')).toContainText('2021-07-15')
  await shot(page, '09_lab_run_comparison')
  await keyboardPress(page, 'tour-next')

  // ---- Decision Lab: setup, evaluation (tour action), summary, limitations, finish
  await page.waitForURL(/view=decision&tour=17$/)
  await atStep(page, 'decision-setup')
  await highlighted(page, 'strategy-selector')
  await shot(page, '10_decision_setup')
  await keyboardPress(page, 'tour-next')
  await atStep(page, 'decision-run')
  await keyboardPress(page, 'tour-action')
  await expect(page.getByTestId('decision-status')).toHaveAttribute('data-phase', 'ready', { timeout: 180_000 })
  await keyboardPress(page, 'tour-next')
  await atStep(page, 'decision-summary')
  await highlighted(page, 'decision-summary')
  await shot(page, '11_decision_summary')
  await keyboardPress(page, 'tour-next')
  await atStep(page, 'decision-limits')
  await highlighted(page, 'decision-limitations')
  await shot(page, '12_decision_limitations')
  await expect(page.getByTestId('tour-next')).toHaveText('Finish the tour')
  await keyboardPress(page, 'tour-next')
  await expect(page.getByTestId('tour')).toHaveCount(0)
  await expect(page).toHaveURL(/\/\?view=decision$/)
  await expect(page.locator('.tour-highlight')).toHaveCount(0)
  expect(errors, errors.join('\n')).toEqual([])
})

test('guided tour: Escape leaves the tour from any step, Previous goes back across pages', async ({ page }) => {
  await page.goto('/?view=lab&tour=12')
  await atStep(page, 'lab-setup')
  await expect(page.getByTestId('tour-prev')).toHaveText('Previous: 3D farm')
  await keyboardPress(page, 'tour-prev')
  await page.waitForURL(/\/\?tour=11$/)
  await atStep(page, 'farm-water')
  await page.keyboard.press('Escape')
  await expect(page.getByTestId('tour')).toHaveCount(0)
  await expect(page).toHaveURL(/\/$/)
  await expect(page.locator('#main-content')).toBeFocused()
})
