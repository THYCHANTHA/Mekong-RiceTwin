import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { expect, test, type Page } from './fixtures'

/** The committed synthetic season, read from disk: the expectations below come from the DATA, not from the app under test. */
const season = JSON.parse(readFileSync(resolve(process.cwd(), 'src/fixtures/synthetic_demo_season_v1.json'), 'utf8')) as {
  daily: {
    dates: string[]
    crop: { days_after_planting: number[]; canopy_cover_fraction: number[] }
    water: { ponded_water_mm: number[] }
  }
  summary: { phenology: { harvest_index_build_start_dap: number; senescence_start_dap: number } }
}
const N = season.daily.dates.length
const NOTICE = 'SYNTHETIC DEMONSTRATION DATA — NOT MEASURED FARM OBSERVATIONS.'
const EXAG = 3 // documented vertical exaggeration (viz/units.ts); asserted against the real water mesh below

interface PlotProbe {
  waterVisible: boolean
  waterY: number
  screen: { x: number; y: number } | null
}
interface FarmHook {
  marker: string
  canvasMounted: boolean
  webgl2: boolean | null
  rendererString: string | null
  vendorString: string | null
  frames: number
  drawCalls: number
  triangles: number
  geometries: number
  textures: number
  dayIndex: number
  date: string
  plantStage: string | null
  plantInstances: number
  plantScaleY: number
  cameraPosition: [number, number, number]
  controlsPresent: boolean
  controlsEnabled: boolean
  selectedPlot: string | null
  plots: Record<string, PlotProbe>
  scenery: {
    palms: number
    trees: number
    huts: number
    farmers: number
    photographicWorkers: number
    farmerPose: string | null
    bundlesVisible: boolean
    mistLayers: number
    farmerActivity: string | null
    sheavesVisible: boolean
    carriersVisible: number
    tractorVisible: boolean
    buffaloVisible: boolean
    tractorOperatorVisible: boolean
    buffaloOperatorVisible: boolean
    harvesterVisible: boolean
    peopleModel: string | null
  }
  assets: Record<string, string>
  canopyFill: { opacity: number; y: number }
}
const hook = (page: Page) => page.evaluate(() => (window as unknown as { __RICETWIN_FARM__?: FarmHook }).__RICETWIN_FARM__ ?? null)

function trackBrowserErrors(page: Page) {
  const errors: string[] = []
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(`console.error: ${m.text()}`)
  })
  page.on('pageerror', (e) => errors.push(`pageerror: ${String(e)}`))
  return errors
}

async function openFarm(page: Page) {
  await page.goto('/')
  await expect(page.getByTestId('farm-scene-host').locator('canvas')).toBeVisible()
  await expect.poll(async () => (await hook(page))?.canvasMounted).toBe(true)
  await expect(page.getByTestId('scene-loading')).toHaveCount(0)
}

/** Moves the timeline to a day and waits until the real scene objects have caught up with it. */
async function goToDay(page: Page, index: number) {
  const slider = page.getByTestId('timeline-slider')
  await slider.evaluate((el: HTMLInputElement, v: number) => {
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
    setter.call(el, String(v))
    el.dispatchEvent(new Event('input', { bubbles: true }))
    el.dispatchEvent(new Event('change', { bubbles: true }))
  }, index)
  await expect(page.getByTestId('selected-date')).toHaveAttribute('data-iso', season.daily.dates[index])
  await expect.poll(async () => (await hook(page))?.dayIndex).toBe(index)
}

const firstDayWhere = (pred: (i: number) => boolean) => {
  for (let i = 0; i < N; i++) if (pred(i)) return i
  throw new Error('fixture does not contain the required day')
}

test.describe('G5: interactive 3D farm driven by the selected simulation day', () => {
  test('mounts, renders WebGL2 frames of the farm, shows camera controls and the synthetic notice, without browser errors', async ({ page }, testInfo) => {
    const errors = trackBrowserErrors(page)
    await openFarm(page)

    // Synthetic provenance notice: visible, exact wording.
    await expect(page.getByTestId('synthetic-notice')).toBeVisible()
    await expect(page.getByTestId('synthetic-notice')).toContainText(NOTICE)

    const h = (await hook(page))!
    expect(h.marker).toBe('ricetwin-g5-farm-v1')
    expect(h.webgl2, 'three.js reports WebGL2').toBe(true)
    const canvas = page.getByTestId('farm-scene-host').locator('canvas')
    const version = await canvas.evaluate((c: HTMLCanvasElement) => {
      const gl = c.getContext('webgl2')
      return gl ? gl.getParameter(gl.VERSION) : null
    })
    expect(version).toContain('WebGL 2.0')
    testInfo.annotations.push({ type: 'renderer', description: `${h.rendererString} | ${h.vendorString}` })

    // Frames keep coming.
    await expect.poll(async () => (await hook(page))?.frames ?? 0).toBeGreaterThanOrEqual(5)
    const f1 = (await hook(page))!.frames
    await expect.poll(async () => (await hook(page))?.frames ?? 0).toBeGreaterThan(f1)

    // Pixels really are a farm, not a blank clear colour: several distinct colours across a grid of samples, and sky colour in the top rows.
    const px = await canvas.evaluate((c: HTMLCanvasElement) => {
      const gl = c.getContext('webgl2')!
      const w = gl.drawingBufferWidth
      const hh = gl.drawingBufferHeight
      const seen = new Set<string>()
      const b = new Uint8Array(4)
      for (let i = 1; i < 12; i++)
        for (let j = 1; j < 12; j++) {
          gl.readPixels(Math.floor((w * i) / 12), Math.floor((hh * j) / 12), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, b)
          seen.add(`${b[0] >> 4},${b[1] >> 4},${b[2] >> 4}`)
        }
      return { distinct: seen.size, w, hh }
    })
    expect(px.w).toBeGreaterThan(200)
    expect(px.distinct, 'rendered pixels should contain many different colours (terrain, plants, water, sky)').toBeGreaterThanOrEqual(6)

    // Camera controls exist and work: orbit controls are mounted; the preset buttons are visible.
    expect(h.controlsPresent).toBe(true)
    expect(h.controlsEnabled).toBe(true)
    for (const id of ['cam-overview', 'cam-top', 'cam-plot']) await expect(page.getByTestId(id)).toBeVisible()

    // Instancing: many plants, very few draw calls.
    expect(h.plantInstances).toBeGreaterThan(200)
    expect(h.drawCalls).toBeLessThan(120)

    // Health indicator is still connected to the real API.
    await expect(page.getByTestId('health-indicator')).toHaveAttribute('data-state', 'ok')
    expect(errors, `browser errors: ${errors.join(' || ')}`).toEqual([])
  })

  test('selected date updates with the slider, the date picker and next/prev', async ({ page }) => {
    const errors = trackBrowserErrors(page)
    await openFarm(page)
    await expect(page.getByTestId('selected-date')).toHaveAttribute('data-iso', season.daily.dates[0])
    await expect(page.getByTestId('crop-age')).toContainText('1 days after planting')
    await goToDay(page, 60)
    await expect(page.getByTestId('crop-age')).toContainText(`${season.daily.crop.days_after_planting[60]} days after planting`)
    await page.getByTestId('btn-next').click()
    await expect(page.getByTestId('selected-date')).toHaveAttribute('data-iso', season.daily.dates[61])
    await page.getByTestId('btn-prev').click()
    await page.getByTestId('btn-prev').click()
    await expect(page.getByTestId('selected-date')).toHaveAttribute('data-iso', season.daily.dates[59])
    await page.getByTestId('date-input').fill(season.daily.dates[10])
    await expect(page.getByTestId('selected-date')).toHaveAttribute('data-iso', season.daily.dates[10])
    await page.getByTestId('btn-reset').click()
    await expect(page.getByTestId('selected-date')).toHaveAttribute('data-iso', season.daily.dates[0])
    expect(errors).toEqual([])
  })

  test('water surface in the scene follows ponded_water_mm of the selected day (including zero ponding)', async ({ page }) => {
    const errors = trackBrowserErrors(page)
    await openFarm(page)
    const pond = season.daily.water.ponded_water_mm
    const dryDay = firstDayWhere((i) => pond[i] === 0)
    const midDay = firstDayWhere((i) => pond[i] > 30 && pond[i] < 70)
    const fullDay = firstDayWhere((i) => pond[i] >= 149)
    expect(new Set([pond[midDay], pond[fullDay]]).size).toBe(2)

    await goToDay(page, dryDay)
    await expect.poll(async () => (await hook(page))!.plots.P1?.waterVisible).toBe(false)
    await expect(page.getByTestId('water-depth-readout')).toContainText('no standing water')

    await goToDay(page, midDay)
    await expect.poll(async () => (await hook(page))!.plots.P1?.waterVisible).toBe(true)
    let h = (await hook(page))!
    // The mesh height IS the simulated depth in mm times the documented exaggeration (mm -> m -> x4).
    expect(h.plots.P1.waterY).toBeCloseTo((pond[midDay] / 1000) * EXAG, 5)
    await expect(page.getByTestId('water-depth-readout')).toHaveAttribute('data-mm', String(pond[midDay]))
    await expect(page.getByTestId('water-depth-readout')).toContainText(`${pond[midDay].toFixed(1)} mm`)

    await goToDay(page, fullDay)
    await expect.poll(async () => (await hook(page))!.plots.P1.waterY).toBeCloseTo((pond[fullDay] / 1000) * EXAG, 5)
    h = (await hook(page))!
    for (const id of ['P1', 'P2', 'P3', 'P4', 'P5', 'P6']) expect(h.plots[id].waterY, `${id} uses the same field-average depth`).toBeCloseTo(h.plots.P1.waterY, 9)
    expect(errors).toEqual([])
  })

  test('rice stage and plant size change across the timeline', async ({ page }) => {
    const errors = trackBrowserErrors(page)
    await openFarm(page)
    const ph = season.summary.phenology
    const dapIndex = (dap: number) => season.daily.crop.days_after_planting.indexOf(dap)
    const cases: Array<[number, string]> = [
      [0, 'seedling'],
      [dapIndex(40), 'tillering'],
      [dapIndex(ph.harvest_index_build_start_dap + 2), 'reproductive'],
      [dapIndex(ph.senescence_start_dap + 10), 'ripening'],
    ]
    const heights: number[] = []
    for (const [index, stage] of cases) {
      await goToDay(page, index)
      await expect.poll(async () => (await hook(page))!.plantStage, { message: `stage on day index ${index}` }).toBe(stage)
      await expect(page.getByTestId('visual-stage')).toContainText(stage === 'reproductive' ? 'Reproductive' : stage[0].toUpperCase() + stage.slice(1))
      heights.push((await hook(page))!.plantScaleY)
    }
    expect(heights[1], 'plants are larger at tillering than at the seedling stage').toBeGreaterThan(heights[0])
    expect(heights[2]).toBeGreaterThan(heights[0])
    expect(errors).toEqual([])
  })

  test('animated workers and equipment operators are present and labelled as decorative', async ({ page }) => {
    const errors = trackBrowserErrors(page)
    await openFarm(page)
    await expect(page.getByTestId('scenery-note')).toContainText('animated workers and machinery are decorative, not measured')
    await expect(page.getByTestId('photo-credit')).toHaveAttribute('href', 'https://commons.wikimedia.org/wiki/File:Cambodia%27s_rice_fields.jpg')
    await expect.poll(async () => (await hook(page))!.assets.landscape).toBe('photographic')
    await expect.poll(async () => (await hook(page))!.scenery.farmers).toBe(4)
    let sc = (await hook(page))!.scenery
    expect(sc.palms).toBe(0)
    expect(sc.trees).toBe(0)
    expect(sc.huts).toBe(0)
    expect(sc.mistLayers).toBe(2)
    expect(sc.photographicWorkers).toBe(0)
    // The decorative foreground fringe is the same crop at the same water depth as the simulated plots (not a different value).
    await goToDay(page, 60)
    await expect.poll(async () => (await hook(page))!.plots.F1?.waterVisible).toBe(true)
    const hh = (await hook(page))!
    expect(hh.plots.F1.waterY).toBeCloseTo(hh.plots.P1.waterY, 9)
    // CC0 animated workers and operators, sky, ground and soil textures plus the licensed landscape photo are on screen.
    await expect.poll(async () => (await hook(page))!.scenery.peopleModel).toBe('cc0')
    await expect.poll(async () => (await hook(page))!.assets).toEqual({ sky: 'cc0', landscape: 'photographic', ground: 'cc0', soil: 'cc0', people: 'cc0' })
    // Young crop: farmers bend to transplant and operators accompany the hand tractor and buffalo plough.
    await goToDay(page, 3)
    sc = (await hook(page))!.scenery
    expect(sc.farmerActivity).toBe('transplanting')
    expect(sc.farmerPose).toBe('bending')
    expect(sc.bundlesVisible).toBe(true)
    expect(sc.tractorVisible).toBe(true)
    expect(sc.buffaloVisible).toBe(true)
    expect(sc.tractorOperatorVisible).toBe(true)
    expect(sc.buffaloOperatorVisible).toBe(true)
    expect(sc.sheavesVisible).toBe(false)
    // In the harvest window, the field workers harvest, a carrier transports sheaves, and the tractor operators are gone.
    await goToDay(page, N - 5)
    sc = (await hook(page))!.scenery
    expect(sc.farmerActivity).toBe('harvesting')
    expect(sc.farmerPose).toBe('bending')
    expect(sc.bundlesVisible).toBe(false)
    expect(sc.sheavesVisible).toBe(true)
    expect(sc.carriersVisible).toBe(1)
    expect(sc.tractorVisible).toBe(false)
    expect(sc.tractorOperatorVisible).toBe(false)
    expect(sc.buffaloOperatorVisible).toBe(false)
    expect(sc.harvesterVisible).toBe(true)
    // The local interactive scene stays within its draw-call budget.
    expect((await hook(page))!.drawCalls).toBeLessThan(120)
    expect(errors).toEqual([])
  })

  test('Day 20: the canopy layer follows the simulated canopy cover of the selected day (almost none when young, closed when ripe)', async ({ page }) => {
    const errors = trackBrowserErrors(page)
    await openFarm(page)
    const expected = (cc: number) => Math.min(0.92, Math.max(0, 1.1 * cc)) // display mapping, docs/visualization/visualization_mapping.md
    for (const day of [3, Math.round(N / 2), N - 5]) {
      await goToDay(page, day)
      const cc = season.daily.crop.canopy_cover_fraction[day]
      await expect.poll(async () => Math.abs((await hook(page))!.canopyFill.opacity - expected(cc)), { message: `day ${day} canopy ${cc}` }).toBeLessThan(1e-9)
    }
    const young = expected(season.daily.crop.canopy_cover_fraction[3])
    const ripe = expected(season.daily.crop.canopy_cover_fraction[N - 5])
    expect(ripe, 'the ripe crop closes the canopy more than the young crop').toBeGreaterThan(young)
    expect(errors).toEqual([])
  })

  test('playback advances the date and pause stops it', async ({ page }) => {
    await openFarm(page)
    await page.getByTestId('speed-select').selectOption('10')
    await page.getByTestId('btn-play').click()
    await expect.poll(async () => (await hook(page))!.dayIndex, { timeout: 20_000 }).toBeGreaterThanOrEqual(3)
    await page.getByTestId('btn-play').click()
    const stopped = (await hook(page))!.dayIndex
    await page.waitForTimeout(600)
    expect((await hook(page))!.dayIndex).toBe(stopped)
  })

  test('a real click on a plot in the 3D view selects it and the inspector shows it', async ({ page }) => {
    const errors = trackBrowserErrors(page)
    await openFarm(page)
    await goToDay(page, 60)
    await expect.poll(async () => (await hook(page))!.plots.P5?.screen).not.toBeNull()
    const box = (await page.getByTestId('farm-scene-host').locator('canvas').boundingBox())!
    const s = (await hook(page))!.plots.P5.screen!
    await page.mouse.click(box.x + s.x, box.y + s.y)
    await expect.poll(async () => (await hook(page))!.selectedPlot).toBe('P5')
    await expect(page.getByTestId('plot-id')).toHaveText('P5')
    await expect(page.getByTestId('plot-note')).toContainText('ONE simulated field')
    await expect(page.getByTestId('plot-ponded')).toHaveText(await page.getByTestId('val-ponded').innerText())
    // Selecting through the list works too, and the camera can focus it.
    await page.getByTestId('plot-button-P2').click()
    await expect(page.getByTestId('plot-id')).toHaveText('P2')
    expect(errors).toEqual([])
  })

  test('camera: dragging orbits the view and the top-view preset moves the camera overhead', async ({ page }) => {
    await openFarm(page)
    const before = (await hook(page))!.cameraPosition
    const box = (await page.getByTestId('farm-scene-host').locator('canvas').boundingBox())!
    await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.8)
    await page.mouse.down()
    await page.mouse.move(box.x + box.width * 0.7, box.y + box.height * 0.8, { steps: 8 })
    await page.mouse.up()
    await expect.poll(async () => {
      const p = (await hook(page))!.cameraPosition
      return Math.hypot(p[0] - before[0], p[2] - before[2])
    }).toBeGreaterThan(1)
    await page.getByTestId('cam-top').click()
    await expect.poll(async () => (await hook(page))!.cameraPosition[1], { timeout: 20_000 }).toBeGreaterThan(40)
  })

  test('without WebGL2 the page says so and the timeline still works', async ({ page }) => {
    await page.addInitScript(() => {
      const orig = HTMLCanvasElement.prototype.getContext
      HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, kind: string, ...rest: unknown[]) {
        if (kind === 'webgl2' || kind === 'webgl' || kind === 'experimental-webgl') return null
        return (orig as (...a: unknown[]) => unknown).call(this, kind, ...rest)
      } as typeof orig
    })
    await page.goto('/')
    await expect(page.getByTestId('webgl-unavailable')).toBeVisible()
    await expect(page.getByTestId('synthetic-notice')).toContainText(NOTICE)
    await page.getByTestId('btn-next').click()
    await expect(page.getByTestId('selected-date')).toHaveAttribute('data-iso', season.daily.dates[1])
  })

  test('PERFORMANCE record: measured frame rate and scene complexity on this machine (evidence, not a promise)', async ({ page }, testInfo) => {
    const errors = trackBrowserErrors(page)
    await openFarm(page)
    await goToDay(page, 60)
    await expect.poll(async () => (await hook(page))!.frames).toBeGreaterThan(10)
    const measure = async (label: string) => {
      const a = (await hook(page))!
      const t0 = Date.now()
      await page.waitForTimeout(4000)
      const b = (await hook(page))!
      const secs = (Date.now() - t0) / 1000
      return { label, fps: +((b.frames - a.frames) / secs).toFixed(2), seconds: +secs.toFixed(2), frames: b.frames - a.frames }
    }
    const overview = await measure('overview, day index 60')
    await page.getByTestId('cam-top').click()
    await page.waitForTimeout(1500)
    const top = await measure('top view, day index 60')
    const h = (await hook(page))!
    const viewport = page.viewportSize()
    const record = {
      project: testInfo.project.name,
      renderer: h.rendererString,
      vendor: h.vendorString,
      webgl2: h.webgl2,
      viewport,
      canvasCssPx: { width: await page.getByTestId('farm-scene-host').evaluate((e) => e.clientWidth), height: await page.getByTestId('farm-scene-host').evaluate((e) => e.clientHeight) },
      measurements: [overview, top],
      scene: { drawCalls: h.drawCalls, triangles: h.triangles, geometries: h.geometries, textures: h.textures, plantInstances: h.plantInstances, plants: h.plantInstances * 6 },
      measuredAtUtc: new Date().toISOString(),
      note: 'Frames counted by the R3F render loop over a wall-clock interval, with Playwright driving the page. Not a benchmark.',
    }
    // Committed evidence is written ONLY when the gate names its folder (RICETWIN_PERF_EVIDENCE_DIR); otherwise into the git-ignored test-results, so no run can overwrite earlier days' evidence.
    const dir = process.env.RICETWIN_PERF_EVIDENCE_DIR ? resolve(process.env.RICETWIN_PERF_EVIDENCE_DIR) : resolve(process.cwd(), 'test-results', 'perf')
    mkdirSync(dir, { recursive: true })
    writeFileSync(resolve(dir, `perf_farm_${testInfo.project.name}.json`), JSON.stringify(record, null, 2) + '\n')
    await testInfo.attach('performance', { body: JSON.stringify(record, null, 2), contentType: 'application/json' })
    // Smoke floor only: the scene must be drawing something. This is not a performance claim.
    expect(overview.fps).toBeGreaterThan(0.5)
    expect(errors).toEqual([])
  })
})

