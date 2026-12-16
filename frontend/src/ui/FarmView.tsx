import { useState } from 'react'
import { SimulationProvider, useSimulation } from '../sim/SimulationContext'
import type { SimulationEnvelope } from '../contracts/simulationApi'
import { isSyntheticResult } from '../provenance/notice'
import { FarmScene } from '../scene/farm/FarmScene'
import type { CameraPreset, CameraRequest } from '../scene/farm/FarmCamera'
import { VISUAL } from '../viz/units'
import { fmtMm } from '../viz/format'
import { PlotInspector } from './PlotInspector'
import { SelectedDaySummary } from './SelectedDaySummary'
import { SimulationControls } from './SimulationControls'
import { SimulationDateDisplay } from './SimulationDateDisplay'
import { SimulationTimeline } from './SimulationTimeline'
import { ProvenanceBadge, ProvenancePanel } from './ProvenancePanel'
import { ScientificNotice, SyntheticNotice } from './SyntheticNotice'
import { CropDevelopmentPanel } from '../twin/CropDevelopmentPanel'
import { PaddyWaterPanel } from '../twin/PaddyWaterPanel'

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
      <section className="hud hud-top-left" data-testid="water-hud" aria-label="Selected-day water status">
        <div className="hud-heading">
          <span className="hud-title">Ponded water</span>
          <span className={`scene-status${scene.scientific.pondedWaterMm > 0 ? ' scene-status-water' : ''}`}>
            {scene.scientific.pondedWaterMm > 0 ? 'Flooded' : 'Dry'}
          </span>
        </div>
        <div className="hud-value-row">
          <span className="hud-value" data-testid="water-depth-readout" data-mm={scene.scientific.pondedWaterMm}>
            {scene.scientific.pondedWaterMm > 0 ? fmtMm(scene.scientific.pondedWaterMm) : '0.0 mm'}
          </span>
          {scene.visual.irrigationActive && <span className="hud-pulse" aria-hidden="true" />}
        </div>
        <span className="hud-irrigation" data-testid="irrigation-hud" data-mm={scene.scientific.irrigationGrossMm} hidden={!scene.visual.irrigationActive}>
          Irrigation today (engine, field average): {fmtMm(scene.scientific.irrigationGrossMm)} gross
        </span>
        <span className="hud-note">Water & bunds are {VISUAL.WATER_VERTICAL_EXAGGERATION}&times; visual scale</span>
        <span className="hud-note" data-testid="scenery-note">Cambodia-inspired, not georeferenced · animated workers and machinery are decorative, not measured</span>
        <a className="hud-note photo-credit" data-testid="photo-credit" href="https://commons.wikimedia.org/wiki/File:Cambodia%27s_rice_fields.jpg" target="_blank" rel="noreferrer">Background photo: D. A. Mottl · CC BY-SA 4.0</a>
      </section>
      <section className="hud hud-top-right" role="group" aria-label="Camera" data-testid="camera-controls">
        <span className="hud-title">View</span>
        <div className="camera-presets">
          <button type="button" data-testid="cam-overview" onClick={() => onPreset('overview')}>Overview</button>
          <button type="button" data-testid="cam-top" onClick={() => onPreset('top')}>Top</button>
          <button type="button" data-testid="cam-plot" disabled={!selectedPlot} onClick={() => onPreset('plot')}>Plot</button>
        </div>
        <span className="hud-note">Drag to orbit · Scroll to zoom</span>
      </section>
    </>
  )
}

/** `dailyTwin` (Day 12) adds the crop-development and paddy-water panels under the farm; the Scenario and Decision Labs keep their own layouts. */
export function FarmPanel({ envelope, dailyTwin = false }: { envelope: SimulationEnvelope; dailyTwin?: boolean }) {
  const { result, scene, selectedPlot, selectPlot } = useSimulation()
  const [camera, setCamera] = useState<CameraRequest>({ preset: 'overview', nonce: 0, plotId: null })
  // The banner follows what the RESULT says about itself (and the provenance check has already confirmed it agrees with the request).
  const synthetic = isSyntheticResult(result)
  return (
    <div className={`farm-layout${dailyTwin ? " with-twin" : ""}`}>
      {synthetic ? (
        <SyntheticNotice detail={`Scenario "${result.label}". Not engine output; not calibrated for Cambodia.`} badge={<ProvenanceBadge envelope={envelope} />} />
      ) : (
        <ScientificNotice detail={`${result.label}. Scenario: ${result.scenario_id}.`} badge={<ProvenanceBadge envelope={envelope} />} />
      )}
      <div className="farm-main">
        <div className="scene-wrap">
          <FarmScene state={scene} selectedPlot={selectedPlot} onSelectPlot={selectPlot} cameraRequest={camera} />
          <SceneOverlay onPreset={(preset) => setCamera((c) => ({ preset, nonce: c.nonce + 1, plotId: selectedPlot }))} />
        </div>
        <aside className="side">
          <SimulationDateDisplay />
          <SelectedDaySummary />
          <PlotInspector />
          <ProvenancePanel envelope={envelope} />
        </aside>
      </div>
      <footer className="bottom">
        <SimulationControls />
        <SimulationTimeline />
      </footer>
      {dailyTwin && (
        <div className="daily-twin" data-testid="daily-twin">
          <CropDevelopmentPanel />
          <PaddyWaterPanel />
        </div>
      )}
    </div>
  )
}

/**
 * The farm for ONE simulation envelope returned by the API. `runKey` changes on every new run, which remounts the provider so the timeline starts at day 1
 * (a re-run is a fresh start, even when the deterministic result is identical).
 */
export function FarmView({ envelope, runKey }: { envelope: SimulationEnvelope; runKey?: number | string }) {
  return (
    <SimulationProvider key={runKey ?? envelope.simulation_id} result={envelope.result}>
      <FarmPanel envelope={envelope} dailyTwin />
    </SimulationProvider>
  )
}
