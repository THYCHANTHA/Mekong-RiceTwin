import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import envelopeSchema from './simulation_envelope.schema.json'
import errorSchema from './simulation_error.schema.json'
import sourcesSchema from './simulation_sources.schema.json'
import resultSchema from './simulation_result.schema.json'
import type { JsonSchema } from './schemaCheck'
import { checkAgainstSchema } from './schemaCheck'
import { ospyEnvelope, syntheticEnvelope, SOURCES_OK } from '../test-utils/fakes'

const TS = readFileSync(resolve(process.cwd(), 'src/contracts/simulationApi.ts'), 'utf8')

function interfaceFields(): Map<string, string[]> {
  const out = new Map<string, string[]>()
  const re = /export interface (\w+) \{([\s\S]*?)\n\}/g
  for (let m = re.exec(TS); m; m = re.exec(TS)) out.set(m[1], [...m[2].matchAll(/^\s{2}(\w+)\??:/gm)].map((x) => x[1]))
  return out
}

const fields = interfaceFields()
const names = (s: JsonSchema) => Object.keys(s.properties ?? {}).sort()
const S = (x: unknown) => x as JsonSchema

describe('simulation API types mirror the exported backend schemas (no drift)', () => {
  it('every API model has an interface with exactly the same field names', () => {
    const resultDefs = new Set(Object.keys(S(resultSchema).$defs ?? {}))
    const expected = new Map<string, string[]>()
    expected.set('SimulationEnvelope', names(S(envelopeSchema)))
    for (const [k, v] of Object.entries(S(envelopeSchema).$defs ?? {})) if (!resultDefs.has(k) && k !== 'SimulationResult') expected.set(k, names(v))
    expected.set('SourcesResponse', names(S(sourcesSchema)))
    for (const [k, v] of Object.entries(S(sourcesSchema).$defs ?? {})) expected.set(k, names(v))
    expected.set('ErrorResponse', names(S(errorSchema)))
    for (const [k, v] of Object.entries(S(errorSchema).$defs ?? {})) expected.set(k, names(v))
    for (const [name, props] of expected) {
      expect(fields.has(name), `missing interface ${name}`).toBe(true)
      expect([...(fields.get(name) ?? [])].sort(), `fields of ${name}`).toEqual(props)
    }
    for (const name of fields.keys()) expect(expected.has(name), `interface ${name} has no backend model`).toBe(true)
  })

  it('the envelope schema embeds the same SimulationResult definitions as the result schema', () => {
    const a = S(envelopeSchema).$defs ?? {}
    const b = S(resultSchema).$defs ?? {}
    for (const k of Object.keys(b)) expect(JSON.stringify(a[k]), `definition ${k}`).toBe(JSON.stringify(b[k]))
  })

  it('the recorded real API responses satisfy the exported schemas', () => {
    expect(checkAgainstSchema(ospyEnvelope, S(envelopeSchema))).toEqual([])
    expect(checkAgainstSchema(syntheticEnvelope, S(envelopeSchema))).toEqual([])
    expect(checkAgainstSchema(SOURCES_OK, S(sourcesSchema))).toEqual([])
    expect(checkAgainstSchema({ error: { code: 'X', message: 'm', details: [] } }, S(errorSchema))).toEqual([])
  })

  it('the schema checker rejects a drifted envelope (unknown / missing / mistyped fields)', () => {
    const bad = structuredClone(ospyEnvelope) as unknown as Record<string, unknown>
    bad.surprise = 1
    expect(checkAgainstSchema(bad, S(envelopeSchema)).join(' ')).toContain('unknown field "surprise"')
    const miss = structuredClone(ospyEnvelope) as unknown as Record<string, unknown>
    delete miss.provenance
    expect(checkAgainstSchema(miss, S(envelopeSchema)).join(' ')).toContain('missing required field "provenance"')
    const typed = structuredClone(ospyEnvelope) as unknown as Record<string, unknown>
    typed.cached = 'no'
    expect(checkAgainstSchema(typed, S(envelopeSchema)).length).toBeGreaterThan(0)
  })
})
