/**
 * Browser-side values the Playwright farm tests read. The values are written FROM THE REAL THREE.js OBJECTS (water mesh position / visibility,
 * instanced-plant matrices, renderer info) each frame, not from React props, so a test that reads them proves what the scene actually holds.
 * Carries no agricultural computation.
 */
export const FARM_MARKER = 'ricetwin-g5-farm-v1'

export interface FarmPlotProbe {
  waterVisible: boolean
  /** Real y position of the water mesh in scene metres. */
  waterY: number
  screen: { x: number; y: number } | null
}

export interface FarmTestState {
  marker: string
  canvasMounted: boolean
  webgl2: boolean | null
  rendererString: string | null
  vendorString: string | null
  frames: number
  drawCalls: number
  triangles: number
  geometries: number
  textures: number
  canvasCssWidth: number
  canvasCssHeight: number
  dayIndex: number
  date: string
  /** Stage of the geometry actually bound to the instanced plant mesh of plot P1. */
  plantStage: string | null
  plantInstances: number
  /** Real y-scale of the first plant instance matrix. */
  plantScaleY: number
  cameraPosition: [number, number, number]
  controlsPresent: boolean
  controlsEnabled: boolean
  selectedPlot: string | null
  plots: Record<string, FarmPlotProbe>
  /** Day 9: the irrigation inflow marker as the REAL mesh holds it (visible on days the engine irrigated) and the depth it was given. */
  irrigationInflowVisible: boolean
  irrigationMm: number
  /** Day 14: the soil as the REAL material holds it (colour follows soilWetness; crack overlay opacity follows soilCracks). */
  soil: { wetness: number; cracksOpacity: number; cracksVisible: boolean; color: string }
  /** Day 14: water-stress leaf tint the plant material was given (0 = none). */
  plantStressTint: number
  /** Day 14: shadow maps on (hardware renderers) or off (software renderer). */
  shadows: boolean
  /** Decorative scenery actually built in the scene (not data). */
  scenery: {
    palms: number
    trees: number
    huts: number
    farmers: number
    /** Number of people shown as static photo sprites, not simulated workers. */
    photographicWorkers: number
    farmerPose: string | null
    bundlesVisible: boolean
    mistLayers: number
    /** Day 20: what the workers do (viz/scenery.ts activityFor), whether sheaves / the sheaf carrier / the tractor are shown, and which people model is drawn. */
    farmerActivity: string | null
    sheavesVisible: boolean
    carriersVisible: number
    tractorVisible: boolean
    buffaloVisible: boolean
    tractorOperatorVisible: boolean
    buffaloOperatorVisible: boolean
    harvesterVisible: boolean
    peopleModel: 'cc0' | 'procedural' | 'photographic' | null
  }
  /** Day 20: the canopy layer as the REAL material holds it (opacity follows the simulated canopy cover) and its height. */
  canopyFill: { opacity: number; y: number }
  /** Day 20: which asset-backed parts show their CC0 version ('cc0') or the code-drawn fallback ('fallback'). */
  assets: Record<string, 'cc0' | 'fallback' | 'photographic'>
}

declare global {
  interface Window {
    __RICETWIN_FARM__?: FarmTestState
  }
}

export function farmState(): FarmTestState {
  if (!window.__RICETWIN_FARM__) {
    window.__RICETWIN_FARM__ = {
      marker: FARM_MARKER,
      canvasMounted: false,
      webgl2: null,
      rendererString: null,
      vendorString: null,
      frames: 0,
      drawCalls: 0,
      triangles: 0,
      geometries: 0,
      textures: 0,
      canvasCssWidth: 0,
      canvasCssHeight: 0,
      dayIndex: -1,
      date: '',
      plantStage: null,
      plantInstances: 0,
      plantScaleY: 0,
      cameraPosition: [0, 0, 0],
      controlsPresent: false,
      controlsEnabled: false,
      selectedPlot: null,
      plots: {},
      irrigationInflowVisible: false,
      irrigationMm: 0,
      soil: { wetness: 1, cracksOpacity: 0, cracksVisible: false, color: '' },
      plantStressTint: 0,
      shadows: false,
      scenery: { palms: 0, trees: 0, huts: 0, farmers: 0, photographicWorkers: 0, farmerPose: null, bundlesVisible: false, mistLayers: 0, farmerActivity: null, sheavesVisible: false, carriersVisible: 0, tractorVisible: false, buffaloVisible: false, tractorOperatorVisible: false, buffaloOperatorVisible: false, harvesterVisible: false, peopleModel: null },
      assets: {},
      canopyFill: { opacity: 0, y: 0 },
    }
  }
  return window.__RICETWIN_FARM__
}

export function plotProbe(id: string): FarmPlotProbe {
  const s = farmState()
  return (s.plots[id] ??= { waterVisible: false, waterY: 0, screen: null })
}
