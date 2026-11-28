import { randomBytes } from 'node:crypto'
import { defineConfig } from '@playwright/test'

// Day 18: a fresh random access token per test run, inherited by both web servers below (the API requires it for engine runs, the Vite preview
// proxy adds it to /api requests). Tests that call the API go through the proxy, as the browser does.
process.env.RICETWIN_ACCESS_TOKEN ??= randomBytes(24).toString('hex')

const FRONTEND_PORT = 4173
// The API port is configurable so the test run can use a port of its own and never collide with a developer's running dev server
// (scripts/test-all.ps1 sets RICETWIN_API_PORT). The default for everyday use stays 8000.
const BACKEND_PORT = Number(process.env.RICETWIN_API_PORT ?? 8000)

// Two WebGL configurations are ALWAYS run (nothing is silently skipped):
//  - swiftshader: headless shell forced onto SwiftShader (software). Deterministic; works with no GPU.
//  - gpu: full Chromium (new headless), hardware ANGLE/D3D11. Verified on this machine in docs/evidence/day02/webgl_probe.json.
const SOFTWARE_GL_ARGS = ['--use-angle=swiftshader', '--use-gl=angle', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']

export default defineConfig<object, { isolateBrowserPerTest: boolean }>({
  testDir: './e2e',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 60_000,
  expect: { timeout: 15_000 },
  reporter: [['list'], ['html', { open: 'never' }], ['json', { outputFile: 'test-results/e2e-results.json' }]],
  use: {
    baseURL: `http://127.0.0.1:${FRONTEND_PORT}`,
    // Traces are kept for failed tests, but WITHOUT DOM snapshots. Day 11 diagnosis (docs/evidence/day10/swiftshader_stall_diagnosis.md): on the software
    // renderer (SwiftShader) the trace snapshotter reads the WebGL canvas back ("GPU stall due to ReadPixels"); these readbacks stalled Chromium's GPU
    // process for 31-36 s (Chrome trace: BeginAccessImages inside FinishPaintRenderPass) and froze the page past the tests' 15 s polls. Controlled runs of
    // the affected decision test (3 each): default trace 2 failed; screencast off but snapshots on 3 failed; snapshots off 3 passed; tracing off 3 passed.
    // Actions, network, console and the screencast are still recorded, and a screenshot is still taken on failure.
    // No assertion, timeout, retry count or browser version was changed.
    trace: { mode: 'retain-on-failure', snapshots: false },
    screenshot: 'only-on-failure',
  },
  projects: [
    // Day 20, G9 remedy (owner decision): every software-renderer test gets its own browser (e2e/fixtures.ts), so a GPU-process stall left by one test
    // (docs/evidence/day10/swiftshader_stall_diagnosis.md section 5) cannot reach the next. Tests, timeouts and retries are unchanged.
    { name: 'chromium-swiftshader', use: { launchOptions: { args: SOFTWARE_GL_ARGS }, isolateBrowserPerTest: process.env.RICETWIN_SHARED_SWIFTSHADER_BROWSER !== '1' } }, // the variable restores the old shared browser, for diagnosis only
    { name: 'chromium-gpu', use: { channel: 'chromium' } },
  ],
  // Servers are started by Playwright (never reused) so a stale process cannot fake a pass.
  // Requires `npm run build` first (scripts/test-all.ps1 does this).
  webServer: [
    {
      command: `..\\backend\\.venv\\Scripts\\python.exe -m uvicorn ricetwin.api.app:app --app-dir ../backend/src --host 127.0.0.1 --port ${BACKEND_PORT}`,
      url: `http://127.0.0.1:${BACKEND_PORT}/api/health`,
      reuseExistingServer: false,
      timeout: 60_000,
    },
    {
      command: `npx vite preview --host 127.0.0.1 --port ${FRONTEND_PORT} --strictPort`,
      url: `http://127.0.0.1:${FRONTEND_PORT}/`,
      reuseExistingServer: false,
      timeout: 60_000,
    },
  ],
})
