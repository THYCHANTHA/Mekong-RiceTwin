import { defineConfig } from '@playwright/test'

const FRONTEND_PORT = 4173
// The API port is configurable so the test run can use a port of its own and never collide with a developer's running dev server
// (scripts/test-all.ps1 sets RICETWIN_API_PORT). The default for everyday use stays 8000.
const BACKEND_PORT = Number(process.env.RICETWIN_API_PORT ?? 8000)

// Two WebGL configurations are ALWAYS run (nothing is silently skipped):
//  - swiftshader: headless shell forced onto SwiftShader (software). Deterministic; works with no GPU.
//  - gpu: full Chromium (new headless), hardware ANGLE/D3D11. Verified on this machine in docs/evidence/day02/webgl_probe.json.
const SOFTWARE_GL_ARGS = ['--use-angle=swiftshader', '--use-gl=angle', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 60_000,
  expect: { timeout: 15_000 },
  reporter: [['list'], ['html', { open: 'never' }], ['json', { outputFile: 'test-results/e2e-results.json' }]],
  use: {
    baseURL: `http://127.0.0.1:${FRONTEND_PORT}`,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    { name: 'chromium-swiftshader', use: { launchOptions: { args: SOFTWARE_GL_ARGS } } },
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
