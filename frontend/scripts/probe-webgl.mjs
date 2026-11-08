// Diagnostic: which Chromium configurations can create a WebGL2 context on this machine?
// Usage: node scripts/probe-webgl.mjs   (prints JSON; does not skip or hide failures)
import { chromium } from '@playwright/test'

const CONFIGS = [
  { name: 'A headless-shell default', launch: { headless: true } },
  { name: 'B full chromium, new headless (channel=chromium)', launch: { headless: true, channel: 'chromium' } },
  {
    name: 'C headless-shell + SwiftShader (software)',
    launch: { headless: true, args: ['--use-angle=swiftshader', '--use-gl=angle', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] },
  },
  {
    name: 'D full chromium + SwiftShader (software)',
    launch: { headless: true, channel: 'chromium', args: ['--use-angle=swiftshader', '--use-gl=angle', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] },
  },
]

const results = []
for (const cfg of CONFIGS) {
  const r = { name: cfg.name, launched: false, errors: [], console: [] }
  let browser
  try {
    browser = await chromium.launch(cfg.launch)
    r.launched = true
    r.browserVersion = browser.version()
    const page = await browser.newPage()
    page.on('console', (m) => r.console.push(`${m.type()}: ${m.text()}`.slice(0, 300)))
    page.on('pageerror', (e) => r.errors.push(String(e).slice(0, 300)))
    await page.setContent('<canvas id="c" width="64" height="64"></canvas>')
    r.webgl = await page.evaluate(() => {
      const c = document.getElementById('c')
      const out = {}
      for (const kind of ['webgl2', 'webgl']) {
        const gl = c.getContext(kind)
        out[kind] = !!gl
        if (gl && kind === 'webgl2') {
          const d = gl.getExtension('WEBGL_debug_renderer_info')
          out.renderer = d ? gl.getParameter(d.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)
          out.vendor = d ? gl.getParameter(d.UNMASKED_VENDOR_WEBGL) : gl.getParameter(gl.VENDOR)
          out.version = gl.getParameter(gl.VERSION)
          out.maxTexture = gl.getParameter(gl.MAX_TEXTURE_SIZE)
          break
        }
      }
      return out
    })
  } catch (e) {
    r.errors.push(String(e).split('\n').slice(0, 4).join(' | '))
  } finally {
    if (browser) await browser.close().catch(() => {})
  }
  results.push(r)
}
console.log(JSON.stringify(results, null, 2))
