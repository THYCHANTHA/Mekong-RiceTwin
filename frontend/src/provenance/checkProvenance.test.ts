import { describe, expect, it } from 'vitest'
import type { SimulationEnvelope } from '../contracts/simulationApi'
import { clone, ospyEnvelope, syntheticEnvelope } from '../test-utils/fakes'
import { provenanceProblems } from './checkProvenance'

const SCI = { source: 'local_scientific' as const, scenario: 'normal' as const }
const SYN = { source: 'synthetic_demonstration' as const }

describe('provenanceProblems', () => {
  it('accepts the two real server responses for the requests that produced them', () => {
    expect(provenanceProblems(ospyEnvelope, SCI)).toEqual([])
    expect(provenanceProblems(syntheticEnvelope, SYN)).toEqual([])
  })

  const cases: Array<[string, (e: SimulationEnvelope) => void, 'sci' | 'syn', RegExp]> = [
    ['provenance.source differs from the envelope', (e) => void (e.provenance.source = 'synthetic_demonstration'), 'sci', /provenance\.source differs/],
    ['echoed request differs from the one sent', (e) => void (e.request.source = 'synthetic_demonstration'), 'sci', /echoed request differs/],
    ['is_synthetic disagrees with the result warnings', (e) => void (e.result.warnings = e.result.warnings.filter((w) => w.code !== 'SYNTHETIC_FIXTURE')), 'syn', /disagrees with the result warnings/],
    ['both synthetic and engine output', (e) => void (e.provenance.is_crop_model_output = true), 'syn', /cannot be both/],
    ['synthetic source with a real engine name', (e) => void (e.result.engine.name = 'AquaCrop-OSPy'), 'syn', /synthetic source but engine/],
    ['scientific source returning a synthetic engine', (e) => void (e.result.engine.name = 'synthetic-demo-fixture-generator'), 'sci', /synthetic result/],
    ['scientific result not PROVISIONAL', (e) => void (e.provenance.model_status = 'NOT_APPLICABLE_SYNTHETIC'), 'sci', /not marked PROVISIONAL/],
    ['engine name differs from the result', (e) => void (e.provenance.engine_name = 'Other'), 'sci', /engine differs/],
    ['engine version differs from the result', (e) => void (e.provenance.engine_version = '9.9.9'), 'sci', /engine differs/],
    ['claims official FAO (provenance)', (e) => void (e.provenance.official_fao = true), 'sci', /official FAO/],
    ['claims official FAO (result)', (e) => void (e.result.engine.official_fao = true), 'sci', /official FAO/],
    ['result hash differs', (e) => void (e.provenance.result_sha256 = 'a'.repeat(64)), 'sci', /result hash/],
    ['input hash differs', (e) => void (e.provenance.input_sha256 = 'b'.repeat(64)), 'sci', /input hash/],
    ['weather hash differs', (e) => void (e.provenance.weather_series_sha256 = 'c'.repeat(64)), 'sci', /weather hash/],
    ['id not derived from the hash', (e) => void (e.simulation_id = 'sim_x'), 'sci', /simulation_id/],
    ['calibration status altered', (e) => void ((e.provenance as { calibration_status: string }).calibration_status = 'CALIBRATED'), 'sci', /calibration status/],
    ['start date differs', (e) => void (e.provenance.simulation_start = '1999-01-01'), 'sci', /start date/],
  ]
  it.each(cases)('flags: %s', (_name, mutate, which, pattern) => {
    const e = clone(which === 'sci' ? ospyEnvelope : syntheticEnvelope)
    mutate(e)
    const problems = provenanceProblems(e, which === 'sci' ? SCI : SYN)
    expect(problems.join(' | ')).toMatch(pattern)
  })

  it('flags a different scenario than requested', () => {
    expect(provenanceProblems(ospyEnvelope, { source: 'local_scientific', scenario: 'drought' }).join(' ')).toContain('scenario')
  })
})
