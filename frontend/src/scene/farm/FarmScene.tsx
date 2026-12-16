import { Component, Suspense, lazy, useState, type ErrorInfo, type ReactNode } from 'react'
import type { CameraRequest } from './FarmCamera'
import type { SceneState } from '../../viz/sceneState'
import { STAGE_LABEL } from '../../viz/stage'

const FarmCanvas = lazy(() => import('./FarmCanvas'))

export function webgl2Available(): boolean {
  try {
    const c = document.createElement('canvas')
    const gl = c.getContext('webgl2')
    // Day 21: release the probe context at once (as softwareRenderer() does). It used to stay alive until garbage collection, one per mount of a 3D view,
    // so a long session (tour, view switches) piled up WebGL contexts in the browser's GPU process.
    gl?.getExtension('WEBGL_lose_context')?.loseContext()
    return !!gl
  } catch {
    return false
  }
}

/**
 * Day 14: true when the browser renders WebGL in software (SwiftShader, llvmpipe, ...). Shadow maps are then left off: the software renderer already draws
 * the farm at a few frames per second, and shadows are cosmetic. The probe context is released immediately.
 */
export function softwareRenderer(): boolean {
  try {
    const c = document.createElement('canvas')
    const gl = c.getContext('webgl2')
    if (!gl) return true
    const dbg = gl.getExtension('WEBGL_debug_renderer_info')
    const name = String(dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER))
    gl.getExtension('WEBGL_lose_context')?.loseContext()
    return /swiftshader|llvmpipe|software|basic render/i.test(name)
  } catch {
    return true
  }
}

interface BoundaryState {
  error: Error | null
}

/** Catches render/initialisation errors of the 3D scene so the rest of the page (timeline, summaries) stays usable. */
export class SceneErrorBoundary extends Component<{ children: ReactNode }, BoundaryState> {
  state: BoundaryState = { error: null }
  static getDerivedStateFromError(error: Error): BoundaryState {
    return { error }
  }
  componentDidCatch(error: Error, info: ErrorInfo) {
    console.warn('3D scene failed:', error.message, info.componentStack)
  }
  render() {
    if (this.state.error) {
      return (
        <div role="alert" data-testid="scene-error" className="scene-message">
          <strong>The 3D scene could not be displayed.</strong>
          <p>{this.state.error.message}</p>
          <p>The timeline and the daily summary below still show the simulation result.</p>
        </div>
      )
    }
    return this.props.children
  }
}

interface Props {
  state: SceneState
  selectedPlot: string | null
  onSelectPlot: (id: string | null) => void
  cameraRequest: CameraRequest
}

/** Day 16: a text equivalent of the 3D view for screen readers, from the same selected-day state the scene draws. */
export function sceneDescription(state: SceneState): string {
  const s = state.scientific
  const water = s.pondedWaterMm > 0.05 ? `${s.pondedWaterMm.toFixed(1)} mm of standing water` : state.visual.soilCracks > 0.01 ? 'no standing water, drying soil with cracks' : 'no standing water'
  return `3D view of a Cambodian rice-field landscape with real photographic landscape and field workers on ${s.date}, day ${s.daysAfterPlanting} after planting: ${STAGE_LABEL[state.visual.stage].toLowerCase()} stage, canopy cover ${(s.canopyCoverFraction * 100).toFixed(0)} %, ${water}${state.visual.irrigationActive ? `, irrigation ${s.irrigationGrossMm.toFixed(0)} mm today` : ''}. The scene is illustrative, not georeferenced; photographs and scenery are decorative. Six selectable areas are visualization subdivisions of one simulated field, not separate measured plots. People, livestock and machinery are not simulated.`
}

/** The 3D farm. Receives the selected-day SceneState as a prop and draws it; it holds no simulation data of its own. */
export function FarmScene({ state, selectedPlot, onSelectPlot, cameraRequest }: Props) {
  const [ready, setReady] = useState(false)
  const [supported] = useState(webgl2Available)
  const [shadows] = useState(() => supported && !softwareRenderer())
  if (!supported) {
    return (
      <div role="alert" data-testid="webgl-unavailable" className="scene-message">
        <strong>WebGL 2 is not available in this browser.</strong>
        <p>The 3D farm cannot be drawn. The timeline and the daily summary still work.</p>
      </div>
    )
  }
  return (
    <SceneErrorBoundary>
      <div className="scene-host" data-testid="farm-scene-host" role="img" aria-label={sceneDescription(state)}>
        <Suspense fallback={null}>
          <FarmCanvas state={state} selectedPlot={selectedPlot} onSelectPlot={onSelectPlot} cameraRequest={cameraRequest} shadows={shadows} onReady={() => setReady(true)} />
        </Suspense>
        {!ready && (
          <div className="scene-loading" role="status" data-testid="scene-loading">
            Loading 3D farm...
          </div>
        )}
      </div>
    </SceneErrorBoundary>
  )
}
