import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiRequestError } from '../api/simulations'
import type { SimulationEnvelope } from '../contracts/simulationApi'
import { SCIENTIFIC_NOTICE, SYNTHETIC_NOTICE } from '../provenance/notice'
import { SimulationWorkspace } from './SimulationWorkspace'
import { deferred, envelopeFor, fakeApi, ospyEnvelope, sourcesWith, syntheticEnvelope } from '../test-utils/fakes'

// jsdom has no WebGL: the 3D scene shows its "WebGL unavailable" message while every other part of the page (timeline, panels) is real.
beforeEach(() => {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null as never)
})
afterEach(() => vi.restoreAllMocks())

const phase = () => screen.getByTestId('sim-status').getAttribute('data-phase')
const loaded = async () => waitFor(() => expect(phase()).toBe('ready'))
const choose = (source: string) => fireEvent.change(screen.getByTestId('source-select'), { target: { value: source } })

describe('data source selector and run control', () => {
  it('opens on the synthetic demonstration and says so (banner, badge, status)', async () => {
    const { api, runSimulation } = fakeApi()
    render(<SimulationWorkspace api={api} />)
    expect(phase()).toBe('loading')
    await loaded()
    expect(runSimulation).toHaveBeenCalledWith({ source: 'synthetic_demonstration' }, expect.anything())
    expect(screen.getByTestId('synthetic-notice').textContent).toContain(SYNTHETIC_NOTICE)
    expect(screen.queryByTestId('scientific-notice')).toBeNull()
    expect(screen.getByTestId('provenance-badge').getAttribute('data-synthetic')).toBe('true')
    expect(screen.getByTestId('sim-status').textContent).toContain('SYNTHETIC demonstration')
    expect(screen.getByTestId('season-yield').textContent).toContain('not shown')
  })

  it('can start with nothing loaded (autoLoadSynthetic off) and shows an idle card', () => {
    const { api, runSimulation } = fakeApi()
    render(<SimulationWorkspace api={api} autoLoadSynthetic={false} />)
    expect(screen.getByTestId('sim-idle')).toBeTruthy()
    expect(runSimulation).not.toHaveBeenCalled()
    expect((screen.getByTestId('btn-clear') as HTMLButtonElement).disabled).toBe(true)
  })

  it('selecting the scientific source shows scenarios, does NOT run by itself, and flags the pending change', async () => {
    const { api, runSimulation } = fakeApi()
    render(<SimulationWorkspace api={api} />)
    await loaded()
    choose('local_scientific')
    expect(runSimulation).toHaveBeenCalledTimes(1)
    expect([...(screen.getByTestId('scenario-select') as HTMLSelectElement).options].map((o) => o.value)).toEqual(['normal', 'drought', 'excess_water'])
    expect(screen.getByTestId('sim-status').textContent).toContain('press Run')
    expect(screen.getByTestId('btn-run').textContent).toBe('Run simulation')
  })

  it('Run loads the local scientific simulation with the chosen scenario and replaces the banner and provenance', async () => {
    const { api, runSimulation } = fakeApi()
    render(<SimulationWorkspace api={api} />)
    await loaded()
    choose('local_scientific')
    fireEvent.change(screen.getByTestId('scenario-select'), { target: { value: 'drought' } })
    fireEvent.click(screen.getByTestId('btn-run'))
    await waitFor(() => expect(screen.getByTestId('scientific-notice')).toBeTruthy())
    expect(runSimulation).toHaveBeenLastCalledWith({ source: 'local_scientific', scenario: 'drought' }, expect.anything())
    expect(screen.queryByTestId('synthetic-notice')).toBeNull()
    expect(screen.getByTestId('scientific-notice').textContent).toContain(SCIENTIFIC_NOTICE)
    const badge = screen.getByTestId('provenance-badge')
    expect(badge.getAttribute('data-source')).toBe('local_scientific')
    expect(badge.getAttribute('data-synthetic')).toBe('false')
    expect(badge.textContent).toContain('AquaCrop-OSPy 3.1.0')
    expect(badge.textContent).toContain('PROVISIONAL')
  })

  it('shows model status, engine, hashes, limitations and a yield note that says it is not a forecast', async () => {
    const { api } = fakeApi()
    render(<SimulationWorkspace api={api} />)
    await loaded()
    choose('local_scientific')
    fireEvent.click(screen.getByTestId('btn-run'))
    await waitFor(() => expect(screen.getByTestId('model-status').textContent).toContain('PROVISIONAL'))
    expect(screen.getByTestId('model-status').textContent).toContain('NOT_CALIBRATED_NOT_LOCALLY_VALIDATED')
    expect(screen.getByTestId('prov-engine').textContent).toContain('AquaCrop-OSPy 3.1.0')
    expect(screen.getByTestId('prov-engine').textContent).toContain('not the official FAO software')
    expect(screen.getByTestId('prov-id').textContent).toContain(ospyEnvelope.simulation_id)
    expect(screen.getByTestId('limitations').textContent).toContain('BLOCKED BY PERMISSION')
    expect(screen.getByTestId('season-yield').textContent).toContain(ospyEnvelope.result.summary.dry_yield_t_ha.toFixed(2))
    expect(screen.getByTestId('season-yield').textContent).toContain('not a forecast')
  })

  it('switching back to the synthetic source restores the synthetic banner', async () => {
    const { api } = fakeApi()
    render(<SimulationWorkspace api={api} />)
    await loaded()
    choose('local_scientific')
    fireEvent.click(screen.getByTestId('btn-run'))
    await waitFor(() => expect(screen.getByTestId('scientific-notice')).toBeTruthy())
    choose('synthetic_demonstration')
    fireEvent.click(screen.getByTestId('btn-run'))
    await waitFor(() => expect(screen.getByTestId('synthetic-notice')).toBeTruthy())
    expect(screen.queryByTestId('scientific-notice')).toBeNull()
  })

  it('re-running the same configuration restarts the timeline at day 1', async () => {
    const { api } = fakeApi()
    render(<SimulationWorkspace api={api} />)
    await loaded()
    fireEvent.change(screen.getByTestId('timeline-slider'), { target: { value: '40' } })
    expect(screen.getByTestId('selected-date').getAttribute('data-iso')).toBe(syntheticEnvelope.result.daily.dates[40])
    expect(screen.getByTestId('btn-run').textContent).toBe('Re-run simulation')
    fireEvent.click(screen.getByTestId('btn-run'))
    await waitFor(() => expect(phase()).toBe('ready'))
    await waitFor(() => expect(screen.getByTestId('selected-date').getAttribute('data-iso')).toBe(syntheticEnvelope.result.daily.dates[0]))
  })

  it('Clear result unloads everything', async () => {
    const { api } = fakeApi()
    render(<SimulationWorkspace api={api} />)
    await loaded()
    fireEvent.click(screen.getByTestId('btn-clear'))
    expect(phase()).toBe('idle')
    expect(screen.queryByTestId('farm-scene-host')).toBeNull()
    expect(screen.queryByTestId('synthetic-notice')).toBeNull()
    expect(screen.getByTestId('sim-idle')).toBeTruthy()
  })
})

describe('loading and duplicate requests', () => {
  it('shows a loading indicator, disables the controls while running, and sends ONE request for repeated clicks', async () => {
    const d = deferred<SimulationEnvelope>()
    const { api, runSimulation } = fakeApi({ run: (b) => (b.source === 'local_scientific' ? d.promise : Promise.resolve(envelopeFor(b))) })
    render(<SimulationWorkspace api={api} />)
    await loaded()
    choose('local_scientific')
    fireEvent.click(screen.getByTestId('btn-run'))
    fireEvent.click(screen.getByTestId('btn-run'))
    fireEvent.click(screen.getByTestId('btn-run'))
    expect(screen.getByTestId('sim-loading').textContent).toContain('Running the crop model')
    expect((screen.getByTestId('btn-run') as HTMLButtonElement).disabled).toBe(true)
    expect((screen.getByTestId('source-select') as HTMLSelectElement).disabled).toBe(true)
    expect(phase()).toBe('loading')
    expect(runSimulation.mock.calls.filter(([b]) => b.source === 'local_scientific').length).toBe(1)
    d.resolve(envelopeFor({ source: 'local_scientific' }))
    await loaded()
    expect(screen.queryByTestId('sim-loading')).toBeNull()
    expect((screen.getByTestId('btn-run') as HTMLButtonElement).disabled).toBe(false)
  })
})

describe('failures: an error and no data, never silent substitution', () => {
  const fail = (code: string, message: string) => fakeApi({ run: async (b) => (b.source === 'local_scientific' ? Promise.reject(new ApiRequestError(code, message, 503)) : envelopeFor(b)) })

  it('a failed scientific run shows the code and message, no scene, no synthetic data and no banner', async () => {
    const { api } = fail('WEATHER_DATA_UNAVAILABLE', 'the weather data cannot be used; nothing was executed')
    render(<SimulationWorkspace api={api} />)
    await loaded()
    choose('local_scientific')
    fireEvent.click(screen.getByTestId('btn-run'))
    const card = await screen.findByTestId('sim-error')
    expect(card.getAttribute('data-code')).toBe('WEATHER_DATA_UNAVAILABLE')
    expect(within(card).getByTestId('sim-error-message').textContent).toContain('nothing was executed')
    expect(card.textContent).toContain('Synthetic data is never substituted')
    for (const id of ['farm-scene-host', 'synthetic-notice', 'scientific-notice', 'provenance-badge', 'timeline', 'day-summary']) expect(screen.queryByTestId(id), id).toBeNull()
    expect(phase()).toBe('error')
    expect(screen.getByTestId('sim-status').textContent).toContain('WEATHER_DATA_UNAVAILABLE')
  })

  it('Try again repeats the same request and recovers when the server recovers', async () => {
    let n = 0
    const { api, runSimulation } = fakeApi({
      run: async (b) => {
        if (b.source === 'local_scientific' && ++n === 1) throw new ApiRequestError('ENGINE_ERROR', 'the crop engine failed', 500)
        return envelopeFor(b)
      },
    })
    render(<SimulationWorkspace api={api} />)
    await loaded()
    choose('local_scientific')
    fireEvent.click(screen.getByTestId('btn-run'))
    fireEvent.click(await screen.findByTestId('btn-retry'))
    await waitFor(() => expect(screen.getByTestId('scientific-notice')).toBeTruthy())
    expect(runSimulation.mock.calls.filter(([b]) => b.source === 'local_scientific').length).toBe(2)
  })

  it.each([
    ['NETWORK', 'The simulation server could not be reached. Is the API running?'],
    ['SIMULATION_TIMEOUT', 'the simulation did not finish within 120 s'],
    ['PROVENANCE_MISMATCH', "The result's provenance is inconsistent: asked for local_scientific"],
    ['INVALID_RESULT', 'The simulation result is not usable: daily.dates is empty'],
  ])('shows %s', async (code, message) => {
    const { api } = fail(code, message)
    render(<SimulationWorkspace api={api} />)
    await loaded()
    choose('local_scientific')
    fireEvent.click(screen.getByTestId('btn-run'))
    expect((await screen.findByTestId('sim-error-code')).textContent).toBe(code)
    expect(screen.queryByTestId('farm-scene-host')).toBeNull()
  })

  it('if even the first (synthetic) load fails, nothing is shown instead of a bundled fallback', async () => {
    const { api } = fakeApi({ run: async () => Promise.reject(new ApiRequestError('NETWORK', 'The simulation server could not be reached. Is the API running?')) })
    render(<SimulationWorkspace api={api} />)
    expect((await screen.findByTestId('sim-error')).getAttribute('data-code')).toBe('NETWORK')
    expect(screen.queryByTestId('synthetic-notice')).toBeNull()
    expect(screen.queryByTestId('farm-scene-host')).toBeNull()
  })
})

describe('source availability', () => {
  it('disables the scientific option and says why when the server reports it unavailable', async () => {
    const { api } = fakeApi({ sources: async () => sourcesWith('the crop engine is not available: aquacrop could not be imported') })
    render(<SimulationWorkspace api={api} />)
    await loaded()
    await waitFor(() => expect(screen.getByTestId('source-unavailable')).toBeTruthy())
    expect(screen.getByTestId('source-unavailable').textContent).toContain('aquacrop could not be imported')
    const opt = [...(screen.getByTestId('source-select') as HTMLSelectElement).options].find((o) => o.value === 'local_scientific')!
    expect(opt.disabled).toBe(true)
  })

  it('a failing sources request is shown but does not block running', async () => {
    const { api } = fakeApi({ sources: async () => Promise.reject(new ApiRequestError('NETWORK', 'x')) })
    render(<SimulationWorkspace api={api} />)
    await loaded()
    await waitFor(() => expect(screen.getByTestId('sources-error').textContent).toContain('NETWORK'))
    choose('local_scientific')
    fireEvent.click(screen.getByTestId('btn-run'))
    await waitFor(() => expect(screen.getByTestId('scientific-notice')).toBeTruthy())
  })
})

describe('timeline synchronisation on ACTUAL engine data', () => {
  it('every readout follows the selected day of the real OSPy result', async () => {
    const { api } = fakeApi()
    render(<SimulationWorkspace api={api} />)
    await loaded()
    choose('local_scientific')
    fireEvent.click(screen.getByTestId('btn-run'))
    await waitFor(() => expect(screen.getByTestId('scientific-notice')).toBeTruthy())
    const r = ospyEnvelope.result
    const w = r.daily.water
    const dayWithRunoff = w.runoff_mm.findIndex((x) => x > 0)
    expect(dayWithRunoff).toBeGreaterThan(0)
    for (const i of [0, 30, dayWithRunoff, r.daily.dates.length - 1]) {
      fireEvent.change(screen.getByTestId('timeline-slider'), { target: { value: String(i) } })
      expect(screen.getByTestId('selected-date').getAttribute('data-iso')).toBe(r.daily.dates[i])
      expect(screen.getByTestId('crop-age').textContent).toContain(`${r.daily.crop.days_after_planting[i]} days after planting`)
      expect(screen.getByTestId('val-ponded').textContent).toBe(`${w.ponded_water_mm[i].toFixed(1)} mm`)
      expect(screen.getByTestId('water-depth-readout').getAttribute('data-mm')).toBe(String(w.ponded_water_mm[i]))
      expect(screen.getByTestId('val-tr').textContent).toBe(`${w.transpiration_mm[i].toFixed(1)} mm`)
      expect(screen.getByTestId('val-es').textContent).toBe(`${w.soil_evaporation_mm[i].toFixed(1)} mm`)
      expect(screen.getByTestId('val-runoff').textContent).toBe(`${w.runoff_mm[i].toFixed(1)} mm`)
      expect(screen.getByTestId('val-canopy').textContent).toBe(`${(r.daily.crop.canopy_cover_fraction[i] * 100).toFixed(0)} %`)
      expect(screen.getByTestId('val-biomass').textContent).toBe(`${r.daily.crop.biomass_g_m2[i].toFixed(0)} g/m²`)
    }
  })

  it('the plot inspector shows the same day as the summary (one selected state)', async () => {
    const { api } = fakeApi()
    render(<SimulationWorkspace api={api} />)
    await loaded()
    choose('local_scientific')
    fireEvent.click(screen.getByTestId('btn-run'))
    await waitFor(() => expect(screen.getByTestId('scientific-notice')).toBeTruthy())
    fireEvent.click(screen.getByTestId('plot-button-P3'))
    fireEvent.change(screen.getByTestId('timeline-slider'), { target: { value: '55' } })
    expect(screen.getByTestId('plot-ponded').textContent).toBe(screen.getByTestId('val-ponded').textContent)
    expect(screen.getByTestId('plot-canopy').textContent).toBe(screen.getByTestId('val-canopy').textContent)
    expect(screen.getByTestId('plot-biomass').textContent).toBe(screen.getByTestId('val-biomass').textContent)
    expect(screen.getByTestId('plot-note').textContent).toContain('ONE simulated field')
  })
})
