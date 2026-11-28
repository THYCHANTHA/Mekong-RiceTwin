import { mkdirSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { expect, test, type Page } from '@playwright/test'

/**
 * Day 19: the contrast check axe could not finish. The Day 18 axe audit left colour contrast "incomplete" for text inside the SVG charts (axe: "element
 * contains an image node"). This test measures it directly in the real pages, light and dark theme, with real results loaded: for every visible SVG <text>,
 * the computed fill colour (with fill-opacity and opacity) against the background behind the chart, found by walking up the ancestors and blending any
 * semi-transparent backgrounds. WCAG 2.2 1.4.3: 4.5:1, or 3:1 for large text (24 px, or 18.66 px bold).
 * Limit: a coloured SVG shape drawn behind a label inside the chart (none is used behind text in these charts) would not be seen as the background.
 * Report per page and theme: RICETWIN_EVIDENCE_DIR, else test-results/.
 */
const outDir = resolve(process.env.RICETWIN_EVIDENCE_DIR ?? 'test-results')

const VIEWS: Array<{ name: string; url: string; ready: (p: Page) => Promise<void> }> = [
  { name: 'overview', url: '/?view=overview', ready: async (p) => { await expect(p.getByTestId('ov-status')).toHaveAttribute('data-phase', 'ready', { timeout: 90_000 }) } },
  {
    name: 'farm-twin', url: '/', ready: async (p) => {
      await expect(p.getByTestId('sim-status')).toHaveAttribute('data-phase', 'ready', { timeout: 60_000 })
      await p.getByTestId('source-select').selectOption('local_scientific')
      await p.getByTestId('btn-run').click()
      await expect(p.getByTestId('sim-status')).toContainText('LOCAL SCIENTIFIC', { timeout: 60_000 })
    },
  },
  { name: 'scenario-lab', url: '/?view=lab', ready: async (p) => { await p.getByTestId('lab-run').click(); await expect(p.getByTestId('lab-status')).toHaveAttribute('data-phase', 'ready', { timeout: 120_000 }) } },
  { name: 'decision-lab', url: '/?view=decision', ready: async (p) => { await p.getByTestId('decision-run').click(); await expect(p.getByTestId('decision-status')).toHaveAttribute('data-phase', 'ready', { timeout: 180_000 }) } },
]

interface Measured { text: string; chart: string; fill: string; background: string; ratio: number; required: number; fontPx: number; bold: boolean }

async function measure(page: Page): Promise<Measured[]> {
  return page.evaluate(() => {
    const parse = (c: string): [number, number, number, number] | null => {
      const m = c.match(/rgba?\(([^)]+)\)/)
      if (!m) return null
      const p = m[1].split(/[ ,/]+/).filter(Boolean).map(Number)
      return [p[0], p[1], p[2], p.length > 3 ? p[3] : 1]
    }
    const blend = (top: number[], bottom: number[]) => [0, 1, 2].map((i) => top[i] * top[3] + bottom[i] * (1 - top[3]))
    const lum = (rgb: number[]) => {
      const f = (v: number) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4 }
      return 0.2126 * f(rgb[0]) + 0.7152 * f(rgb[1]) + 0.0722 * f(rgb[2])
    }
    const backgroundOf = (el: Element): number[] => {
      const layers: number[][] = []
      for (let e: Element | null = el.closest('svg')?.parentElement ?? null; e; e = e.parentElement) {
        const c = parse(getComputedStyle(e).backgroundColor)
        if (c && c[3] > 0) { layers.push(c); if (c[3] >= 1) break }
      }
      let bg = parse(getComputedStyle(document.body).backgroundColor) ?? [255, 255, 255, 1]
      if (bg[3] < 1) bg = [255, 255, 255, 1]
      let rgb = bg.slice(0, 3)
      for (const layer of layers.reverse()) rgb = blend(layer, rgb)
      return rgb
    }
    const out: Array<Record<string, unknown>> = []
    for (const t of Array.from(document.querySelectorAll('svg text'))) {
      const text = (t.textContent ?? '').trim()
      const r = (t as SVGGraphicsElement).getBoundingClientRect()
      if (!text || r.width === 0 || r.height === 0) continue
      const cs = getComputedStyle(t)
      if (cs.visibility === 'hidden' || cs.display === 'none') continue
      const fill = parse(cs.fill)
      if (!fill) continue
      let alpha = fill[3] * Number(cs.fillOpacity || 1)
      for (let e: Element | null = t; e && e.tagName.toLowerCase() !== 'html'; e = e.parentElement) alpha *= Number(getComputedStyle(e).opacity || 1)
      const bg = backgroundOf(t)
      const fg = blend([fill[0], fill[1], fill[2], alpha], bg)
      const [hi, lo] = [lum(fg), lum(bg)].sort((a, b) => b - a)
      const fontPx = parseFloat(cs.fontSize)
      const bold = Number(cs.fontWeight) >= 700 || cs.fontWeight === 'bold'
      const large = fontPx >= 24 || (bold && fontPx >= 18.66)
      const chart = t.closest('[data-testid]')?.getAttribute('data-testid') ?? '?'
      out.push({ text: text.slice(0, 40), chart, fill: cs.fill, background: `rgb(${bg.map((v) => Math.round(v)).join(', ')})`, ratio: Math.round(((hi + 0.05) / (lo + 0.05)) * 100) / 100, required: large ? 3 : 4.5, fontPx, bold })
    }
    return out as unknown as Measured[]
  })
}

for (const theme of ['light', 'dark'] as const) {
  test.describe(`SVG chart text contrast, ${theme} theme`, () => {
    test.use({ colorScheme: theme })
    for (const view of VIEWS) {
      test(`${view.name}: every chart label meets WCAG 1.4.3`, async ({ page }, info) => {
        test.setTimeout(240_000)
        await page.goto(view.url)
        await view.ready(page)
        await page.waitForTimeout(500)
        const all = await measure(page)
        const failing = all.filter((m) => m.ratio < m.required)
        mkdirSync(outDir, { recursive: true })
        const lowest = [...all].sort((a, b) => a.ratio - b.ratio).slice(0, 5)
        writeFileSync(resolve(outDir, `chart_text_${view.name}_${theme}_${info.project.name}.json`), JSON.stringify({ view: view.name, theme, measured: all.length, failing, lowest }, null, 2) + '\n')
        expect(all.length, 'chart labels were found').toBeGreaterThan(5)
        expect(failing, JSON.stringify(failing.slice(0, 15), null, 2)).toEqual([])
      })
    }
  })
}

test('the measurement can fail: deliberately pale chart text is caught', async ({ page }) => {
  test.setTimeout(120_000)
  await page.goto('/?view=overview')
  await expect(page.getByTestId('ov-status')).toHaveAttribute('data-phase', 'ready', { timeout: 90_000 })
  await page.addStyleTag({ content: 'svg text { fill: #c8c8c8 !important; }' }) // about 1.7:1 on white
  const all = await measure(page)
  expect(all.filter((m) => m.ratio < m.required).length).toBe(all.length)
})