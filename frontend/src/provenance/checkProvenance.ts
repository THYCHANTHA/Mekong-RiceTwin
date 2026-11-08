import type { RunRequestBody, SimulationEnvelope } from '../contracts/simulationApi'
import { isSyntheticResult } from './notice'

const SYNTHETIC_ENGINE = 'synthetic-demo-fixture-generator'

/**
 * Front-end cross-check of what the server claims against what the result itself says and what was asked for. It returns the list of problems
 * (empty = consistent). A non-empty list means the envelope is refused: it is never displayed, and never replaced by other data.
 * The server performs the same kind of check before returning (api/simulation_service.verify_provenance); this guards the wire.
 */
export function provenanceProblems(env: SimulationEnvelope, asked: RunRequestBody): string[] {
  const p = env.provenance
  const r = env.result
  const out: string[] = []
  if (env.source !== asked.source) out.push(`asked for "${asked.source}" but received "${env.source}"`)
  if (p.source !== env.source) out.push('provenance.source differs from the envelope source')
  if (env.request.source !== asked.source) out.push('the echoed request differs from the one sent')
  if (asked.scenario && env.request.scenario !== asked.scenario) out.push(`asked for scenario "${asked.scenario}" but the server ran "${env.request.scenario}"`)
  const resultSynthetic = isSyntheticResult(r)
  if (p.is_synthetic !== resultSynthetic) out.push('provenance.is_synthetic disagrees with the result warnings')
  if (p.is_crop_model_output === p.is_synthetic) out.push('a result cannot be both (or neither) synthetic and crop-model output')
  if (env.source === 'synthetic_demonstration') {
    if (!p.is_synthetic || p.is_crop_model_output) out.push('synthetic source not labelled synthetic')
    if (r.engine.name !== SYNTHETIC_ENGINE) out.push(`synthetic source but engine is "${r.engine.name}"`)
  } else {
    if (p.is_synthetic || !p.is_crop_model_output) out.push('scientific source labelled synthetic')
    if (r.engine.name === SYNTHETIC_ENGINE || resultSynthetic) out.push('scientific source returned a synthetic result')
    if (p.model_status !== 'PROVISIONAL') out.push('scientific result is not marked PROVISIONAL')
  }
  if (p.engine_name !== r.engine.name || p.engine_version !== r.engine.version) out.push('provenance engine differs from the result engine')
  if (p.official_fao || r.engine.official_fao) out.push('a result claims to be the official FAO engine')
  if (p.result_sha256 !== r.result_sha256) out.push('provenance.result_sha256 differs from the result hash')
  if (p.input_sha256 !== r.input_sha256) out.push('provenance.input_sha256 differs from the result input hash')
  if (p.weather_series_sha256 !== r.weather_series_sha256) out.push('provenance weather hash differs from the result weather hash')
  if (env.simulation_id !== `sim_${r.result_sha256.slice(0, 20)}`) out.push('simulation_id is not derived from the result hash')
  if (r.calibration_status !== 'NOT_CALIBRATED_NOT_LOCALLY_VALIDATED' || p.calibration_status !== r.calibration_status) out.push('calibration status missing or altered')
  const days = r.daily.dates
  if (p.simulation_start !== days[0] || p.simulation_start !== r.request.simulation_start) out.push('simulation start date differs from the first daily record')
  return out
}
