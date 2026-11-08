import { expect, test, type Page } from '@playwright/test'

const MARKER = 'ricetwin-g1-toolchain-v1'

interface Hook {
  marker: string
  canvasMounted: boolean
  webgl2: boolean | null
  rendererString: string | null
  vendorString: string | null
  frames: number
}

const readHook = (page: Page) =>
  page.evaluate(() => (window as unknown as { __RICETWIN_TEST__?: Hook }).__RICETWIN_TEST__ ?? null)

/** Collects every console error / page error so the test fails loudly instead of ignoring them. */
function trackBrowserErrors(page: Page) {
  const errors: string[] = []
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(`console.error: ${m.text()}`)
  })
  page.on('pageerror', (e) => errors.push(`pageerror: ${String(e)}`))
  return errors
}

test.describe('G1 toolchain: React + R3F + WebGL2 + FastAPI', () => {
  test('app opens, R3F canvas mounts, WebGL2 renders real frames, test value is readable', async ({ page }, testInfo) => {
    const errors = trackBrowserErrors(page)

    // 1. The application opens.
    await page.goto('/?view=toolchain') // Day 6: the farm is now the default page; this G1 shell moved to ?view=toolchain (assertions unchanged)
    await expect(page).toHaveTitle('Mekong RiceTwin')
    await expect(page.getByText('Mekong RiceTwin', { exact: true })).toBeVisible()

    // 2. The R3F canvas mounts.
    const canvas = page.locator('[data-testid="scene-host"] canvas')
    await expect(canvas).toBeVisible()
    await expect.poll(async () => (await readHook(page))?.canvasMounted).toBe(true)

    // 3. A WebGL2 context initialised (reported by three.js AND confirmed by the browser).
    const hook = await readHook(page)
    expect(hook?.webgl2, 'three.js reports WebGL2').toBe(true)
    const ctxKind = await canvas.evaluate((c: HTMLCanvasElement) => {
      const gl = c.getContext('webgl2') // returns the existing context of this canvas
      return gl ? gl.getParameter(gl.VERSION) : null
    })
    expect(ctxKind).toContain('WebGL 2.0')
    testInfo.annotations.push({ type: 'renderer', description: `${hook?.rendererString} | ${hook?.vendorString}` })

    // 4. The renderer renders frames: counter grows between two samples.
    await expect.poll(async () => (await readHook(page))?.frames ?? 0).toBeGreaterThanOrEqual(5)
    const f1 = (await readHook(page))!.frames
    // Polled (not a fixed sleep): software rendering can stall briefly under CPU load (seen once in test-all run 1).
    await expect
      .poll(async () => (await readHook(page))?.frames ?? 0, { message: 'frame counter must keep increasing' })
      .toBeGreaterThan(f1)

    // 4b. ...and pixels were really drawn: centre pixel is the cube colour, corner pixel is the clear colour.
    const px = await canvas.evaluate((c: HTMLCanvasElement) => {
      const gl = c.getContext('webgl2')!
      const read = (x: number, y: number) => {
        const b = new Uint8Array(4)
        gl.readPixels(x, y, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, b)
        return Array.from(b)
      }
      const w = gl.drawingBufferWidth
      const h = gl.drawingBufferHeight
      return { centre: read(Math.floor(w / 2), Math.floor(h / 2)), corner: read(2, 2), w, h }
    })
    const near = (a: number[], b: number[], tol: number) => a.slice(0, 3).every((v, i) => Math.abs(v - b[i]) <= tol)
    expect(px.w).toBeGreaterThan(100)
    expect(near(px.centre, [255, 127, 0], 8), `centre pixel ${px.centre} should be cube orange`).toBe(true)
    expect(near(px.corner, [16, 24, 32], 8), `corner pixel ${px.corner} should be clear colour #101820`).toBe(true)

    // 5/6. A known test value is exposed and Playwright reads and verifies it.
    expect(hook?.marker).toBe(MARKER)

    // Backend connection through the Vite proxy: real FastAPI answers.
    const health = page.getByTestId('health-indicator')
    await expect(health).toHaveAttribute('data-state', 'ok')
    await expect(health).toContainText('mekong-rice-twin-api')

    expect(errors, `browser errors: ${errors.join(' || ')}`).toEqual([])
  })

  test('health indicator reports failure honestly when the API returns 503', async ({ page }) => {
    await page.route('**/api/health', (route) => route.fulfill({ status: 503, body: 'down' }))
    await page.goto('/?view=toolchain') // Day 6: the farm is now the default page; this G1 shell moved to ?view=toolchain (assertions unchanged)
    const health = page.getByTestId('health-indicator')
    await expect(health).toHaveAttribute('data-state', 'error')
    await expect(health).toContainText('HTTP 503')
  })
})
