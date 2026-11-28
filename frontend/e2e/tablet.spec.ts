import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { expect, test, type Page } from '@playwright/test'

/**
 * Day 15: tablet layouts. Every view at 1024x768 (landscape) and 768x1024 (portrait): no horizontal page overflow, the main controls visible.
 * Screenshots only when RICETWIN_SCREENSHOT_DIR is set.
 */
const VIEWPORTS = [
  { name: 'tablet-landscape', width: 1024, height: 768 },
  { name: 'tablet-portrait', width: 768, height: 1024 },
]
const shotDir = process.env.RICETWIN_SCREENSHOT_DIR ? resolve(process.env.RICETWIN_SCREENSHOT_DIR) : null

/** Widest element that sticks out of the viewport horizontally (tables inside their own scroll container are allowed). */
async function overflow(page: Page): Promise<{ page: number; worst: string | null }> {
  return page.evaluate(() => {
    const vw = document.documentElement.clientWidth
    let worst: string | null = null
    let max = 0
    for (const el of Array.from(document.querySelectorAll('body *'))) {
      const r = (el as HTMLElement).getBoundingClientRect()
      if (r.width === 0 || r.height === 0) continue
      let p = el.parentElement
      let clipped = false
      while (p) {
        const ox = getComputedStyle(p).overflowX
        if (ox === 'auto' || ox === 'scroll' || ox === 'hidden') { clipped = true; break }
        p = p.parentElement
      }
      if (clipped) continue
      const over = r.right - vw
      if (over > max + 0.5) { max = over; worst = `${el.tagName.toLowerCase()}${(el as HTMLElement).dataset.testid ? `[${(el as HTMLElement).dataset.testid}]` : ''}.${(el as HTMLElement).className}`.slice(0, 120) }
    }
    return { page: document.documentElement.scrollWidth - vw, worst: max > 1 ? `${worst} (+${max.toFixed(0)} px)` : null }
  })
}

for (const vp of VIEWPORTS) {
  test.describe(`${vp.name} ${vp.width}x${vp.height}`, () => {
    test.use({ viewport: { width: vp.width, height: vp.height } })

    test('farm, overview, scenario lab and decision lab fit the width and keep their controls visible', async ({ page }, info) => {
      test.setTimeout(240_000)
      const shot = async (name: string) => {
        if (!shotDir) return
        mkdirSync(shotDir, { recursive: true })
        await page.waitForTimeout(500)
        await page.screenshot({ path: resolve(shotDir, `${name}_${vp.name}_${info.project.name}.png`), fullPage: false })
      }
      const problems: string[] = []
      const check = async (view: string) => {
        const o = await overflow(page)
        if (o.page > 1 || o.worst) problems.push(`${view}: page overflow ${o.page} px; ${o.worst ?? ''}`)
      }

      await page.goto('/')
      await expect(page.getByTestId('sim-status')).toHaveAttribute('data-phase', 'ready')
      await expect(page.getByTestId('timeline-slider')).toBeVisible()
      await expect(page.getByTestId('nav-overview')).toBeVisible()
      await check('farm')
      if (vp.width <= 820) {
        // Portrait stacks the side panel under the scene: nothing may be clipped inside the farm area (Day 15 defect: date and selected-day panel were cut off).
        // The selected-day panel must not live inside a nested scroll/clip container that hides content (any ancestor below <body>).
        const nested = await page.evaluate(() => {
          const out: string[] = []
          let el = (document.querySelector('[data-testid="day-summary"]') as HTMLElement).parentElement
          while (el && el !== document.body) {
            const oy = getComputedStyle(el).overflowY
            if ((oy === 'auto' || oy === 'scroll' || oy === 'hidden') && el.scrollHeight > el.clientHeight + 1) out.push(`${el.tagName.toLowerCase()}.${el.className} hides ${el.scrollHeight - el.clientHeight} px`)
            el = el.parentElement
          }
          return out
        })
        for (const n of nested) problems.push(`farm: stacked side panel clipped by ${n}`)
        await page.getByTestId('day-summary').scrollIntoViewIfNeeded()
        await expect(page.getByTestId('day-summary')).toBeInViewport()
        await expect(page.getByTestId('selected-date')).toBeVisible()
      }
      await shot('farm')

      await page.goto('/?view=overview')
      await expect(page.getByTestId('ov-status')).toHaveAttribute('data-phase', 'ready', { timeout: 60_000 })
      await expect(page.getByTestId('ov-run')).toBeVisible()
      await check('overview')
      await shot('overview')

      await page.goto('/?view=lab')
      await page.getByTestId('lab-run').click()
      await expect(page.getByTestId('lab-status')).toHaveAttribute('data-phase', 'ready', { timeout: 120_000 })
      await expect(page.getByTestId('setup-planting')).toBeVisible()
      await check('scenario lab')
      await shot('lab')

      await page.goto('/?view=decision')
      await page.getByTestId('challenge-A').click()
      await page.getByTestId('decision-run').click()
      await expect(page.getByTestId('decision-status')).toHaveAttribute('data-phase', 'ready', { timeout: 150_000 })
      await page.getByTestId('decision-summary').scrollIntoViewIfNeeded()
      await expect(page.getByTestId('decision-summary')).toBeVisible()
      await check('decision lab')
      await shot('decision_summary')

      expect(problems, problems.join('\n')).toEqual([])
    })
  })
}
