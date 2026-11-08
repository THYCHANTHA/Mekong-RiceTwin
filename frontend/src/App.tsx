import { HealthIndicator } from './components/HealthIndicator'
import { ToolchainScene } from './scene/ToolchainScene'

export default function App() {
  return (
    <div style={{ display: 'grid', gridTemplateRows: 'auto 1fr', height: '100vh', fontFamily: 'system-ui, sans-serif' }}>
      <header style={{ padding: '8px 16px', display: 'flex', gap: 24, alignItems: 'center', borderBottom: '1px solid #ccc' }}>
        <strong>Mekong RiceTwin</strong>
        <span>Toolchain shell (Day 2) - no agricultural data yet</span>
        <HealthIndicator />
      </header>
      <main style={{ minHeight: 0 }}>
        <ToolchainScene />
      </main>
    </div>
  )
}
