import { HealthIndicator } from './components/HealthIndicator'
import { ToolchainScene } from './scene/ToolchainScene'
import { ScenarioLab } from './lab/ScenarioLab'
import { DecisionLab } from './decision/DecisionLab'
import { SimulationWorkspace } from './ui/SimulationWorkspace'
import { OverviewDashboard } from './overview/OverviewDashboard'

/**
 * `/`                    -> the interactive 3D farm driven by a simulation result from the API (Day 7): synthetic demonstration or local scientific run.
 * `/?view=lab`           -> the scenario laboratory (Day 8, gate G7): three controlled scenarios compared, driving the same 3D farm.
 * `/?view=decision`      -> the Smart Farm Decision Lab (Day 9, gate G8): irrigation strategies and a bounded candidate search on the real engine.
 * `/?view=overview`      -> the agricultural overview dashboard (Day 13): crop, weather, water, production and illustrative economics of one season.
 * `/?view=toolchain`     -> the Day 2 toolchain shell (spinning test cube) that the G1 Playwright tests exercise.
 */
export default function App() {
  const view = new URLSearchParams(window.location.search).get('view')
  const toolchain = view === 'toolchain'
  const lab = view === 'lab'
  const decision = view === 'decision'
  const overview = view === 'overview'
  return (
    <div className="app">
      <header className="app-header">
        <strong>Mekong RiceTwin</strong>
        <span>{toolchain ? 'Toolchain shell (Day 2) - no agricultural data yet' : lab ? 'Scenario Lab - weather stress tests' : decision ? 'Decision Lab - irrigation strategies' : overview ? 'Agricultural overview' : 'Daily crop and paddy-water twin'}</span>
        {!toolchain && (
          <nav className="app-nav" aria-label="Views">
            <a href="/?view=overview" aria-current={overview ? 'page' : undefined} data-testid="nav-overview">
              Overview
            </a>
            <a href="/" aria-current={lab || decision || overview ? undefined : 'page'} data-testid="nav-farm">
              3D farm
            </a>
            <a href="/?view=lab" aria-current={lab ? 'page' : undefined} data-testid="nav-lab">
              Scenario lab
            </a>
            <a href="/?view=decision" aria-current={decision ? 'page' : undefined} data-testid="nav-decision">
              Decision lab
            </a>
          </nav>
        )}
        <HealthIndicator />
      </header>
      <main className={`app-main${lab || decision || overview ? ' app-main-scroll' : ''}`}>{toolchain ? <ToolchainScene /> : lab ? <ScenarioLab /> : decision ? <DecisionLab /> : overview ? <OverviewDashboard /> : <SimulationWorkspace />}</main>
    </div>
  )
}
