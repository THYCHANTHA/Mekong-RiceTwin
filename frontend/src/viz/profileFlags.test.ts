import { describe, expect, it } from 'vitest'
import { PROFILE_PARTS, parseHidden } from './profileFlags'

describe('profiling flags (default: nothing hidden)', () => {
  it('hides nothing without the parameter, so normal use is unchanged', () => {
    expect(parseHidden('').size).toBe(0)
    expect(parseHidden('?view=toolchain').size).toBe(0)
  })
  it('parses a comma list and ignores unknown names', () => {
    expect([...parseHidden('?hide=mist,canals, sway,bogus')].sort()).toEqual(['canals', 'mist', 'sway'])
  })
  it('knows every part the scene can drop', () => {
    expect(new Set(PROFILE_PARTS)).toEqual(new Set(['mist', 'haze', 'sway', 'farmers', 'fringe', 'plants', 'sky', 'canals']))
  })
})
