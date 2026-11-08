import { HealthIndicator } from './components/HealthIndicator'
import { ToolchainScene } from './scene/ToolchainScene'
import { FarmView } from './ui/FarmView'

/**
 * `/`                    -> the interactive 3D farm (Day 6, gate G5), driven by the selected daily simulation state.
 * `/?view=toolchain`     -> the Day 2 toolchain shell (spinning test cube) that the G1 Playwright tests exercise.
 */
export default function App() {
  const view = new URLSearchParams(window.location.search).get('view')
  const toolchain = view === 'toolchain'
  return (
    <div className="app">
      <header className="app-header">
        <strong>Mekong RiceTwin</strong>
        <span>{toolchain ? 'Toolchain shell (Day 2) - no agricultural data yet' : 'Interactive rice farm - first vertical slice (Day 6)'}</span>
        <HealthIndicator />
      </header>
      <main className="app-main">{toolchain ? <ToolchainScene /> : <FarmView />}</main>
    </div>
  )
}
