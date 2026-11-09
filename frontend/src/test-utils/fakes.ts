/** Test-only helpers. The envelopes are REAL API responses recorded by backend/scripts/generate_recorded_result.py (never hand-built provenance). */
import { vi } from 'vitest'
import type { SimulationApi } from '../api/simulations'
import type { RunRequestBody, SimulationEnvelope, SourcesResponse } from '../contracts/simulationApi'
import ospyJson from '../test-data/ospy_normal_2021_envelope.json'
import syntheticJson from '../test-data/synthetic_demo_envelope.json'
import comparisonJson from '../test-data/comparison_report.json'
import type { ComparisonReport } from '../contracts/comparisonApi'
import decisionJson from '../test-data/decision_report.json'
import decisionCapsJson from '../test-data/decision_capabilities.json'
import type { DecisionCapabilities, OptimizationReport } from '../contracts/decisionApi'

export const ospyEnvelope = ospyJson as unknown as SimulationEnvelope
export const syntheticEnvelope = syntheticJson as unknown as SimulationEnvelope
/** A REAL comparison report recorded from the API (NORMAL, DROUGHT, EXCESS WATER; real AquaCrop-OSPy results). */
export const comparisonReport = comparisonJson as unknown as ComparisonReport

/** A REAL decision-lab optimization recorded from the API (Challenge A configuration; real AquaCrop-OSPy runs) and the real capabilities response. */
export const decisionReport = decisionJson as unknown as OptimizationReport
export const decisionCapabilities = decisionCapsJson as unknown as DecisionCapabilities

export const clone = <T>(v: T): T => structuredClone(v)

export const SOURCES_OK: SourcesResponse = {
  api_version: '1',
  sources: [
    {
      id: 'synthetic_demonstration', label: 'Synthetic demonstration', description: 'd', is_synthetic: true, runs_crop_model: false, available: true,
      unavailable_reason: null, scenarios: ['normal'],
    },
    {
      id: 'local_scientific', label: 'Local scientific simulation (AquaCrop-OSPy)', description: 'd', is_synthetic: false, runs_crop_model: true, available: true,
      unavailable_reason: null, scenarios: ['normal', 'drought', 'excess_water'],
    },
  ],
}

export function sourcesWith(scientificUnavailable: string | null): SourcesResponse {
  const c = clone(SOURCES_OK)
  if (scientificUnavailable) {
    c.sources[1].available = false
    c.sources[1].unavailable_reason = scientificUnavailable
  }
  return c
}

export const jsonResponse = (body: unknown, status = 200): Response => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

/** The envelope the server would return for a request, built from the recorded real responses. */
export function envelopeFor(body: RunRequestBody): SimulationEnvelope {
  const e = clone(body.source === 'synthetic_demonstration' ? syntheticEnvelope : ospyEnvelope)
  if (body.scenario && body.source === 'local_scientific') e.request = { ...e.request, scenario: body.scenario }
  return e
}

export interface Deferred<T> {
  promise: Promise<T>
  resolve: (v: T) => void
  reject: (e: unknown) => void
}
export function deferred<T>(): Deferred<T> {
  let resolve!: (v: T) => void
  let reject!: (e: unknown) => void
  const promise = new Promise<T>((a, b) => {
    resolve = a
    reject = b
  })
  return { promise, resolve, reject }
}

export function fakeApi(over: Partial<{ run: (b: RunRequestBody) => Promise<SimulationEnvelope>; sources: () => Promise<SourcesResponse> }> = {}) {
  const runSimulation = vi.fn((b: RunRequestBody) => (over.run ? over.run(b) : Promise.resolve(envelopeFor(b))))
  const fetchSources = vi.fn(() => (over.sources ? over.sources() : Promise.resolve(SOURCES_OK)))
  const api: SimulationApi = { runSimulation: runSimulation as unknown as SimulationApi['runSimulation'], fetchSources: fetchSources as unknown as SimulationApi['fetchSources'] }
  return { api, runSimulation, fetchSources }
}
