import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { SYNTHETIC_NOTICE, isSyntheticResult, loadDemoSeason } from './loadDemoSeason'

describe('synthetic demonstration fixture', () => {
  const { report, manifest } = loadDemoSeason()
  const r = report.result!

  it('is schema valid', () => {
    expect(report.errors).toEqual([])
    expect(report.ok).toBe(true)
  })

  it('declares itself synthetic in the manifest and in the result', () => {
    expect(manifest.kind).toBe('SYNTHETIC_DEMONSTRATION')
    expect(manifest.is_measured_observation).toBe(false)
    expect(manifest.is_engine_output).toBe(false)
    expect(manifest.notice).toBe(SYNTHETIC_NOTICE)
    expect(isSyntheticResult(r)).toBe(true)
    expect(r.engine.official_fao).toBe(false)
    expect(r.engine.basis).toContain('NOT AquaCrop')
    expect(r.calibration_status).toBe('NOT_CALIBRATED_NOT_LOCALLY_VALIDATED')
  })

  it('the notice text is exactly the wording the product requires', () => {
    expect(SYNTHETIC_NOTICE).toBe('SYNTHETIC DEMONSTRATION DATA — NOT MEASURED FARM OBSERVATIONS.')
  })

  it('the file bytes match the hash recorded in the manifest and the result hash matches the manifest', () => {
    const bytes = readFileSync(resolve(process.cwd(), 'src/fixtures/synthetic_demo_season_v1.json'))
    expect(createHash('sha256').update(bytes).digest('hex')).toBe(manifest.fixture_file_sha256)
    expect(r.result_sha256).toBe(manifest.result_sha256)
  })

  it('has a full season of consecutive dated days with the contract lengths', () => {
    expect(r.daily.dates.length).toBe(manifest.days)
    expect(r.daily.dates[0]).toBe(r.summary.planting_date)
    expect(r.daily.crop.days_after_planting[0]).toBe(1)
    expect(r.daily.crop.days_after_planting.at(-1)).toBe(r.summary.season_length_days)
  })

  it('loads identically every time (deterministic)', () => {
    expect(JSON.stringify(loadDemoSeason().report.result)).toBe(JSON.stringify(r))
  })

  it('isSyntheticResult is false for a result without the synthetic warning', () => {
    expect(isSyntheticResult({ warnings: [{ code: 'WEATHER_MODIFIED' }] })).toBe(false)
    expect(isSyntheticResult({ warnings: [] })).toBe(false)
  })
})
