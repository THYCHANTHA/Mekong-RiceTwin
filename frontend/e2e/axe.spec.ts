import { mkdirSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'

/**
 * Day 18: automated accessibility audit with axe-core (approved dev-only dependency @axe-core/playwright) on the four views and the guided tour, in the light
 * and the dark theme, with real content loaded (the engine runs through the real API). Rules: WCAG 2.0/2.1/2.2 A and AA.
 * The test FAILS on any violation of impact "serious" or "critical". Every result (all impacts, plus axe's "incomplete" = needs manual review) is written
 * to a JSON report: RICETWIN_EVIDENCE_DIR if set, else test-results/.
 *
 * Intentional exclusions: none of the application's own markup is excluded. axe cannot judge the pixels inside the WebGL <canvas> (the 3D scene); that
 * scene has a text equivalent (role="img" with a description, Day 16), which axe does check.
 * "Incomplete" (needs manual review), recorded with axe's own reasons in each report: colour contrast that axe could not compute. Day 18 runs: mostly text
 * inside the SVG charts ("element contains an image node"), plus very short or symbol-only labels and a few overlapped elements. The colours those
 * charts and labels use are checked by the palette contrast unit test (src/a11y/contrast.test.ts) in both themes.
 */
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']
const BLOCKING = new Set(['serious', 'critical'])
const outDir = resolve(process.env.RICETWIN_EVIDENCE_DIR ?? 'test-results')

type View = { name: string; url: string; ready: (page: Page) => Promise<void> }

const VIEWS: View[] = [
  {
    name: 'overview',
    url: '/?view=overview',
    ready: async (page) => { await expect(page.getByTestId('ov-status')).toHaveAttribute('data-phase', 'ready', { timeout: 90_000 }) },
  },
  {
    name: 'farm',
    url: '/',
    ready: async (page) => {
      await expect(page.getByTestId('sim-status')).toHaveAttribute('data-phase', 'ready', { timeout: 60_000 })
      await page.getByTestId('source-select').selectOption('local_scientific')
      await page.getByTestId('btn-run').click()
      await expect(page.getByTestId('sim-status')).toContainText('LOCAL SCIENTIFIC', { timeout: 60_000 })
    },
  },
  {
    name: 'scenario-lab',
    url: '/?view=lab',
    ready: async (page) => {
      await page.getByTestId('lab-run').click()
      await expect(page.getByTestId('lab-status')).toHaveAttribute('data-phase', 'ready', { timeout: 120_000 })
    },
  },
  {
    name: 'decision-lab',
    url: '/?view=decision',
    ready: async (page) => {
      await page.getByTestId('decision-run').click()
      await expect(page.getByTestId('decision-status')).toHaveAttribute('data-phase', 'ready', { timeout: 180_000 })
    },
  },
  {
    name: 'guided-tour',
    url: '/?view=overview&tour=1',
    ready: async (page) => {
      await expect(page.getByTestId('ov-status')).toHaveAttribute('data-phase', 'ready', { timeout: 90_000 })
      await expect(page.getByTestId('tour')).toBeVisible()
    },
  },
]

for (const theme of ['light', 'dark'] as const) {
  test.describe(`axe audit, ${theme} theme`, () => {
    test.use({ colorScheme: theme })
    for (const view of VIEWS) {
      test(`${view.name}: no serious or critical WCAG A/AA violations`, async ({ page }, info) => {
        test.setTimeout(240_000)
        await page.goto(view.url)
        await view.ready(page)
        await page.waitForTimeout(500) // let charts and transitions settle
        const results = await new AxeBuilder({ page }).withTags(TAGS).analyze()
        const summary = {
          view: view.name, theme, project: info.project.name, url: view.url, axeVersion: results.testEngine.version, tags: TAGS,
          violations: results.violations.map((v) => ({ id: v.id, impact: v.impact, help: v.help, nodes: v.nodes.length, targets: v.nodes.slice(0, 5).map((n) => n.target.join(' ')) })),
          // axe's own reason for every element it could not decide (for colour contrast usually: background not computable)
          incomplete: results.incomplete.map((v) => ({ id: v.id, impact: v.impact, help: v.help, nodes: v.nodes.length,
            reasons: Object.entries(v.nodes.reduce<Record<string, number>>((acc, n) => { const m = [...n.any, ...n.all, ...n.none].map((c) => c.message).find(Boolean) ?? 'no reason given'; acc[m.replace(/#[0-9a-f]{3,8}/gi, '#…').replace(/[\d.]+(:1)?/g, 'N')] = (acc[m.replace(/#[0-9a-f]{3,8}/gi, '#…').replace(/[\d.]+(:1)?/g, 'N')] ?? 0) + 1; return acc }, {})).sort((a, b) => b[1] - a[1]) })),
          passes: results.passes.length,
        }
        mkdirSync(outDir, { recursive: true })
        writeFileSync(resolve(outDir, `axe_${view.name}_${theme}_${info.project.name}.json`), JSON.stringify(summary, null, 2) + '\n')
        const blocking = summary.violations.filter((v) => BLOCKING.has(v.impact ?? ''))
        expect(blocking, JSON.stringify(blocking, null, 2)).toEqual([])
      })
    }
  })
}
