import { test as base, type Browser, type BrowserContext, type BrowserContextOptions } from '@playwright/test'

export * from '@playwright/test'

/**
 * Day 20, G9 remedy chosen by the project owner: on the software renderer every test gets its OWN browser.
 *
 * Why (docs/evidence/day10/swiftshader_stall_diagnosis.md, section 5, "mechanism B"): after the heavy Decision Lab performance test, Chromium's GPU process
 * on SwiftShader stayed busy for about 24 s; the next test in the same browser blocked in EstablishGpuChannelSync on its first WebGL use and failed. The stall
 * lives in the browser's GPU process, so a test can only be protected from a previous test by not sharing that browser.
 *
 * How: projects that set `isolateBrowserPerTest: true` (playwright.config.ts: chromium-swiftshader) get a browser whose newContext() launches a fresh browser
 * with the project's own launch options (the worker's defaults: SwiftShader flags, headless, trace directories) and closes it when the context closes.
 * Playwright's normal context creation is otherwise unchanged: the same context options (baseURL, viewport, colour scheme, ...), tracing and screenshots.
 * Tests, assertions, timeouts and retries are unchanged. Other projects (chromium-gpu) keep one browser per worker.
 */
export const test = base.extend<object, { isolateBrowserPerTest: boolean }>({
  isolateBrowserPerTest: [false, { scope: 'worker', option: true }],
  browser: [
    async ({ browser, isolateBrowserPerTest, playwright, browserName }, use) => {
      if (!isolateBrowserPerTest) {
        await use(browser)
        return
      }
      const isolatedNewContext = async (options?: BrowserContextOptions): Promise<BrowserContext> => {
        // launch() without arguments uses the worker's default launch options, exactly as the shared browser was launched
        const own: Browser = await playwright[browserName].launch()
        const context = await own.newContext(options)
        // Closing the context (Playwright does this at the end of every test and awaits it) also closes this test's browser and WAITS until it has exited:
        // a first version only started the close, and the next test's farm page still stalled while the previous, heavy browser was shutting down.
        const closeContext = context.close.bind(context)
        context.close = async (...args: Parameters<BrowserContext['close']>) => {
          try {
            await closeContext(...args)
          } finally {
            await own.close()
          }
        }
        return context
      }
      const wrapped = new Proxy(browser, {
        get(target, prop) {
          if (prop === 'newContext') return isolatedNewContext
          const value = Reflect.get(target, prop, target)
          return typeof value === 'function' ? value.bind(target) : value
        },
      })
      await use(wrapped)
    },
    { scope: 'worker' },
  ],
})
