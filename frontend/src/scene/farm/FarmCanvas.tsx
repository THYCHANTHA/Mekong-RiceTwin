import { Suspense, useEffect } from 'react'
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
import { HORIZON_HAZE, SkyBackdrop } from './SkyBackdrop'
import { SceneLighting } from './SceneLighting'
import { farmState, plotProbe } from './farmTestHook'
import { PLOT_LAYOUTS } from '../../viz/plots'
import { hiddenParts } from '../../viz/profileFlags'
import type { SceneState } from '../../viz/sceneState'

/*
 * Day 16: the three.js part of the farm, loaded on demand (React.lazy in FarmScene.tsx), so pages without a 3D scene (the overview) never download three.js
 * and the farm page's panels appear while the 3D engine is still loading.
 */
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

interface CanvasProps {
  state: SceneState
  selectedPlot: string | null
  onSelectPlot: (id: string | null) => void
  cameraRequest: CameraRequest
  shadows: boolean
  onReady: () => void
}

export default function FarmCanvas({ state, selectedPlot, onSelectPlot, cameraRequest, shadows, onReady }: CanvasProps) {
  return (
    <Canvas
      camera={{ position: OVERVIEW_POSITION, fov: 45, near: 0.1, far: 1000 }}
      dpr={[1, 1.5]}
      shadows={shadows}
      gl={{ antialias: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' }}
      onCreated={onReady}
    >
      <color attach="background" args={['#b9c7da']} />
      <fog attach="fog" args={[HORIZON_HAZE, 140, 760]} />
      <Suspense fallback={null}>
        {!hiddenParts().has('sky') && <SkyBackdrop />}
        <SceneLighting shadows={shadows} />
        <FarmTerrain stage={state.visual.stage} flooded={state.visual.waterVisible} />
        <Scenery stage={state.visual.stage} daysToSeasonEnd={state.visual.daysToSeasonEnd} bundHeight={state.visual.bundHeight} />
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
  )
}
