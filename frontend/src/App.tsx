import { Suspense, lazy } from 'react'
import { HealthIndicator } from './components/HealthIndicator'
import { TOUR_START_URL, requestedStep, viewOf } from './tour/tourAddress'

// Day 16: each view is its own chunk, loaded when it is opened; three.js is loaded only by the 3D scene (scene/farm/FarmCanvas.tsx) and the toolchain shell.
const ToolchainScene = lazy(() => import('./scene/ToolchainScene').then((m) => ({ default: m.ToolchainScene })))
const ScenarioLab = lazy(() => import('./lab/ScenarioLab').then((m) => ({ default: m.ScenarioLab })))
const DecisionLab = lazy(() => import('./decision/DecisionLab').then((m) => ({ default: m.DecisionLab })))
const SimulationWorkspace = lazy(() => import('./ui/SimulationWorkspace').then((m) => ({ default: m.SimulationWorkspace })))
const OverviewDashboard = lazy(() => import('./overview/OverviewDashboard').then((m) => ({ default: m.OverviewDashboard })))
// Day 17: the guided tour is downloaded only when the address asks for it (`tour=<n>`).
const GuidedTour = lazy(() => import('./tour/GuidedTour').then((m) => ({ default: m.GuidedTour })))

function ViewLoading() {
  return (
    <div className="state-card" role="status" data-testid="view-loading">
      <span className="spinner" aria-hidden="true" /> Loading the view...
    </div>
  )
}

/**
 * `/`                    -> the interactive 3D farm driven by a simulation result from the API (Day 7): synthetic demonstration or local scientific run.
 * `/?view=lab`           -> the scenario laboratory (Day 8, gate G7): three controlled scenarios compared, driving the same 3D farm.
 * `/?view=decision`      -> the Smart Farm Decision Lab (Day 9, gate G8): irrigation strategies and a bounded candidate search on the real engine.
 * `/?view=overview`      -> the agricultural overview dashboard (Day 13): crop, weather, water, production and illustrative economics of one season.
 * `/?view=toolchain`     -> the Day 2 toolchain shell (spinning test cube) that the G1 Playwright tests exercise.
 * `&tour=<n>`            -> the guided product tour (Day 17) at step n, on top of the real view of that step.
 */
export default function App() {
  const view = new URLSearchParams(window.location.search).get('view')
  const toolchain = view === 'toolchain'
  const lab = view === 'lab'
  const decision = view === 'decision'
  const overview = view === 'overview'
  const tourView = requestedStep(window.location.search) === null ? null : viewOf(window.location.search)
  return (
    <div className="app">
      <a className="skip-link" href="#main-content" data-testid="skip-link">
        Skip to main content
      </a>
      <header className="app-header">
        <div className="brand">
          <span className="brand-mark" aria-hidden="true">M</span>
          <div className="brand-copy">
            <h1 className="app-title">Mekong RiceTwin</h1>
            <span className="app-context">{toolchain ? 'Toolchain shell' : lab ? 'Scenario Lab' : decision ? 'Decision Lab' : overview ? 'Agricultural overview' : 'Crop & paddy-water twin'}</span>
          </div>
        </div>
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
            <a href={TOUR_START_URL} className="tour-start" data-testid="tour-start">
              Guided tour
            </a>
          </nav>
        )}
        <HealthIndicator />
      </header>
      <main id="main-content" tabIndex={-1} className={`app-main${lab || decision || overview ? ' app-main-scroll' : ''}`}>
        <Suspense fallback={<ViewLoading />}>{toolchain ? <ToolchainScene /> : lab ? <ScenarioLab /> : decision ? <DecisionLab /> : overview ? <OverviewDashboard /> : <SimulationWorkspace />}</Suspense>
      </main>
      {tourView && (
        <Suspense fallback={null}>
          <GuidedTour view={tourView} />
        </Suspense>
      )}
    </div>
  )
}
