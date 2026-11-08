import { HealthIndicator } from './components/HealthIndicator'
import { ToolchainScene } from './scene/ToolchainScene'
import { ScenarioLab } from './lab/ScenarioLab'
import { SimulationWorkspace } from './ui/SimulationWorkspace'

/**
 * `/`                    -> the interactive 3D farm driven by a simulation result from the API (Day 7): synthetic demonstration or local scientific run.
 * `/?view=lab`           -> the scenario laboratory (Day 8, gate G7): three controlled scenarios compared, driving the same 3D farm.
 * `/?view=toolchain`     -> the Day 2 toolchain shell (spinning test cube) that the G1 Playwright tests exercise.
 */
export default function App() {
  const view = new URLSearchParams(window.location.search).get('view')
  const toolchain = view === 'toolchain'
  const lab = view === 'lab'
  return (
    <div className="app">
      <header className="app-header">
        <strong>Mekong RiceTwin</strong>
        <span>{toolchain ? 'Toolchain shell (Day 2) - no agricultural data yet' : lab ? 'Scenario laboratory (Day 8)' : 'Interactive rice farm - connected to the simulation API (Day 7)'}</span>
        {!toolchain && (
          <nav className="app-nav" aria-label="Views">
            <a href="/" aria-current={lab ? undefined : 'page'} data-testid="nav-farm">
              3D farm
            </a>
            <a href="/?view=lab" aria-current={lab ? 'page' : undefined} data-testid="nav-lab">
              Scenario lab
            </a>
          </nav>
        )}
        <HealthIndicator />
      </header>
      <main className={`app-main${lab ? ' app-main-scroll' : ''}`}>{toolchain ? <ToolchainScene /> : lab ? <ScenarioLab /> : <SimulationWorkspace />}</main>
    </div>
  )
}
