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

export const SYNTHETIC_NOTICE = 'SYNTHETIC DEMONSTRATION DATA \u2014 NOT MEASURED FARM OBSERVATIONS.'

/** A result is treated as synthetic when it says so itself (warning code) - the banner does not depend on the file name. */
export function isSyntheticResult(r: { warnings: Array<{ code: string }> }): boolean {
  return r.warnings.some((w) => w.code === 'SYNTHETIC_FIXTURE')
}
