import { useSimulation } from '../sim/SimulationContext'
import { fmtFractionPct, fmtGm2, fmtMm } from '../viz/format'

interface RowProps {
  label: string
  value: string
  field: string
  testId: string
}

function Row({ label, value, field, testId }: RowProps) {
  return (
    <tr title={`contract field: ${field}`}>
      <th scope="row">{label}</th>
      <td data-testid={testId}>{value}</td>
    </tr>
  )
}

/** Plain readout of the selected day's contract values (same units as the contract; formatting only). */
export function SelectedDaySummary() {
  const { scene } = useSimulation()
  const s = scene.scientific
  return (
    <section className="summary panel-card" aria-label="Selected day values" data-testid="day-summary">
      <div className="panel-heading">
        <h3>Field conditions</h3>
        <span className="panel-source">Live result</span>
      </div>
      <table>
        <tbody>
          <Row label="Ponded water" value={fmtMm(s.pondedWaterMm)} field="daily.water.ponded_water_mm" testId="val-ponded" />
          <Row label="Canopy cover" value={fmtFractionPct(s.canopyCoverFraction)} field="daily.crop.canopy_cover_fraction" testId="val-canopy" />
          <Row label="Biomass" value={fmtGm2(s.biomassGm2)} field="daily.crop.biomass_g_m2" testId="val-biomass" />
          <Row label="Rainfall" value={fmtMm(s.rainMm)} field="daily.weather.rain_mm" testId="val-rain" />
          <Row label="Reference ET" value={fmtMm(s.etoMm)} field="daily.weather.eto_mm" testId="val-eto" />
          <Row label="Transpiration (Tr)" value={fmtMm(s.transpirationMm)} field="daily.water.transpiration_mm" testId="val-tr" />
          <Row label="Soil evaporation (Es)" value={fmtMm(s.soilEvaporationMm)} field="daily.water.soil_evaporation_mm" testId="val-es" />
          <Row label="Runoff" value={fmtMm(s.runoffMm)} field="daily.water.runoff_mm" testId="val-runoff" />
          <Row label="Deep percolation" value={fmtMm(s.deepPercolationMm)} field="daily.water.deep_percolation_mm" testId="val-dp" />
        </tbody>
      </table>
    </section>
  )
}
