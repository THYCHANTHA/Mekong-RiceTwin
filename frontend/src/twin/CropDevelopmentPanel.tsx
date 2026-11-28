import { useMemo } from 'react'
import { useSimulation } from '../sim/SimulationContext'
import { STAGE_LABEL } from '../viz/stage'
import { DailyChart } from './DailyChart'
import { ratioToNoStress, stageBands, stageProgress } from './dailyTwin'

const pct = (v: number | null) => (v === null ? 'not available' : `${(v * 100).toFixed(0)} %`)

function Stat({ label, value, sub, field, testId }: { label: string; value: string; sub?: string; field: string; testId: string }) {
  return (
    <div className="twin-stat" title={`Source: ${field}`}>
      <span className="twin-stat-label">{label}</span>
      <span className="twin-stat-value" data-testid={testId}>
        {value}
      </span>
      {sub && <span className="twin-stat-sub">{sub}</span>}
    </div>
  )
}

/** Day 12: how the simulated crop develops through the season, for the selected day and over time. All values are engine outputs of the active result. */
export function CropDevelopmentPanel() {
  const { result, scene, timeline, dispatch } = useSimulation()
  const c = result.daily.crop
  const i = scene.scientific.dayIndex
  const bands = useMemo(() => stageBands(result), [result])
  const progress = stageProgress(result, i)
  const select = (k: number) => dispatch({ type: 'select', index: k })
  const ccRatio = ratioToNoStress(c.canopy_cover_fraction, c.canopy_cover_no_stress_fraction, i)
  const bRatio = ratioToNoStress(c.biomass_g_m2, c.biomass_no_stress_g_m2, i)
  const seasonDays = result.summary.season_length_days

  return (
    <section className="panel twin-panel" aria-label="Crop development" data-testid="crop-panel">
      <h3>
        Crop development <span className="twin-tag">model output</span>
      </h3>
      <div className="twin-stats">
        <Stat label="Days after planting" value={`${c.days_after_planting[i]} of ${seasonDays}`} field="daily.crop.days_after_planting; summary.season_length_days" testId="crop-dap" />
        <Stat label="Growth stage (derived)" value={STAGE_LABEL[scene.visual.stage]} sub="from the engine's phenology milestones; a display convention" field="viz/stage.ts from summary.phenology and canopy cover" testId="crop-stage" />
        <Stat label="Canopy cover" value={pct(c.canopy_cover_fraction[i])} sub={ccRatio === null ? 'no canopy yet' : `${pct(ccRatio)} of the no-stress canopy`} field="daily.crop.canopy_cover_fraction / canopy_cover_no_stress_fraction" testId="crop-canopy" />
        <Stat label="Above-ground biomass" value={`${c.biomass_g_m2[i].toFixed(0)} g/m²`} sub={`${(c.biomass_g_m2[i] / 100).toFixed(2)} t/ha dry matter${bRatio === null ? '' : ` · ${pct(bRatio)} of no-stress`}`} field="daily.crop.biomass_g_m2 / biomass_no_stress_g_m2" testId="crop-biomass" />
        <Stat label="Harvest index" value={c.harvest_index_adjusted[i].toFixed(2)} sub="grain share of biomass so far" field="daily.crop.harvest_index_adjusted" testId="crop-hi" />
        <Stat label="Dry grain so far" value={`${c.dry_yield_t_ha[i].toFixed(2)} t/ha`} sub={`season result ${result.summary.dry_yield_t_ha.toFixed(2)} t/ha (uncalibrated)`} field="daily.crop.dry_yield_t_ha; summary.dry_yield_t_ha" testId="crop-yield" />
        <Stat label="Root depth" value={`${c.root_depth_m[i].toFixed(2)} m`} field="daily.crop.root_depth_m" testId="crop-root" />
        <Stat label="Thermal time" value={`${c.gdd_cumulative_c_day[i].toFixed(0)} °C·day`} sub="growing degree days since planting" field="daily.crop.gdd_cumulative_c_day" testId="crop-gdd" />
      </div>

      <ol className="stage-strip" aria-label="Growth stages" data-testid="stage-strip">
        {progress.map((p) => (
          <li key={p.stage} className={`stage-step stage-${p.state}`} data-stage={p.stage} data-state={p.state} aria-current={p.state === 'current' ? 'step' : undefined}>
            <span className={`stage-dot swatch-${p.stage}`} aria-hidden="true" />
            {STAGE_LABEL[p.stage]}
            {p.state === 'not_reached' && <span className="twin-stat-sub"> (not reached)</span>}
          </li>
        ))}
      </ol>

      <div className="twin-charts">
        <DailyChart
          testId="twin-chart-canopy"
          title="Canopy cover"
          unit="%"
          description="simulated canopy cover and the canopy the crop would have without water stress, by day"
          dates={result.daily.dates}
          series={[
            { id: 'cc', label: 'Simulated', values: c.canopy_cover_fraction.map((v) => v * 100), color: 'var(--accent)' },
            { id: 'ccns', label: 'Without water stress', values: c.canopy_cover_no_stress_fraction.map((v) => v * 100), color: 'var(--muted)', dash: '6 4' },
          ]}
          selectedIndex={i}
          onSelectIndex={select}
          stageBands={bands}
          digits={0}
        />
        <DailyChart
          testId="twin-chart-biomass"
          title="Above-ground biomass"
          unit="g/m²"
          description="simulated dry biomass and the no-stress biomass, by day"
          dates={result.daily.dates}
          series={[
            { id: 'b', label: 'Simulated', values: c.biomass_g_m2, color: 'var(--accent)' },
            { id: 'bns', label: 'Without water stress', values: c.biomass_no_stress_g_m2, color: 'var(--muted)', dash: '6 4' },
          ]}
          selectedIndex={i}
          onSelectIndex={select}
          stageBands={bands}
          digits={0}
        />
        <DailyChart
          testId="twin-chart-yield"
          title="Grain formation"
          unit="t/ha"
          description="dry grain accumulated by the engine from the start of yield formation, by day"
          dates={result.daily.dates}
          series={[{ id: 'y', label: 'Dry grain (engine)', values: c.dry_yield_t_ha, color: 'var(--ripening-line)' }]}
          selectedIndex={i}
          onSelectIndex={select}
          stageBands={bands}
          digits={1}
        />
      </div>

      <details className="twin-help">
        <summary>What do these indicators mean?</summary>
        <ul>
          <li><strong>Days after planting</strong>: the crop's age on the selected day; day {timeline.index + 1} of the {timeline.dayCount} simulated days.</li>
          <li><strong>Growth stage</strong>: seedling, tillering, reproductive development and ripening are derived from the engine's canopy and phenology milestones (see SCIENTIFIC_METHOD). The engine has no stage variable of its own; the boundaries are a display convention.</li>
          <li><strong>Canopy cover</strong>: the share of the ground covered by green leaves. The dashed line is the canopy the model would grow with no water stress, so a gap between the lines means water stress.</li>
          <li><strong>Biomass</strong>: above-ground dry matter (100 g/m² = 1 t/ha). In this model it grows with transpiration (normalised water productivity).</li>
          <li><strong>Harvest index and dry grain</strong>: the share of biomass that is grain, building up from flowering; dry grain is biomass × harvest index. It is a potential-level, uncalibrated model value, not a Cambodian yield forecast.</li>
          <li><strong>Not represented</strong>: fertilizer (nutrient) effects, pests, diseases, weeds, lodging and waterlogging.</li>
        </ul>
      </details>
    </section>
  )
}
