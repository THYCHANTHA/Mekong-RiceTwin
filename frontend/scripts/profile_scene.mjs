/**
 * Measures what each part of the 3D scene costs, by loading the app with `?hide=<parts>` and counting rendered frames over a fixed wall-clock window.
 * It changes nothing in the app. The frame-rate cap (vsync) is removed so a fast GPU is not hidden behind the display refresh rate.
 *
 *   cd frontend && npm run build && node scripts/profile_scene.mjs [--gl gpu|swiftshader] [--out ../docs/evidence/day07] [--seconds 5] [--rounds 2]
 *
 * Reports frames/s, draw calls and triangles per condition. One machine, one resolution, headless: indicative, not a benchmark.
 * The software renderer (swiftshader) is recorded for information only: optimisation decisions are made from the hardware run.
 */
import { spawn } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { chromium } from '@playwright/test'
import { preview } from 'vite'

const arg = (n, d) => {
  const i = process.argv.indexOf(`--${n}`)
  return i >= 0 ? process.argv[i + 1] : d
}
const GL = arg('gl', 'gpu')
const OUT = resolve(process.cwd(), arg('out', '../docs/evidence/day07'))
const SECONDS = Number(arg('seconds', 3))
const ROUNDS = Number(arg('rounds', 3))
const API_PORT = 8767
const WEB_PORT = 4183
const W = 1280
const H = 720
const DAY_INDEX = 60

const CONDITIONS = [
  ['baseline', ''],
  ['no mist', 'mist'],
  ['no wind sway', 'sway'],
  ['no vapour haze', 'haze'],
  ['no palms', 'palms'],
  ['no tree line', 'trees'],
  ['no huts', 'huts'],
  ['no farmers', 'farmers'],
  ['no foreground fringe', 'fringe'],
  ['no sky dome / environment map', 'sky'],
  ['no rice plants at all', 'plants'],
  ['no scenery (palms, trees, huts, farmers, mist, haze)', 'palms,trees,huts,farmers,mist,haze'],
  ['rice + terrain only', 'palms,trees,huts,farmers,mist,haze,fringe,canals,sky'],
]

async function waitFor(url) {
  for (let i = 0; i < 100; i++) {
    try {
      if ((await fetch(url)).ok) return
    } catch {
      /* not up yet */
    }
    await new Promise((r) => setTimeout(r, 300))
  }
  throw new Error(`${url} not reachable`)
}

async function measure(browser, hide, capped) {
  const page = await browser.newPage({ viewport: { width: W, height: H } })
  const errors = []
  page.on('pageerror', (e) => errors.push(String(e)))
  await page.goto(`http://127.0.0.1:${WEB_PORT}/${hide ? `?hide=${hide}` : ''}`)
  await page.waitForFunction(() => window.__RICETWIN_FARM__?.canvasMounted === true, null, { timeout: 60000 })
  await page.getByTestId('timeline-slider').evaluate((el, v) => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, String(v))
    el.dispatchEvent(new Event('input', { bubbles: true }))
    el.dispatchEvent(new Event('change', { bubbles: true }))
  }, DAY_INDEX)
  await page.waitForFunction((d) => window.__RICETWIN_FARM__?.dayIndex === d, DAY_INDEX)
  await page.waitForTimeout(1500) // warm-up: shader compilation, texture upload
  const a = await page.evaluate(() => ({ f: window.__RICETWIN_FARM__.frames, t: performance.now() }))
  await page.waitForTimeout(SECONDS * 1000)
  const b = await page.evaluate(() => {
    const s = window.__RICETWIN_FARM__
    return { f: s.frames, t: performance.now(), calls: s.drawCalls, tris: s.triangles, geos: s.geometries, tex: s.textures, renderer: s.rendererString }
  })
  await page.close()
  return { fps: +(((b.f - a.f) * 1000) / (b.t - a.t)).toFixed(2), drawCalls: b.calls, triangles: b.tris, geometries: b.geos, textures: b.tex, renderer: b.renderer, pageErrors: errors.length, capped }
}

const api = spawn(resolve('../backend/.venv/Scripts/python.exe'), ['-m', 'uvicorn', 'ricetwin.api.app:app', '--app-dir', '../backend/src', '--host', '127.0.0.1', '--port', String(API_PORT)], { stdio: 'ignore' })
let server
let browser
try {
  await waitFor(`http://127.0.0.1:${API_PORT}/api/health`)
  server = await preview({ preview: { port: WEB_PORT, host: '127.0.0.1', strictPort: true, proxy: { '/api': `http://127.0.0.1:${API_PORT}` } } })
  const uncap = ['--disable-gpu-vsync', '--disable-frame-rate-limit']
  const launch = (extra = []) => (GL === 'gpu' ? chromium.launch({ channel: 'chromium', args: extra }) : chromium.launch({ args: ['--use-angle=swiftshader', '--use-gl=angle', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', ...extra] }))
  browser = await launch(uncap)
  // Paired design: each variant is bracketed by baseline runs and compared with the mean of its two neighbours, so slow drift (thermal state,
  // background load) cancels. The reported cost of a part is the median over rounds of (baseline frame time - frame time without the part).
  const variants = CONDITIONS.slice(1).map(([label, hide]) => ({ label, hide, runs: [], costs: [] }))
  const baselineRuns = []
  const median = (xs) => {
    const a = [...xs].sort((x, y) => x - y)
    const m = a.length >> 1
    return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2
  }
  const ms = (fps) => 1000 / fps
  for (let round = 0; round < ROUNDS; round++) {
    let before = await measure(browser, '', false)
    baselineRuns.push(before)
    for (const v of variants) {
      const m = await measure(browser, v.hide, false)
      const after = await measure(browser, '', false)
      baselineRuns.push(after)
      v.runs.push(m)
      const baseMs = (ms(before.fps) + ms(after.fps)) / 2
      v.costs.push(+(baseMs - ms(m.fps)).toFixed(4))
      console.log(`round ${round + 1} ${v.label.padEnd(58)} ${String(m.fps).padStart(8)} fps vs baseline ${before.fps}/${after.fps}  part cost ${v.costs.at(-1)} ms`)
      before = after
    }
  }
  const again = baselineRuns.at(-1)
  await browser.close()
  browser = await launch([]) // default flags (vsync and frame-rate limit ON): what a visitor's browser normally does
  const capped = await measure(browser, '', true)
  const baseFps = baselineRuns.map((x) => x.fps)
  const baseMeanMs = baseFps.reduce((a, f) => a + ms(f), 0) / baseFps.length
  const rows = [
    {
      label: 'baseline (all parts)', hide: null, fps_runs: baseFps, fps_median: +median(baseFps).toFixed(2), frame_ms_median: +ms(median(baseFps)).toFixed(3),
      part_cost_ms_median: 0, share_of_frame_pct: 100, drawCalls: baselineRuns[0].drawCalls, triangles: baselineRuns[0].triangles,
    },
    ...variants.map((v) => ({
      label: v.label, hide: v.hide, fps_runs: v.runs.map((x) => x.fps), fps_median: +median(v.runs.map((x) => x.fps)).toFixed(2),
      frame_ms_median: +ms(median(v.runs.map((x) => x.fps))).toFixed(3), part_cost_ms_runs: v.costs, part_cost_ms_median: +median(v.costs).toFixed(3),
      share_of_frame_pct: +((median(v.costs) / baseMeanMs) * 100).toFixed(1), drawCalls: v.runs[0].drawCalls, triangles: v.runs[0].triangles,
    })),
  ]
  const out = {
    gl: GL,
    renderer: baselineRuns[0].renderer,
    viewport: { width: W, height: H },
    dayIndex: DAY_INDEX,
    secondsPerRun: SECONDS,
    rounds: ROUNDS,
    uncappedFrameRate: true,
    baseline_spread_fps: { min: Math.min(...baseFps), max: Math.max(...baseFps) },
    baselineRepeatAtEnd_fps: again.fps,
    baselineWithDefaultVsync_fps: capped.fps,
    measuredAtUtc: new Date().toISOString(),
    note: 'Paired design: each variant is compared with the mean of the baseline runs immediately before and after it; "part cost" = baseline frame time minus frame time without the part (median over rounds). A cost smaller than the baseline spread is noise. One machine, one resolution, headless.',
    conditions: rows,
  }
  mkdirSync(OUT, { recursive: true })
  writeFileSync(resolve(OUT, `profile_${GL}.json`), JSON.stringify(out, null, 2) + '\n')
  console.log(`baseline median ${rows[0].fps_median} fps (range ${out.baseline_spread_fps.min}-${out.baseline_spread_fps.max}); default flags (vsync) ${capped.fps}`)
} finally {
  await browser?.close()
  await server?.close()
  api.kill()
}
