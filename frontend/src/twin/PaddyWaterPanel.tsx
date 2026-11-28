import { useMemo } from 'react'
import { useSimulation } from '../sim/SimulationContext'
import { DailyChart } from './DailyChart'
import { cumulativeWater, stageBands, transpirationDeficit, waterDay } from './dailyTwin'

const mm = (v: number) => `${v.toFixed(1)} mm`
const RESIDUAL_SHOWN_AS_CLOSED_MM = 1e-6 // display rule only; the backend's own check uses 1e-9 mm (water_balance.py)
const METHOD_LABEL: Record<string, string> = { none: 'rainfed', schedule: 'fixed schedule', constant_depth: 'constant daily depth', soil_moisture_threshold: 'soil-moisture threshold', net: 'net irrigation' }

function FluxRow({ label, value, field, testId, sign }: { label: string; value: number; field: string; testId: string; sign: '+' | '-' }) {
  return (
    <tr title={`Source: ${field}`}>
      <th scope="row">
        <span className={`flux-sign flux-${sign === '+' ? 'in' : 'out'}`} aria-hidden="true">
          {sign}
        </span>
        {label}
      </th>
      <td data-testid={testId} data-mm={value}>
        {mm(value)}
      </td>
    </tr>
  )
}

/** Day 12: the paddy water balance of the selected day and of the season so far. Contract fields only; the accounting is the backend's equation. */
export function PaddyWaterPanel() {
  const { result, scene, dispatch } = useSimulation()
  const i = scene.scientific.dayIndex
  const d = waterDay(result, i)
  const cum = useMemo(() => cumulativeWater(result), [result])
  const bands = useMemo(() => stageBands(result), [result])
  const deficit = transpirationDeficit(result, i)
  const w = result.daily.water
  const bund = result.request.field.bunds ? result.request.field.bund_height_mm : 0
  const method = result.request.irrigation.method
  const rainfed = method === 'none'
  const select = (k: number) => dispatch({ type: 'select', index: k })
  const closes = Math.abs(d.residual) <= RESIDUAL_SHOWN_AS_CLOSED_MM
  const et = d.outputs.soilEvaporation + d.outputs.transpiration

  return (
    <section className="panel twin-panel" aria-label="Paddy water" data-testid="water-panel">
      <h3>
        Paddy water balance <span className="twin-tag">model output</span>
      </h3>

      <div className="water-status" data-testid="water-status" data-ponded={d.storage.ponded}>
        {d.storage.ponded > 0.05 ? (
          <p>
            <strong>Standing water {mm(d.storage.ponded)}</strong>
            {bund > 0 && <> behind {bund.toFixed(0)} mm bunds ({((d.storage.ponded / bund) * 100).toFixed(0)} % full)</>}. Soil water in the modelled profile:{' '}
            {mm(d.storage.soil)}.
          </p>
        ) : (
          <p>
            <strong>No standing water.</strong> Soil water in the modelled profile: {mm(d.storage.soil)}; root-zone water {mm(w.root_zone_water_mm[i])}.
          </p>
        )}
        <p data-testid="water-stress" data-deficit={deficit ?? ''}>
          <strong>Water stress:</strong>{' '}
          {deficit === null
            ? 'not applicable (no transpiring canopy on this day).'
            : deficit < 0.005
              ? `none - the crop transpired its full potential (${mm(d.outputs.transpiration)}).`
              : `the crop transpired ${((1 - deficit) * 100).toFixed(0)} % of its potential (${mm(d.outputs.transpiration)} of ${mm(w.transpiration_potential_mm[i])}).`}
        </p>
        <p className="twin-stat-sub" data-testid="irrigation-requirement">
          {rainfed
            ? 'Rainfed run: no irrigation is applied, and this engine does not compute an irrigation requirement. Test irrigation strategies in the Decision Lab.'
            : `Irrigation in this run: ${METHOD_LABEL[method] ?? method} (engine-applied, ${mm(d.irrigationGross)} gross today, ${mm(d.inputs.irrigationToField)} entering the field). The engine does not compute a separate irrigation requirement.`}
        </p>
      </div>

      <div className="water-day">
        <table className="flux-table" aria-label="Water entering and leaving the field on the selected day">
          <caption>Selected day ({d.date})</caption>
          <tbody>
            <FluxRow sign="+" label="Rainfall" value={d.inputs.rain} field="daily.weather.rain_mm" testId="w-rain" />
            <FluxRow sign="+" label="Irrigation entering the field" value={d.inputs.irrigationToField} field="daily.water.irrigation_to_field_mm" testId="w-irr" />
            {(d.inputs.capillaryRise > 0 || d.inputs.groundwaterInflow > 0) && (
              <FluxRow sign="+" label="Capillary rise + groundwater" value={d.inputs.capillaryRise + d.inputs.groundwaterInflow} field="daily.water.capillary_rise_mm + groundwater_inflow_mm" testId="w-gw" />
            )}
            <FluxRow sign="-" label="Transpiration (crop)" value={d.outputs.transpiration} field="daily.water.transpiration_mm" testId="w-tr" />
            <FluxRow sign="-" label="Evaporation (soil and water surface)" value={d.outputs.soilEvaporation} field="daily.water.soil_evaporation_mm" testId="w-es" />
            <FluxRow sign="-" label="Runoff over the bunds" value={d.outputs.runoff} field="daily.water.runoff_mm" testId="w-runoff" />
            <FluxRow sign="-" label="Deep percolation" value={d.outputs.deepPercolation + d.outputs.tileDrainage} field="daily.water.deep_percolation_mm + tile_drainage_mm" testId="w-dp" />
            <tr className="flux-total" title="Source: daily.water.storage_change_mm (soil water + ponded water)">
              <th scope="row">= Change in stored water</th>
              <td data-testid="w-change" data-mm={d.storage.change}>
                {d.storage.change >= 0 ? '+' : ''}
                {mm(d.storage.change)}
              </td>
            </tr>
          </tbody>
        </table>
        <p className="twin-stat-sub" data-testid="w-balance" data-closes={closes}>
          Balance check (engine): {closes ? 'closes' : 'DOES NOT CLOSE'}; residual {d.residual.toExponential(1)} mm. Reference demand today (ETo):{' '}
          {mm(result.daily.weather.eto_mm[i])}; actual evapotranspiration {mm(et)}.
        </p>
        <table className="flux-table" aria-label="Season to date">
          <caption>Season to date</caption>
          <tbody>
            <tr title="Source: cumulative daily.weather.rain_mm">
              <th scope="row">Rainfall</th>
              <td data-testid="cum-rain">{mm(cum.rain[i])}</td>
            </tr>
            <tr title="Source: cumulative daily.water.irrigation_to_field_mm">
              <th scope="row">Irrigation entering the field</th>
              <td data-testid="cum-irr">{mm(cum.irrigationToField[i])}</td>
            </tr>
            <tr title="Source: cumulative soil_evaporation_mm + transpiration_mm">
              <th scope="row">Evapotranspiration</th>
              <td data-testid="cum-et">{mm(cum.evapotranspiration[i])}</td>
            </tr>
            <tr title="Source: cumulative runoff_mm + deep_percolation_mm + tile_drainage_mm">
              <th scope="row">Runoff and percolation</th>
              <td data-testid="cum-loss">{mm(cum.runoffAndPercolation[i])}</td>
            </tr>
          </tbody>
        </table>
      </div>

      <div className="twin-charts">
        <DailyChart
          testId="chart-water-flux"
          title="Daily water in and out"
          unit="mm/day"
          description="daily rainfall and irrigation entering the field as bars, and evapotranspiration as a line"
          dates={result.daily.dates}
          series={[
            { id: 'rain', label: 'Rainfall', values: result.daily.weather.rain_mm, color: 'var(--sc-normal)', kind: 'bar' },
            { id: 'irr', label: 'Irrigation to field', values: w.irrigation_to_field_mm, color: 'var(--sc-excess)', kind: 'bar' },
            { id: 'et', label: 'Evapotranspiration (Es + Tr)', values: w.soil_evaporation_mm.map((e, k) => e + w.transpiration_mm[k]), color: 'var(--sc-drought)' },
          ]}
          selectedIndex={i}
          onSelectIndex={select}
          stageBands={bands}
        />
        <DailyChart
          testId="chart-water-storage"
          title="Water stored in the field"
          unit="mm"
          description="standing (ponded) water and soil water in the modelled profile at the end of each day"
          dates={result.daily.dates}
          series={[
            { id: 'ponded', label: 'Standing water', values: w.ponded_water_mm, color: 'var(--sc-normal)' },
            { id: 'soil', label: 'Soil water (profile)', values: w.soil_water_mm, color: 'var(--ripening-line)', dash: '6 4' },
          ]}
          selectedIndex={i}
          onSelectIndex={select}
          digits={0}
        />
        <DailyChart
          testId="chart-water-cumulative"
          title="Cumulative water"
          unit="mm"
          description="season-to-date rainfall, irrigation, evapotranspiration, and runoff plus percolation"
          dates={result.daily.dates}
          series={[
            { id: 'rain', label: 'Rainfall', values: cum.rain, color: 'var(--sc-normal)' },
            { id: 'irr', label: 'Irrigation to field', values: cum.irrigationToField, color: 'var(--sc-excess)', dash: '2 3' },
            { id: 'et', label: 'Evapotranspiration', values: cum.evapotranspiration, color: 'var(--sc-drought)' },
            { id: 'loss', label: 'Runoff + percolation', values: cum.runoffAndPercolation, color: 'var(--muted)', dash: '6 4' },
          ]}
          selectedIndex={i}
          onSelectIndex={select}
          digits={0}
        />
      </div>

      <details className="twin-help">
        <summary>How is the water balance calculated?</summary>
        <ul>
          <li>Each day the model adds rainfall and irrigation, and removes crop transpiration, evaporation from the soil and water surface, runoff over the bunds and deep percolation below the root zone. What remains changes the water stored in the field: standing water plus soil water.</li>
          <li>The balance check compares the inputs, outputs and storage change reported by the engine; it closes to about 10⁻¹³ mm, so no water appears or disappears.</li>
          <li><strong>Water stress</strong> is shown as the share of potential transpiration the crop achieved (engine transpiration ÷ potential transpiration). While standing water lasts it is usually 100 %.</li>
          <li>Values are field averages for one generic paddy soil, driven by NASA POWER gridded weather (not station or farm measurements). Groundwater is not modelled.</li>
        </ul>
      </details>
    </section>
  )
}
