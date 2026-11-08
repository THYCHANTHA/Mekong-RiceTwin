/**
 * Test hook: the browser-side values Playwright reads. Day 2 uses it only to prove that the
 * WebGL pipeline renders. It carries NO agricultural data.
 */
export const TOOLCHAIN_MARKER = 'ricetwin-g1-toolchain-v1'
export const TEST_CUBE_COLOR = '#ff7f00' // expected centre pixel ~ rgb(255,127,0)

export interface RicetwinTestState {
  marker: string
  canvasMounted: boolean
  webgl2: boolean | null
  rendererString: string | null
  vendorString: string | null
  frames: number
  cubeColor: string
}

declare global {
  interface Window {
    __RICETWIN_TEST__?: RicetwinTestState
  }
}

export function testState(): RicetwinTestState {
  if (!window.__RICETWIN_TEST__) {
    window.__RICETWIN_TEST__ = {
      marker: TOOLCHAIN_MARKER,
      canvasMounted: false,
      webgl2: null,
      rendererString: null,
      vendorString: null,
      frames: 0,
      cubeColor: TEST_CUBE_COLOR,
    }
  }
  return window.__RICETWIN_TEST__
}
