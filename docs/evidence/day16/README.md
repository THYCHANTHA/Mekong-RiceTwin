# Day 16 evidence - accessibility and code-splitting

Commit `6d16e00` (frontend only; no new dependency, no build-configuration change).

## Code-splitting: JavaScript downloaded per view (`bundle_per_view_chromium-gpu.json`)
Measured by `e2e/bundle.spec.ts` in Chromium on a fresh context (empty cache), production build via `vite preview`, uncompressed bytes.

| View | Before (one chunk) | After | Notes |
|---|---|---|---|
| Overview | 1,556 kB | **365 kB** | no three.js (largest file 226 kB, the shared entry) |
| Scenario Lab, before a run | 1,556 kB | 415 kB | three.js loads when the 3D farm appears after a run |
| Decision Lab, before a run | 1,556 kB | 525 kB | as above |
| 3D farm | 1,556 kB | 1,309 kB | three.js chunk 934 kB |

Tried and reverted: naming a `three-vendor` chunk with `advancedChunks` moved React into it (entry 6 kB, vendor 1,161 kB), so every page would have
downloaded three.js.

## Accessibility (WCAG 2.2; existing toolchain)
| Area | Change | Check |
|---|---|---|
| Contrast | audit over `styles.css` for both themes; fixed EXCESS WATER line (2.8 -> 3.75:1), ripening line (1.9 -> 4.6:1, new `--ripening-line`), dark error text (2.7 -> 6.9:1), dark pressed-button text (2.2 -> 8.1:1) | `src/a11y/contrast.test.ts` (38 assertions) |
| Structure | skip link to `<main id="main-content">`, one `<h1>` | `a11y.test.tsx`, `e2e/a11y.spec.ts` |
| Keyboard | focus outlines; charts that select a day are Tab stops (arrows, Page Up/Down, Home/End) | `a11y.test.tsx`, `e2e/a11y.spec.ts` (the 3D farm follows) |
| Screen readers | slider `aria-valuetext` (date, crop age, stage); text description of the 3D view from the day state; chart key hint via `aria-describedby` | same |
| Motion | `prefers-reduced-motion`: wind sway, ripple drift, mist drift, idle figures held still | code review (not automated) |

Not done: an automated axe audit (needs the new dependency `@axe-core/playwright`, awaiting the owner's approval); a session with a real screen reader.

## Tests run
| Command | Result |
|---|---|
| `npm test -- src/a11y` | 44 passed |
| `npm test` (full) | 36 files, **440 passed** |
| `npm run typecheck`, `npm run build` | pass |
| `npx playwright test --project=chromium-gpu` (all specs, incl. a11y, bundle, tablet) | **40 passed** |
| `npx playwright test e2e/farm.spec.ts e2e/webgl.spec.ts e2e/realism.spec.ts e2e/a11y.spec.ts --project=chromium-swiftshader` | **14 passed** |
Not run: the full gate `scripts/test-all.ps1`; backend tests (no backend change).
