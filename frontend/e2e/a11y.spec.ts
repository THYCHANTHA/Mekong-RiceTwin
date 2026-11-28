import { expect, test, type Page } from '@playwright/test'

/** Day 16: keyboard operation and text equivalents in the real application (no new dependency; the axe audit awaits approval of @axe-core/playwright). */
interface Hook { canvasMounted: boolean; dayIndex: number; date: string }
const hook = (page: Page) => page.evaluate(() => (window as unknown as { __RICETWIN_FARM__?: Hook }).__RICETWIN_FARM__ ?? null)

test('keyboard: skip link, and a focused chart moves the selected day of the whole farm page', async ({ page }) => {
  test.setTimeout(90_000)
  await page.goto('/')
  await expect(page.getByTestId('sim-status')).toHaveAttribute('data-phase', 'ready')
  await expect.poll(async () => (await hook(page))?.canvasMounted).toBe(true)

  // the first Tab reaches the skip link; activating it moves focus to the main landmark
  await page.keyboard.press('Tab')
  await expect(page.getByTestId('skip-link')).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page.locator('#main-content')).toBeFocused()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Mekong RiceTwin')

  // a chart of the daily twin: focus it and use the keyboard
  const chart = page.getByTestId('chart-water-storage')
  await chart.focus()
  await expect(chart).toBeFocused()
  const start = (await hook(page))!.dayIndex
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('ArrowRight')
  await expect.poll(async () => (await hook(page))?.dayIndex).toBe(start + 2)
  await page.keyboard.press('End')
  const last = Number(await page.getByTestId('timeline-slider').getAttribute('max'))
  await expect.poll(async () => (await hook(page))?.dayIndex).toBe(last)
  // the 3D view's text equivalent and the slider's spoken value follow the selected day
  const date = (await hook(page))!.date
  await expect(page.getByTestId('farm-scene-host')).toHaveAttribute('aria-label', new RegExp(`on ${date}`))
  await expect(page.getByTestId('timeline-slider')).toHaveAttribute('aria-valuetext', new RegExp(date))
})
