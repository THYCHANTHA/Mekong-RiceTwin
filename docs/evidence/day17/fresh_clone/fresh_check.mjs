// Day 17 fresh-clone check: one engine-backed simulation through the fresh clone's API (compared with the committed recorded result), then the four
// product pages and the tour in a real browser. Usage: node fresh_check.mjs <webBase> <recordedEnvelope.json> <recordedManifest.json> <outDir>
import { createRequire } from 'node:module'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'

const [, , base, recordedPath, manifestPath, outDir] = process.argv
const require = createRequire('D:/Mekong-RiceTwin/frontend/package.json')
const { chromium } = require('@playwright/test')
mkdirSync(outDir, { recursive: true })
const out = { base, checks: [] }
const check = (name, ok, detail) => { out.checks.push({ name, ok, detail }); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}  ${detail ?? ''}`) }

// 1. one complete engine-backed simulation, through the web app's /api proxy
const recorded = JSON.parse(readFileSync(recordedPath, 'utf8'))
const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
const t0 = Date.now()
const r = await fetch(`${base}api/simulations`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(manifest.request) })
const env = await r.json()
const secs = ((Date.now() - t0) / 1000).toFixed(1)
check('POST /api/simulations local_scientific normal: HTTP 200', r.status === 200, `HTTP ${r.status} in ${secs} s`)
check('engine is AquaCrop-OSPy 3.1.0, provisional, not synthetic', env.provenance?.engine_name === 'AquaCrop-OSPy' && env.provenance?.engine_version === '3.1.0' && env.provenance?.is_synthetic === false,
  `${env.provenance?.engine_name} ${env.provenance?.engine_version}; model_status=${env.provenance?.model_status}; calibration=${env.provenance?.calibration_status}`)
check('simulation_id equals the committed recorded result', env.simulation_id === manifest.simulation_id, `${env.simulation_id} vs ${manifest.simulation_id}`)
check('result_sha256 equals the committed recorded result', env.result?.result_sha256 === manifest.result_sha256, `${env.result?.result_sha256}`)
check('season summary equals the recorded one', JSON.stringify(env.result?.summary) === JSON.stringify(recorded.result.summary),
  `yield ${env.result?.summary?.dry_yield_t_ha?.toFixed(3)} t/ha, ${env.result?.summary?.season_length_days} days, rain ${env.result?.summary?.rain_mm} mm`)
out.simulation = { simulation_id: env.simulation_id, result_sha256: env.result?.result_sha256, cached: env.cached, summary: env.result?.summary, seconds: Number(secs) }

// 2. the product pages in a real browser (hardware GPU Chromium, as the chromium-gpu test project)
const browser = await chromium.launch({ channel: 'chromium' })
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } })
const errors = []
page.on('pageerror', (e) => errors.push(String(e)))
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
const tid = (id) => page.locator(`[data-testid="${id}"]`).first()
const attr = (id, a) => tid(id).getAttribute(a)
const waitAttr = async (id, a, v, ms) => { const end = Date.now() + ms; while (Date.now() < end) { if ((await attr(id, a).catch(() => null)) === v) return true; await page.waitForTimeout(250) } return false }
const shot = (n) => page.screenshot({ path: resolve(outDir, `${n}.png`) })

await page.goto(`${base}?view=overview`)
check('Overview: default season simulated', await waitAttr('ov-status', 'data-phase', 'ready', 90_000), (await tid('ov-status').textContent())?.trim())
await shot('fresh_01_overview')

await page.goto(base)
const synth = await waitAttr('sim-status', 'data-phase', 'ready', 60_000)
check('3D farm: synthetic demonstration loads first', synth && /SYNTHETIC/.test(await tid('sim-status').textContent()), (await tid('sim-status').textContent())?.trim())
await tid('source-select').selectOption('local_scientific')
await tid('btn-run').click()
await page.waitForFunction(() => /LOCAL SCIENTIFIC/.test(document.querySelector('[data-testid="sim-status"]')?.textContent ?? ''), null, { timeout: 60_000 }).catch(() => {})
const mounted = await page.waitForFunction(() => window.__RICETWIN_FARM__?.canvasMounted === true, null, { timeout: 60_000 }).then(() => true, () => false)
check('3D farm: engine run shown and WebGL scene mounted', /LOCAL SCIENTIFIC/.test(await tid('sim-status').textContent()) && mounted, (await tid('sim-status').textContent())?.trim())
await page.waitForTimeout(1500)
await shot('fresh_02_farm')

await page.goto(`${base}?view=lab`)
await tid('lab-run').click()
check('Scenario Lab: three scenarios compared', await waitAttr('lab-status', 'data-phase', 'ready', 120_000), (await tid('lab-status').textContent())?.trim())
await shot('fresh_03_lab')

await page.goto(`${base}?view=decision`)
await tid('decision-run').click()
check('Decision Lab: evaluation finished', await waitAttr('decision-status', 'data-phase', 'ready', 180_000), (await tid('decision-status').textContent())?.trim())
await shot('fresh_04_decision')

await page.goto(`${base}?view=overview&tour=0`)
const tourShown = await tid('tour').waitFor({ timeout: 30_000 }).then(() => true, () => false)
check('Guided tour opens on step 1', tourShown && (await attr('tour', 'data-step')) === 'welcome', await tid('tour-title').textContent().catch(() => 'missing'))
check('no page errors or console errors', errors.length === 0, errors.slice(0, 5).join(' | '))
await browser.close()

out.passed = out.checks.every((c) => c.ok)
writeFileSync(resolve(outDir, 'fresh_clone_checks.json'), JSON.stringify(out, null, 2) + '\n')
console.log(out.passed ? 'ALL CHECKS PASSED' : 'SOME CHECKS FAILED')
process.exit(out.passed ? 0 : 1)
