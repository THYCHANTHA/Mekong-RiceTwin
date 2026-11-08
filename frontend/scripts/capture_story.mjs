/**
 * Renders the farm scene day by day for a video / image story (LinkedIn etc.). Deterministic per day: it steps the timeline index,
 * waits until the REAL three.js scene reports that day (window.__RICETWIN_FARM__.dayIndex) and takes one screenshot per simulated day.
 * Nothing is faked: every frame is the running app (synthetic demo data banner included). The per-day numbers in manifest.json are read
 * from the committed fixture, and the stage / water height are read back from the live scene.
 *
 *   cd frontend && npm run build && node scripts/capture_story.mjs [--out ../media] [--width 1920] [--height 1080] [--gl gpu|swiftshader]
 *
 * Needs the production build (dist/). Starts its own preview server (port 4181) and its own API (port 8000) and always stops them.
 */
import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { chromium } from '@playwright/test'
import { preview } from 'vite'

const arg = (name, def) => {
  const i = process.argv.indexOf(`--${name}`)
  return i >= 0 ? process.argv[i + 1] : def
}
const OUT = resolve(process.cwd(), arg('out', '../media'))
const W = Number(arg('width', 1920))
const H = Number(arg('height', 1080))
const GL = arg('gl', 'gpu')
const PORT = 4181
const SETTLE_MS = 160 // lets poses (which glide) and wind move a little between frames

const season = JSON.parse(readFileSync(resolve(process.cwd(), 'src/fixtures/synthetic_demo_season_v1.json'), 'utf8'))
const manifestFixture = JSON.parse(readFileSync(resolve(process.cwd(), 'src/fixtures/synthetic_demo_season_v1.manifest.json'), 'utf8'))
const N = season.daily.dates.length

const sha = (buf) => createHash('sha256').update(buf).digest('hex')

async function waitForHealth(url, ms = 30000) {
  const t0 = Date.now()
  while (Date.now() - t0 < ms) {
    try {
      const r = await fetch(url)
      if (r.ok) return
    } catch {
      /* not up yet */
    }
    await new Promise((r) => setTimeout(r, 300))
  }
  throw new Error(`${url} did not become healthy`)
}

async function main() {
  mkdirSync(OUT, { recursive: true })
  const api = spawn(resolve('../backend/.venv/Scripts/python.exe'), ['-m', 'uvicorn', 'ricetwin.api.app:app', '--app-dir', '../backend/src', '--host', '127.0.0.1', '--port', '8000'], {
    stdio: 'ignore',
  })
  let server
  let browser
  try {
    await waitForHealth('http://127.0.0.1:8000/api/health')
    server = await preview({ preview: { port: PORT, host: '127.0.0.1', strictPort: true, proxy: { '/api': 'http://127.0.0.1:8000' } } })
    const args = GL === 'swiftshader' ? ['--use-angle=swiftshader', '--use-gl=angle', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] : []
    browser = await chromium.launch(GL === 'gpu' ? { channel: 'chromium', args } : { args })
    const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 })
    const errors = []
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
    page.on('pageerror', (e) => errors.push(String(e)))
    const hook = () => page.evaluate(() => window.__RICETWIN_FARM__ ?? null)
    const goToDay = async (i) => {
      await page.getByTestId('timeline-slider').evaluate((el, v) => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, String(v))
        el.dispatchEvent(new Event('input', { bubbles: true }))
        el.dispatchEvent(new Event('change', { bubbles: true }))
      }, i)
      await page.waitForFunction((d) => window.__RICETWIN_FARM__?.dayIndex === d, i)
      await page.waitForTimeout(SETTLE_MS)
      await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
    }

    const info = { renderer: null, views: [] }
    for (const view of [{ name: 'overview', plot: null }, { name: 'closeup', plot: 'P5' }]) {
      const dir = resolve(OUT, 'frames', view.name)
      mkdirSync(dir, { recursive: true })
      await page.goto(`http://127.0.0.1:${PORT}/`)
      await page.waitForFunction(() => window.__RICETWIN_FARM__?.canvasMounted === true)
      await page.getByTestId('health-indicator').waitFor()
      if (view.plot) {
        await page.getByTestId(`plot-button-${view.plot}`).click()
        await page.getByTestId('cam-plot').click()
        await page.waitForTimeout(3500) // let the camera glide finish
      }
      const h0 = await hook()
      info.renderer = `${h0.rendererString} | ${h0.vendorString}`
      const box = await page.getByTestId('farm-scene-host').boundingBox()
      const frames = []
      for (let i = 0; i < N; i++) {
        await goToDay(i)
        const file = `day_${String(i + 1).padStart(3, '0')}.png`
        const buf = await page.screenshot({ path: resolve(dir, file) })
        const live = await hook()
        const w = season.daily.water
        const c = season.daily.crop
        frames.push({
          dayIndex: i,
          dayNumber: i + 1,
          date: season.daily.dates[i],
          daysAfterPlanting: c.days_after_planting[i],
          pondedWaterMm: w.ponded_water_mm[i],
          canopyCoverFraction: c.canopy_cover_fraction[i],
          biomassGm2: c.biomass_g_m2[i],
          rainMm: season.daily.weather.rain_mm[i],
          runoffMm: w.runoff_mm[i],
          liveStage: live.plantStage,
          liveWaterY: live.plots.P1?.waterY ?? null,
          liveWaterVisible: live.plots.P1?.waterVisible ?? null,
          file: `frames/${view.name}/${file}`,
          sha256: sha(buf),
        })
        if ((i + 1) % 20 === 0) console.log(`${view.name}: ${i + 1}/${N}`)
      }
      info.views.push({ name: view.name, plot: view.plot, sceneBox: box, frames })
    }
    // Clean stills (scene only: no HUD buttons or plot labels) for the key days, chosen from the data, not by hand.
    const ov = info.views[0].frames
    const keys = new Map()
    const addKey = (label, f) => f && !keys.has(f.dayIndex) && keys.set(f.dayIndex, label)
    addKey('first day', ov[0])
    for (let i = 1; i < ov.length; i++) if (ov[i].liveStage !== ov[i - 1].liveStage) addKey(`${ov[i].liveStage} begins`, ov[i])
    addKey('first day with no standing water', ov.find((f) => f.pondedWaterMm === 0))
    addKey('heaviest rainfall day', ov.reduce((a, b) => (b.rainMm > a.rainMm ? b : a)))
    addKey('last simulated day', ov[ov.length - 1])
    await page.goto(`http://127.0.0.1:${PORT}/`)
    await page.waitForFunction(() => window.__RICETWIN_FARM__?.canvasMounted === true)
    await page.addStyleTag({ content: '.hud, .plot-label { display: none !important; }' })
    mkdirSync(resolve(OUT, 'stills'), { recursive: true })
    const stills = []
    for (const [i, label] of [...keys.entries()].sort((a, b) => a[0] - b[0])) {
      await goToDay(i)
      const file = `stills/scene_day_${String(i + 1).padStart(3, '0')}.png`
      await page.locator('.scene-wrap').screenshot({ path: resolve(OUT, file) })
      stills.push({ dayIndex: i, dayNumber: i + 1, label, file })
    }

    const manifest = {
      kind: 'SYNTHETIC_DEMONSTRATION_FRAMES',
      stills,
      notice: manifestFixture.notice,
      fixture: { id: manifestFixture.fixture_id, version: manifestFixture.fixture_version, result_sha256: manifestFixture.result_sha256 },
      viewport: { width: W, height: H },
      gl: GL,
      renderer: info.renderer,
      generatedUtc: new Date().toISOString(),
      browserErrors: errors,
      views: info.views,
    }
    writeFileSync(resolve(OUT, 'manifest.json'), JSON.stringify(manifest, null, 1) + '\n')
    console.log(`done: ${N} days x ${info.views.length} views, renderer ${info.renderer}, browser errors: ${errors.length}`)
    if (errors.length) process.exitCode = 1
  } finally {
    await browser?.close()
    await server?.close()
    api.kill()
  }
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
