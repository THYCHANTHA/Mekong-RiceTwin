# Diagnosis: intermittent SwiftShader browser-test failures in the G9 gate (performed 2026-11-28)

Status: **two mechanisms found. Mechanism A (decision test) identified by controlled experiment and fixed in the test-harness configuration
(`frontend/playwright.config.ts`, `use.trace`). Mechanism B (first farm test after the decision performance test) identified by trace, NOT fixed: it still fails the
gate intermittently (final verification run, attempt 7). G9 is therefore NOT PASSED.** No assertion, timeout, retry count, browser or browser version was changed.
The application code was not changed.

## 1. Symptoms (gate logs in this folder)

| Run | Failing test (software renderer `chromium-swiftshader` only) | Symptom |
|---|---|---|
| gate 1 (2026-11-09) | `farm.spec.ts` first test | canvas not visible within 15 s |
| gate 2 (2026-11-09) | `decision.spec.ts:100` | water mesh not updated within 15 s (Day 10 attributed this to rAF throttling and added `frameNudge`; the failure recurred) |
| gate 4 (2026-11-28) | `farm.spec.ts` first test | page stuck on "Loading the synthetic demonstration..." for 15 s although the API answered in 245 ms (trace network log) |
| gate 5 (2026-11-28) | `decision.spec.ts:100` line 150 | `|waterY - refY|` = 0.22627616390835545 after 15 s |
| gate 6 (2026-11-28, after the mechanism-A change) | none | PASS, all 18 steps, 64/64 browser tests |
| gate 7 (2026-11-28, final verification) | `farm.spec.ts` first test | canvas not visible within 15 s (mechanism B, section 5) |

Gate 4 also had one `chromium-gpu` failure of a different kind: the very first launch of the freshly installed Chromium 1254 exited with 0xC0E90002
(`STATUS_SYSTEM_INTEGRITY_POLICY_VIOLATION`, Windows Application Control); the following 31 launches of the same executable in that run succeeded. Environment, not application.

## 2. Measurements (temporary diagnostic spec and configs, deleted afterwards; not committed)

1. **The value is not wrong, it is late.** 0.22627616390835545 = refY - firstY exactly (firstY = 5.508 mm x 3 / 1000, refY = 80.933 mm x 3 / 1000 on 2021-08-06). Sampling the
   farm hook every 250 ms around the switch to the NORMAL reference: in the failing cases **no sample could be taken for 33-46 s** after the click (the page did not answer
   `page.evaluate`); afterwards the mesh held exactly refY. On the hardware renderer the switch completed within one sample (< 0.7 s).
2. **Not JavaScript.** CDP CPU profiles of the switch: in 2 of 3 repetitions the page froze for about 35 s, of which 31.3-32.6 s were `(program)` (native code, no
   JavaScript frame on the stack); the third repetition did not freeze (0.9 s).
3. **Where the time goes.** Chrome performance traces (categories devtools.timeline, gpu, cc, viz; 2 of 2 repetitions froze):
   * GPU process, main thread: one task `SkiaOutputSurfaceImplOnGpu::FinishPaintRenderPass` of **36.2 s / 36.0 s**, entirely inside `BeginAccessImages`
     (waiting for access to a shared image); `GraphiteSharedContext::ForceSubmit` reports `time_since_last_submit_ms` 36,630.
   * Renderer, main thread: `CommandBufferHelper::Finish` -> `CommandBufferProxyImpl::WaitForGetOffset` for **34.8 s / 30.7 s** (a synchronous wait on the GPU process).
   * Console of a run without freeze: `GL Driver Message (OpenGL, Performance, ...): GPU stall due to ReadPixels`, 4 times after the click. The application never calls
     `readPixels` (only the G1 and farm *tests* do, and not in this test).
4. **Controlled experiment** (`decision.spec.ts:100`, `chromium-swiftshader`, `--repeat-each=3`, everything else identical):

| Trace configuration | Passed | Failed |
|---|---|---|
| project default `retain-on-failure` (DOM snapshots + screencast) | 1 | 2 |
| screencast off, **DOM snapshots on** | 0 | 3 |
| **DOM snapshots off**, screencast on | 3 | 0 |
| tracing off | 3 | 0 |

Earlier observations agree: the diagnostic probe (the same steps as the test, project trace setting on) froze in 5 of 8 runs.

## 3. Conclusion for mechanism A (decision test)

Playwright's trace recorder serialises the DOM after test actions, including the content of `<canvas>` elements. On the software renderer this reads the WebGL drawing
buffer back ("GPU stall due to ReadPixels"); occasionally these readbacks stall Chromium's GPU process for over 30 s, which blocks the page (synchronous command-buffer
wait) beyond the tests' 15 s polls. The application's state was correct each time once the stall ended. The hardware renderer is not affected.

## 4. Change (mechanism A)

`frontend/playwright.config.ts`: `trace: 'retain-on-failure'` -> `trace: { mode: 'retain-on-failure', snapshots: false }`. Failed tests still keep a trace with actions,
network, console and screencast, plus the failure screenshot. Lost: the DOM snapshots in traces (use the screencast and the failure screenshot instead).

## 5. Mechanism B: the first farm test after the decision performance test (NOT fixed)

The farm-test stalls of gates 1, 4 and 7 were first assumed to be mechanism A. **That assumption was wrong**: after the change above the full gate passed once
(attempt 6) and then failed again in this test (attempt 7, the final verification run). Measurements:

| Run (`chromium-swiftshader`) | Result |
|---|---|
| farm spec alone, `--repeat-each=3` (30 tests) | 30 passed |
| decision spec then farm spec, current config | farm test 1 failed |
| the same with `--trace=off` | farm test 1 failed (so not caused by tracing) |
| decision **performance** test (`decision.spec.ts:219`) then farm test | farm test failed |
| light decision test (`decision.spec.ts:201`) then farm test | both passed |

A temporary probe run right after the performance test, with a Chrome trace: navigation took 10.7 s; every API response had arrived by 11.7 s; then `page.evaluate`
did not answer for **23.6 s**. The renderer's main thread was blocked in `RenderThreadImpl::EstablishGpuChannelSync` (the page's first GPU use, the WebGL2
availability check), from 10.9 s until the browser reported `GpuHostImpl::OnChannelEstablished` at 34.5 s. The GPU process's main thread emitted **no event at all
until 34.5 s** (it was occupied by a task that had started before the probe began, during the preceding performance test; traced tasks are only recorded when they end);
the browser's main thread was idle. After that the page loaded normally.

Conclusion: a Chromium GPU-process stall on the software renderer left behind by the heavy decision page; it is not caused by tracing and not by application logic.
Possible remedies change what the gate tests and are left to the project owner: (1) run the software-renderer project with software compositing
(`--disable-gpu-compositing`); (2) drop `preserveDrawingBuffer: true` from the farm canvas and read pixels inside a frame callback in the farm test;
(3) give each test its own browser instance for the software project; (4) accept a longer first-load wait for the software renderer only.

## 6. Limits

Three repetitions per configuration on one machine; the mechanism inside Chromium (why a readback occasionally takes ~36 s) was not investigated further. A software-
rendered browser used by a person (not under Playwright tracing) was not tested for similar stalls; the hardware renderer showed none. The earlier `frameNudge` workaround
(Day 10) is kept unchanged.
