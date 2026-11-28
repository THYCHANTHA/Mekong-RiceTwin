import { mkdirSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { expect, test, type Page } from '@playwright/test'

/**
 * Day 16: code-splitting. The JavaScript each view actually downloads, measured in the browser. The overview has no 3D scene, so it must not download the
 * three.js chunk (no script over 500 kB). The record is written to RICETWIN_EVIDENCE_DIR when that is set.
 */
const VIEWS: Array<{ name: string; url: string; ready: (p: Page) => Promise<void> }> = [
  { name: 'overview', url: '/?view=overview', ready: async (p) => { await expect(p.getByTestId('ov-status')).toHaveAttribute('data-phase', 'ready', { timeout: 60_000 }) } },
  { name: 'farm', url: '/', ready: async (p) => { await expect(p.getByTestId('farm-scene-host').locator('canvas')).toBeVisible({ timeout: 30_000 }) } },
  { name: 'scenario-lab', url: '/?view=lab', ready: async (p) => { await expect(p.getByTestId('lab-status')).toHaveAttribute('data-phase', 'idle') } },
  { name: 'decision-lab', url: '/?view=decision', ready: async (p) => { await expect(p.getByTestId('decision-status')).toHaveAttribute('data-phase', 'idle', { timeout: 30_000 }) } },
]

test('each view downloads only the JavaScript it needs; the overview never loads three.js', async ({ browser }, info) => {
  test.setTimeout(120_000)
  const record: Record<string, { files: Array<{ file: string; bytes: number }>; totalBytes: number; largestBytes: number }> = {}
  for (const v of VIEWS) {
    const context = await browser.newContext() // fresh context = empty cache, so every needed file is downloaded
    const page = await context.newPage()
    const files: Array<{ file: string; bytes: number }> = []
    page.on('response', async (r) => {
      if (r.url().endsWith('.js') && r.status() === 200) {
        try {
          files.push({ file: r.url().split('/').pop()!, bytes: (await r.body()).length })
        } catch { /* navigation away */ }
      }
    })
    await page.goto(v.url)
    await v.ready(page)
    await page.waitForTimeout(300)
    files.sort((a, b) => b.bytes - a.bytes)
    record[v.name] = { files, totalBytes: files.reduce((s, f) => s + f.bytes, 0), largestBytes: files[0]?.bytes ?? 0 }
    await context.close()
  }
  if (process.env.RICETWIN_EVIDENCE_DIR) {
    const dir = resolve(process.env.RICETWIN_EVIDENCE_DIR)
    mkdirSync(dir, { recursive: true })
    writeFileSync(resolve(dir, `bundle_per_view_${info.project.name}.json`), JSON.stringify({ measuredAtUtc: new Date().toISOString(), note: 'Uncompressed bytes of the JavaScript files each view downloads on a fresh context (production build, vite preview).', views: record }, null, 2) + '\n')
  }
  await info.attach('bundle', { body: JSON.stringify(record, null, 2), contentType: 'application/json' })
  expect(record.overview.largestBytes, JSON.stringify(record.overview.files)).toBeLessThan(500_000)
  expect(record.farm.largestBytes).toBeGreaterThan(500_000) // the 3D views do load the three.js chunk
  expect(record.overview.totalBytes).toBeLessThan(record.farm.totalBytes / 2)
})
