import { Component, Suspense, useEffect, useState, type ErrorInfo, type ReactNode } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { Vector3 } from 'three'
import { FarmCamera, OVERVIEW_POSITION, type CameraRequest } from './FarmCamera'
import { FarmTerrain } from './FarmTerrain'
import { DrainageOutlets, VapourHaze } from './FarmIndicators'
import { IrrigationCanals } from './IrrigationCanals'
import { IrrigationInflow } from './IrrigationInflow'
import { MistLayers } from './Mist'
import { PlotSelector } from './PlotSelector'
import { RicePlots } from './RicePlots'
import { Scenery } from './Scenery'
import { SkyBackdrop } from './SkyBackdrop'
import { SceneLighting } from './SceneLighting'
import { farmState, plotProbe } from './farmTestHook'
import { PLOT_LAYOUTS } from '../../viz/plots'
import { hiddenParts } from '../../viz/profileFlags'
import type { SceneState } from '../../viz/sceneState'

export function webgl2Available(): boolean {
  try {
    const c = document.createElement('canvas')
    return !!c.getContext('webgl2')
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

/** Reads renderer facts + frame counters into the test hook, and projects plot centres to canvas pixels (for real-click tests). */
function FarmProbe({ state, selectedPlot }: { state: SceneState; selectedPlot: string | null }) {
  const { gl, camera, size } = useThree()
  useEffect(() => {
    const s = farmState()
    s.canvasMounted = true
    s.webgl2 = gl.capabilities.isWebGL2
    const ctx = gl.getContext()
    const dbg = ctx.getExtension('WEBGL_debug_renderer_info')
    s.rendererString = dbg ? String(ctx.getParameter(dbg.UNMASKED_RENDERER_WEBGL)) : String(ctx.getParameter(ctx.RENDERER))
    s.vendorString = dbg ? String(ctx.getParameter(dbg.UNMASKED_VENDOR_WEBGL)) : String(ctx.getParameter(ctx.VENDOR))
  }, [gl])
  useEffect(() => {
    const s = farmState()
    s.dayIndex = state.scientific.dayIndex
    s.date = state.scientific.date
    s.selectedPlot = selectedPlot
  }, [state, selectedPlot])
  const v = new Vector3()
  useFrame(() => {
    const s = farmState()
    s.frames += 1
    s.drawCalls = gl.info.render.calls
    s.triangles = gl.info.render.triangles
    s.geometries = gl.info.memory.geometries
    s.textures = gl.info.memory.textures
    s.canvasCssWidth = size.width
    s.canvasCssHeight = size.height
    for (const p of PLOT_LAYOUTS) {
      v.set(p.centreX, 0.2, p.centreZ).project(camera)
      const visible = v.z > -1 && v.z < 1
      plotProbe(p.id).screen = visible ? { x: ((v.x + 1) / 2) * size.width, y: ((1 - v.y) / 2) * size.height } : null
    }
  })
  return null
}

interface Props {
  state: SceneState
  selectedPlot: string | null
  onSelectPlot: (id: string | null) => void
  cameraRequest: CameraRequest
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
      <div className="scene-host" data-testid="farm-scene-host">
        <Canvas
          camera={{ position: OVERVIEW_POSITION, fov: 45, near: 0.1, far: 900 }}
          dpr={[1, 1.5]}
          shadows={shadows}
          gl={{ antialias: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' }}
          onCreated={() => setReady(true)}
        >
          <color attach="background" args={['#f3c892']} />
          <fog attach="fog" args={['#f6cf9d', 110, 560]} />
          <Suspense fallback={null}>
            {!hiddenParts().has('sky') && <SkyBackdrop />}
            <SceneLighting shadows={shadows} />
            <FarmTerrain />
            <Scenery stage={state.visual.stage} />
            {!hiddenParts().has('mist') && <MistLayers />}
            {!hiddenParts().has('canals') && <IrrigationCanals />}
            <IrrigationInflow active={state.visual.irrigationActive} mm={state.scientific.irrigationGrossMm} />
            <RicePlots state={state} />
            {!hiddenParts().has('haze') && <VapourHaze intensity={state.visual.vapourIntensity} />}
            <DrainageOutlets flow={state.visual.drainageFlow} />
            <PlotSelector selected={selectedPlot} onSelect={onSelectPlot} lift={state.visual.bundHeight} />
            <FarmCamera request={cameraRequest} />
            <FarmProbe state={state} selectedPlot={selectedPlot} />
          </Suspense>
        </Canvas>
        {!ready && (
          <div className="scene-loading" role="status" data-testid="scene-loading">
            Loading 3D farm...
          </div>
        )}
      </div>
    </SceneErrorBoundary>
  )
}
