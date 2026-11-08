import demoJson from './synthetic_demo_season_v1.json'
import manifestJson from './synthetic_demo_season_v1.manifest.json'
import { validateSimulationResult, type ValidationReport } from '../contracts/validate'

export interface FixtureManifest {
  fixture_id: string
  fixture_version: string
  notice: string
  kind: 'SYNTHETIC_DEMONSTRATION'
  is_measured_observation: false
  is_engine_output: false
  fixture_file_sha256: string
  result_sha256: string
  days: number
}

/** The ONLY place the demonstration season enters the application. Components never contain data. */
export function loadDemoSeason(): { report: ValidationReport; manifest: FixtureManifest } {
  return { report: validateSimulationResult(demoJson), manifest: manifestJson as unknown as FixtureManifest }
}

// The notice wording and the synthetic check live in provenance/notice.ts (no data file there); re-exported for the tests that import them from here.
export { SYNTHETIC_NOTICE, isSyntheticResult } from '../provenance/notice'
