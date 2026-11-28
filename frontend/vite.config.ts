/// <reference types="vitest/config" />
import { defineConfig, type ProxyOptions } from 'vite'
import react from '@vitejs/plugin-react'

const API_TARGET = `http://127.0.0.1:${process.env.RICETWIN_API_PORT ?? 8000}`

// Day 18: when the API is started with RICETWIN_ACCESS_TOKEN (scripts/start-demo.ps1 and the Playwright configuration create a fresh random token per run),
// this proxy adds it to every /api request, so engine runs work through the web app while a direct request to the API without the token is refused.
// The token stays in the Node.js process: it is never written into the bundle and the browser never sees it.
// The proxy forwards the browser's own Host header (changeOrigin: false) and adds no X-Forwarded-* headers (xfwd: false): the API's access policy
// (backend/src/ricetwin/api/access.py) treats forwarded requests as not local.
const token = process.env.RICETWIN_ACCESS_TOKEN
const apiProxy: ProxyOptions = { target: API_TARGET, changeOrigin: false, xfwd: false, ...(token ? { headers: { 'X-RiceTwin-Token': token } } : {}) }

export default defineConfig({
  plugins: [react()],
  server: { proxy: { '/api': apiProxy } },
  preview: { proxy: { '/api': apiProxy } },
  build: {
    sourcemap: false, // no source maps in the production bundle (explicit; the default)
  },
  test: {
    environment: 'jsdom',
    include: ['src/**/*.test.{ts,tsx}'],
    setupFiles: ['./src/test-setup.ts'],
    // Day 19: the timeout only guards against hangs, it asserts nothing. The slowest component test takes 1.97 s on an idle machine; under CPU load (a CI
    // replay running next to a browser test run) it took more than the 5 s default and failed. CI runners can be slower than the development machine.
    testTimeout: 15_000,
  },
})
