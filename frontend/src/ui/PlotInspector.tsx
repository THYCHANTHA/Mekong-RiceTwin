import { useSimulation } from '../sim/SimulationContext'
import { PLOT_IDS } from '../viz/plots'
import { STAGE_LABEL } from '../viz/stage'
import { fmtFractionPct, fmtGm2, fmtMm } from '../viz/format'

/** Plot list + details of the selected plot. All plots show the SAME field-average values; this is stated in the panel. */
export function PlotInspector() {
  const { scene, selectedPlot, selectPlot } = useSimulation()
  const plot = scene.plots.find((p) => p.id === selectedPlot) ?? null
  return (
    <section className="inspector" aria-label="Plot inspection" data-testid="plot-inspector">
      <h3>Plots</h3>
      <div className="plot-buttons" role="group" aria-label="Choose a plot">
        {PLOT_IDS.map((id) => (
          <button key={id} type="button" data-testid={`plot-button-${id}`} aria-pressed={selectedPlot === id} onClick={() => selectPlot(selectedPlot === id ? null : id)}>
            {id}
          </button>
        ))}
      </div>
      {plot ? (
        <div data-testid="plot-details" data-plot={plot.id}>
          <h4>Plot {plot.id}</h4>
          <p className="plot-note" data-testid="plot-note">
            Visualization subdivision of ONE simulated field. The model computes a single field-average result; plot {plot.id} has no separate model output.
          </p>
          <table>
            <tbody>
              <tr>
                <th scope="row">Plot</th>
                <td data-testid="plot-id">{plot.id}</td>
              </tr>
              <tr>
                <th scope="row">Visual stage</th>
                <td data-testid="plot-stage">{STAGE_LABEL[plot.stage]}</td>
              </tr>
              <tr>
                <th scope="row">Ponded water</th>
                <td data-testid="plot-ponded">{fmtMm(plot.pondedWaterMm)}</td>
              </tr>
              <tr>
                <th scope="row">Canopy cover</th>
                <td data-testid="plot-canopy">{fmtFractionPct(plot.canopyCoverFraction)}</td>
              </tr>
              <tr>
                <th scope="row">Biomass</th>
                <td data-testid="plot-biomass">{fmtGm2(plot.biomassGm2)}</td>
              </tr>
            </tbody>
          </table>
        </div>
      ) : (
        <p data-testid="plot-none">No plot selected. Click a plot in the 3D view or choose one above.</p>
      )}
    </section>
  )
}
