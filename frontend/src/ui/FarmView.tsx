import { useMemo, useState } from 'react'
import { SimulationProvider, useSimulation } from '../sim/SimulationContext'
import { isSyntheticResult, loadDemoSeason } from '../fixtures/loadDemoSeason'
import { FarmScene } from '../scene/farm/FarmScene'
import type { CameraPreset, CameraRequest } from '../scene/farm/FarmCamera'
import { VISUAL } from '../viz/units'
import { fmtMm } from '../viz/format'
import { PlotInspector } from './PlotInspector'
import { SelectedDaySummary } from './SelectedDaySummary'
import { SimulationControls } from './SimulationControls'
import { SimulationDateDisplay } from './SimulationDateDisplay'
import { SimulationTimeline } from './SimulationTimeline'
import { SyntheticNotice } from './SyntheticNotice'

/** Shown instead of the farm when the result is missing or invalid. Nothing is repaired or invented. */
export function DataError({ errors }: { errors: string[] }) {
  return (
    <div role="alert" className="data-error" data-testid="data-error">
      <strong>No valid simulation result to display.</strong>
      <ul>
        {errors.map((e, i) => (
          <li key={i}>{e}</li>
        ))}
      </ul>
    </div>
  )
}

function SceneOverlay({ onPreset }: { onPreset: (p: CameraPreset) => void }) {
  const { scene, selectedPlot } = useSimulation()
  return (
    <>
      <div className="hud hud-top-left" data-testid="water-hud">
        <span className="hud-title">Ponded water (simulated)</span>
        <span className="hud-value" data-testid="water-depth-readout" data-mm={scene.scientific.pondedWaterMm}>
          {scene.scientific.pondedWaterMm > 0 ? fmtMm(scene.scientific.pondedWaterMm) : '0.0 mm - no standing water'}
        </span>
        <span className="hud-note">Water and bunds are drawn {VISUAL.WATER_VERTICAL_EXAGGERATION}&times; taller than real scale (display only).</span>
        <span className="hud-note" data-testid="scenery-note">Sky, people, palms and houses are decorative scenery, not simulated.</span>
      </div>
      <div className="hud hud-top-right" role="group" aria-label="Camera" data-testid="camera-controls">
        <span className="hud-title">Camera</span>
        <button type="button" data-testid="cam-overview" onClick={() => onPreset('overview')}>
          Overview
        </button>
        <button type="button" data-testid="cam-top" onClick={() => onPreset('top')}>
          Top view
        </button>
        <button type="button" data-testid="cam-plot" disabled={!selectedPlot} onClick={() => onPreset('plot')}>
          Focus plot
        </button>
        <span className="hud-note">Drag: orbit &middot; Right-drag: pan &middot; Wheel: zoom</span>
      </div>
    </>
  )
}

function FarmLayout() {
  const { result, scene, selectedPlot, selectPlot } = useSimulation()
  const [camera, setCamera] = useState<CameraRequest>({ preset: 'overview', nonce: 0, plotId: null })
  const synthetic = isSyntheticResult(result)
  return (
    <div className="farm-layout">
      {synthetic && <SyntheticNotice detail={`Scenario "${result.label}". Not engine output; not calibrated for Cambodia.`} />}
      <div className="farm-main">
        <div className="scene-wrap">
          <FarmScene state={scene} selectedPlot={selectedPlot} onSelectPlot={selectPlot} cameraRequest={camera} />
          <SceneOverlay onPreset={(preset) => setCamera((c) => ({ preset, nonce: c.nonce + 1, plotId: selectedPlot }))} />
        </div>
        <aside className="side">
          <SimulationDateDisplay />
          <SelectedDaySummary />
          <PlotInspector />
        </aside>
      </div>
      <footer className="bottom">
        <SimulationControls />
        <SimulationTimeline />
      </footer>
    </div>
  )
}

export function FarmView() {
  const { report } = useMemo(loadDemoSeason, [])
  if (!report.ok || !report.result) return <DataError errors={report.errors} />
  return (
    <SimulationProvider result={report.result}>
      <FarmLayout />
    </SimulationProvider>
  )
}
