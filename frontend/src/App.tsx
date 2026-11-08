import { HealthIndicator } from './components/HealthIndicator'
import { ToolchainScene } from './scene/ToolchainScene'
import { SimulationWorkspace } from './ui/SimulationWorkspace'

/**
 * `/`                    -> the interactive 3D farm driven by a simulation result from the API (Day 7): synthetic demonstration or local scientific run.
 * `/?view=toolchain`     -> the Day 2 toolchain shell (spinning test cube) that the G1 Playwright tests exercise.
 */
export default function App() {
  const view = new URLSearchParams(window.location.search).get('view')
  const toolchain = view === 'toolchain'
  return (
    <div className="app">
      <header className="app-header">
        <strong>Mekong RiceTwin</strong>
        <span>{toolchain ? 'Toolchain shell (Day 2) - no agricultural data yet' : 'Interactive rice farm - connected to the simulation API (Day 7)'}</span>
        <HealthIndicator />
      </header>
      <main className="app-main">{toolchain ? <ToolchainScene /> : <SimulationWorkspace />}</main>
    </div>
  )
}
