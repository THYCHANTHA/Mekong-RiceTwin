import { useEffect, useMemo, useState } from 'react'
import { defaultComparisonApi, type ComparisonApi } from '../api/comparisons'
import type { ComparisonReport, ScenarioOutcome } from '../contracts/comparisonApi'
import type { EngineCrop, ScenarioId } from '../contracts/simulationApi'
import { fmtNumber } from '../lab/chartMath'
import { SCENARIO_STYLE, outcomeOf } from '../lab/labData'
import { CROP_LABEL, DEFAULT_PLANTING, PLANTING_MAX, PLANTING_MIN, requestFor, settingsError } from '../lab/labSettings'
import { useComparisonRun } from '../lab/useComparisonRun'
import { SimulationProvider, useSimulation } from '../sim/SimulationContext'
import { DailyChart } from '../twin/DailyChart'
import { stageBands, stageProgress } from '../twin/dailyTwin'
import { SimulationControls } from '../ui/SimulationControls'
import { SimulationTimeline } from '../ui/SimulationTimeline'
import { STAGE_LABEL } from '../viz/stage'
import { overviewAt, type Figure } from './overviewData'

const show = (f: Figure) => (f.value === null ? 'not available' : `${fmtNumber(f.value, f.digits)} ${f.unit}`)
const usd = (v: number) => `${v < 0 ? '-' : ''}$${fmtNumber(Math.abs(v), 0)}`

function Figures({ items, testId }: { items: Figure[]; testId: string }) {
  return (
    <dl className="ov-figures" data-testid={testId}>
      {items.map((f) => (
        <div key={f.label} className="ov-figure" title={`Source: ${f.source}`}>
          <dt>{f.label}</dt>
          <dd data-value={f.value ?? ''}>
            {show(f)}
            {f.note && <span className="twin-stat-sub"> {f.note}</span>}
          </dd>
        </div>
      ))}
    </dl>
  )
}

function OverviewBody({ report, outcome }: { report: ComparisonReport; outcome: ScenarioOutcome }) {
  const { result, scene, dispatch } = useSimulation()
  const i = scene.scientific.dayIndex
  const ov = overviewAt(outcome, i)
  const bands = useMemo(() => stageBands(result), [result])
  const m = outcome.manifest
  const e = outcome.economics
  const select = (k: number) => dispatch({ type: 'select', index: k })
  return (
    <>
      <p className="ov-provenance" data-testid="ov-provenance">
        <strong>{SCENARIO_STYLE[m.scenario_id].name}</strong> · planted {m.planting_date} · {m.crop.engine_crop} · rainfed · weather: {m.weather_source} ({m.weather_dataset_id})
        {m.rainfall_transformation.kind !== 'none' && <> · <strong>synthetic rainfall change</strong></>} · {m.engine_name} {m.engine_version} · <strong>PROVISIONAL, not calibrated for Cambodia</strong>
      </p>
      <div className="ov-timeline">
        <SimulationControls />
        <SimulationTimeline />
      </div>
      <div className="ov-grid">
        <section className="panel ov-card" aria-label="Crop overview" data-testid="ov-crop">
          <h3>Crop</h3>
          <div className="ov-headline">
            <span className="ov-big" data-testid="ov-dap">
              Day {ov.crop.dap}
            </span>
            <span className="twin-stat-sub">
              after planting on {ov.crop.plantingDate}, of a {ov.crop.seasonDays}-day season
            </span>
          </div>
          <div className="ov-progress" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(ov.crop.progressPct)} aria-label="Season progress" data-testid="ov-progress">
            <span style={{ width: `${ov.crop.progressPct}%` }} />
          </div>
          <p>
            Growth stage (derived): <strong data-testid="ov-stage">{STAGE_LABEL[scene.visual.stage]}</strong>
          </p>
          <ol className="stage-strip" aria-label="Growth stages">
            {stageProgress(result, i).map((p) => (
              <li key={p.stage} className={`stage-step stage-${p.state}`} aria-current={p.state === 'current' ? 'step' : undefined}>
                <span className={`stage-dot swatch-${p.stage}`} aria-hidden="true" />
                {STAGE_LABEL[p.stage]}
              </li>
            ))}
          </ol>
        </section>

        <section className="panel ov-card" aria-label="Weather overview" data-testid="ov-weather">
          <h3>Weather</h3>
          <p className="twin-stat-sub">
            NASA POWER daily estimates for the study point (grid cell), not station or farm measurements{m.rainfall_transformation.kind !== 'none' ? '; rainfall synthetically changed in this scenario' : ''}.
          </p>
          <h4>Selected day ({result.daily.dates[i]})</h4>
          <Figures items={ov.weatherDay} testId="ov-weather-day" />
          <h4>Season</h4>
          <Figures items={ov.weatherSeason} testId="ov-weather-season" />
        </section>

        <section className="panel ov-card" aria-label="Water overview" data-testid="ov-water">
          <h3>Water</h3>
          <Figures items={ov.water} testId="ov-water-figures" />
          <p className="twin-stat-sub">Rainfed scenario: the engine applies no irrigation and computes no irrigation requirement.</p>
        </section>

        <section className="panel ov-card" aria-label="Production overview" data-testid="ov-production">
          <h3>Production</h3>
          <Figures items={ov.production} testId="ov-production-figures" />
          <p className="twin-stat-sub">Potential-level model yield, about 2x the official Cambodian averages; not a forecast.</p>
        </section>

        <section className="panel ov-card ov-econ" aria-label="Economic overview" data-testid="ov-economics">
          <h3>
            Economics <span className="experiment-label">ILLUSTRATIVE</span>
          </h3>
          <dl className="ov-figures">
            <div className="ov-figure" title="Source: server economics gross_revenue_usd = harvest (kg) x price">
              <dt>Revenue</dt>
              <dd data-testid="ov-revenue" data-value={e.gross_revenue_usd}>{usd(e.gross_revenue_usd)}</dd>
            </div>
            <div className="ov-figure" title="Source: server economics total_cost_usd = sum of cost lines">
              <dt>Production costs</dt>
              <dd data-testid="ov-cost" data-value={e.total_cost_usd}>{usd(e.total_cost_usd)}</dd>
            </div>
            <div className="ov-figure" title="Source: server economics profit_usd = revenue - costs">
              <dt>Estimated profit</dt>
              <dd data-testid="ov-profit" data-value={e.profit_usd}>{usd(e.profit_usd)}</dd>
            </div>
            <div className="ov-figure" title="Source: server economics break_even_price_per_kg_usd">
              <dt>Break-even price</dt>
              <dd>{e.break_even_price_per_kg_usd === null ? 'not defined' : `$${fmtNumber(e.break_even_price_per_kg_usd, 3)}/kg`}</dd>
            </div>
          </dl>
          <p className="twin-stat-sub" data-testid="ov-econ-assumptions">
            {e.area_ha} ha · {e.yield_basis} yield {fmtNumber(e.yield_t_ha, 2)} t/ha · price ${fmtNumber(e.price_per_kg_usd, 2)}/kg · costs per ha:{' '}
            {e.cost_lines.map((c) => `${c.item} $${fmtNumber(c.usd_per_ha, 0)}`).join(', ')}
            {report.economics_inputs_are_defaults ? ' (placeholder defaults; edit them in the Scenario Lab)' : ''}.
          </p>
          <p className="twin-stat-sub">{e.statement}</p>
        </section>
      </div>

      <div className="ov-charts">
        <DailyChart testId="ov-chart-temp" title="Temperature" unit="°C" description="daily maximum and minimum air temperature from NASA POWER" dates={result.daily.dates} series={[
          { id: 'tmax', label: 'Max', values: result.daily.weather.tmax_c, color: 'var(--sc-drought)' },
          { id: 'tmin', label: 'Min', values: result.daily.weather.tmin_c, color: 'var(--sc-normal)', dash: '6 4' },
        ]} selectedIndex={i} onSelectIndex={select} zero={false} />
        <DailyChart testId="ov-chart-rain" title="Rainfall and reference ET" unit="mm/day" description="daily rainfall as bars and FAO-56 reference evapotranspiration as a line" dates={result.daily.dates} series={[
          { id: 'rain', label: 'Rainfall', values: result.daily.weather.rain_mm, color: 'var(--sc-normal)', kind: 'bar' },
          { id: 'eto', label: 'Reference ET', values: result.daily.weather.eto_mm, color: 'var(--sc-drought)' },
        ]} selectedIndex={i} onSelectIndex={select} />
        <DailyChart testId="ov-chart-crop" title="Canopy cover" unit="%" description="simulated canopy cover by day, with the derived growth stages shaded" dates={result.daily.dates} series={[
          { id: 'cc', label: 'Canopy cover', values: result.daily.crop.canopy_cover_fraction.map((v) => v * 100), color: 'var(--accent)' },
        ]} selectedIndex={i} onSelectIndex={select} stageBands={bands} digits={0} />
      </div>
    </>
  )
}

/** Day 13: one-page agricultural overview of a simulated season (POST /api/comparisons: NORMAL plus at most one weather scenario). */
export function OverviewDashboard({ api = defaultComparisonApi }: { api?: ComparisonApi }) {
  const { state, run } = useComparisonRun(api)
  const [planting, setPlanting] = useState(DEFAULT_PLANTING)
  const [crop, setCrop] = useState<EngineCrop>('PaddyRice')
  const [scenario, setScenario] = useState<ScenarioId>('normal')
  const settings = { plantingDate: planting, engineCrop: crop, scenarios: scenario === 'normal' ? (['normal'] as ScenarioId[]) : (['normal', scenario] as ScenarioId[]) }
  const err = settingsError(settings)
  const busy = state.phase === 'loading'
  const go = () => run(requestFor(settings))
  // The overview opens on the default season (one request); every later run happens only on request.
  useEffect(() => {
    run(requestFor(settings))
    // eslint-disable-next-line react-hooks/exhaustive-deps -- first load only
  }, [])
  const outcome = state.phase === 'ready' ? outcomeOf(state.report, scenario) ?? outcomeOf(state.report, 'normal') ?? state.report.outcomes[0] : null
  return (
    <div className="overview lab" data-testid="overview">
      <section className="source-bar ov-bar" aria-label="Overview settings" data-testid="ov-bar">
        <strong>Agricultural overview</strong>
        <label className="row">
          Planting date
          <input type="date" min={PLANTING_MIN} max={PLANTING_MAX} value={planting} onChange={(e) => setPlanting(e.target.value)} disabled={busy} data-testid="ov-planting" />
        </label>
        <label className="row">
          Crop
          <select value={crop} onChange={(e) => setCrop(e.target.value as EngineCrop)} disabled={busy} data-testid="ov-crop-select">
            {(Object.keys(CROP_LABEL) as EngineCrop[]).map((c) => <option key={c} value={c}>{CROP_LABEL[c].name}</option>)}
          </select>
        </label>
        <label className="row">
          Weather
          <select value={scenario} onChange={(e) => setScenario(e.target.value as ScenarioId)} disabled={busy} data-testid="ov-scenario">
            {(['normal', 'drought', 'excess_water'] as ScenarioId[]).map((id) => <option key={id} value={id}>{SCENARIO_STYLE[id].name}</option>)}
          </select>
        </label>
        <button type="button" onClick={go} disabled={busy || err !== null} data-testid="ov-run">
          {busy ? 'Running...' : 'Show this season'}
        </button>
        <span className="sim-status" role="status" data-testid="ov-status" data-phase={state.phase}>
          {busy && <span className="spinner" aria-hidden="true" />}
          {state.phase === 'loading' ? 'Running the crop model on this computer...' : state.phase === 'ready' ? `Season loaded · ${state.report.comparison_id}` : state.phase === 'error' ? `Failed: ${state.code}` : ''}
        </span>
      </section>
      {err && <p className="form-error" role="alert" data-testid="ov-settings-error">{err}</p>}
      {state.phase === 'loading' && (
        <div className="state-card" role="status" data-testid="ov-loading">
          <span className="spinner spinner-large" aria-hidden="true" />
          <strong>Simulating the season...</strong>
          <p>The whole season is calculated before anything is shown (a few seconds).</p>
        </div>
      )}
      {state.phase === 'error' && (
        <div className="state-card state-error" role="alert" data-testid="ov-error" data-code={state.code}>
          <strong>The season could not be simulated.</strong>
          <p>{state.message}</p>
          <p>
            <strong>No data is shown.</strong> Nothing is substituted.
          </p>
          <button type="button" onClick={() => run(state.request)} data-testid="ov-retry">Try again</button>
        </div>
      )}
      {state.phase === 'ready' && outcome && (
        <SimulationProvider key={state.runId} result={outcome.result}>
          <OverviewBody report={state.report} outcome={outcome} />
        </SimulationProvider>
      )}
    </div>
  )
}
