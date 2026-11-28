import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

/**
 * Day 16 accessibility audit, colour contrast (WCAG 2.2): text needs 4.5:1 (1.4.3); lines, swatches and other graphics needed to read a chart need 3:1 against
 * the panel (1.4.11). The colours are read from styles.css for the light theme and the dark theme (prefers-color-scheme: dark), so a change to the palette
 * that breaks contrast fails here.
 */
const css = readFileSync(resolve(__dirname, '../styles.css'), 'utf8')
const darkStart = css.indexOf('@media (prefers-color-scheme: dark)')
const vars = (block: string) => Object.fromEntries([...block.matchAll(/--([a-z-]+):\s*(#[0-9a-fA-F]{3,6})\b/g)].map((m) => [m[1], m[2]]))
const light = vars(css.slice(0, darkStart))
const darkBlock = css.slice(darkStart, css.indexOf('\n}\n', darkStart))
const dark = { ...light, ...vars(darkBlock) }

const rgb = (hex: string): [number, number, number] => {
  const h = hex.replace('#', '')
  const f = h.length === 3 ? h.split('').map((c) => c + c).join('') : h
  return [0, 2, 4].map((i) => parseInt(f.slice(i, i + 2), 16) / 255) as [number, number, number]
}
const lum = ([r, g, b]: [number, number, number]) => {
  const f = (v: number) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b)
}
export const contrast = (a: string, b: string) => {
  const [x, y] = [lum(rgb(a)), lum(rgb(b))].sort((p, q) => q - p)
  return (x + 0.05) / (y + 0.05)
}

const TEXT: Array<[string, string]> = [['ink', 'bg'], ['ink', 'panel'], ['muted', 'bg'], ['muted', 'panel'], ['accent', 'panel'], ['accent', 'bg'], ['warn-ink', 'warn-bg'], ['sci-ink', 'sci-bg'], ['on-accent', 'accent'], ['error', 'panel'], ['error', 'bg'], ['ripening-line', 'panel'],
  // Day 18 (axe findings): links on every background they appear on; the 'selected' tag in a selected table row
  ['link', 'panel'], ['link', 'bg'], ['link', 'warn-bg'], ['link', 'sci-bg'], ['sci-ink', 'sci-bg']]
const GRAPHICS = ['sc-normal', 'sc-drought', 'sc-excess', 'ripening-line', 'accent', 'muted']

describe.each([['light', light], ['dark', dark]] as const)('%s theme', (_name, theme) => {
  it.each(TEXT)('text %s on %s >= 4.5:1', (fg, bg) => {
    expect(theme[fg], fg).toBeTruthy()
    expect(contrast(theme[fg], theme[bg])).toBeGreaterThanOrEqual(4.5)
  })
  it.each(GRAPHICS)('chart line / swatch %s on the panel >= 3:1', (g) => {
    expect(contrast(theme[g], theme.panel)).toBeGreaterThanOrEqual(3)
  })
})

describe('the audit itself', () => {
  it('reproduces known WCAG values', () => {
    expect(contrast('#000000', '#ffffff')).toBeCloseTo(21, 6)
    expect(contrast('#777777', '#ffffff')).toBeCloseTo(4.48, 2)
  })
  it('found both themes in styles.css and no raw error colour remains in text rules', () => {
    expect(light.panel).toBe('#ffffff')
    expect(dark.panel).not.toBe(light.panel)
    expect(css).not.toMatch(/(^|[^-])color:\s*#b33/m)
  })
})
