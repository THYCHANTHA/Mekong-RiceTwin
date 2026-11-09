import { describe, expect, it } from 'vitest'
import { buildSceneState } from './sceneState'
import { decisionReport, ospyEnvelope } from '../test-utils/fakes'

describe('Day 9: the scene state carries the engine irrigation of the selected day, unchanged', () => {
  it('copies gross and to-field irrigation for every day of a REAL irrigated result, and flags only irrigation days', () => {
    const r = decisionReport.baseline.result
    const w = r.daily.water
    let active = 0
    for (let i = 0; i < r.daily.dates.length; i++) {
      const s = buildSceneState(r, i)
      expect(s.scientific.irrigationGrossMm).toBe(w.irrigation_reported_mm[i])
      expect(s.scientific.irrigationToFieldMm).toBe(w.irrigation_to_field_mm[i])
      expect(s.visual.irrigationActive).toBe(w.irrigation_reported_mm[i] > 0)
      if (s.visual.irrigationActive) active++
      // the water level is ALWAYS the simulated ponding; irrigation never adds water in the browser
      expect(s.scientific.pondedWaterMm).toBe(w.ponded_water_mm[i])
    }
    expect(active).toBe(decisionReport.baseline.irrigation_events.length)
    expect(active).toBeGreaterThan(0)
  })

  it('a rainfed result never shows irrigation', () => {
    const r = ospyEnvelope.result
    for (let i = 0; i < r.daily.dates.length; i++) expect(buildSceneState(r, i).visual.irrigationActive).toBe(false)
  })
})
