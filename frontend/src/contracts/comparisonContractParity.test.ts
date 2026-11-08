import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import comparisonSchema from './simulation_comparison.schema.json'
import envelopeSchema from './simulation_envelope.schema.json'
import resultSchema from './simulation_result.schema.json'
import { checkAgainstSchema, type JsonSchema } from './schemaCheck'
import { comparisonReport } from '../test-utils/fakes'

const TS = readFileSync(resolve(process.cwd(), 'src/contracts/comparisonApi.ts'), 'utf8')
const S = (x: unknown) => x as JsonSchema
const names = (s: JsonSchema) => Object.keys(s.properties ?? {}).sort()

function interfaceFields(): Map<string, string[]> {
  const out = new Map<string, string[]>()
  const re = /export interface (\w+) \{([\s\S]*?)\n\}/g
  for (let m = re.exec(TS); m; m = re.exec(TS)) out.set(m[1], [...m[2].matchAll(/^\s{2}(\w+)\??:/gm)].map((x) => x[1]))
  return out
}

describe('comparison API types mirror the exported backend schema (no drift)', () => {
  const fields = interfaceFields()
  const known = new Set([...Object.keys(S(resultSchema).$defs ?? {}), ...Object.keys(S(envelopeSchema).$defs ?? {}), 'SimulationResult'])

  it('every new backend model has an interface with exactly the same field names', () => {
    const expected = new Map<string, string[]>([['ComparisonReport', names(S(comparisonSchema))]])
    for (const [k, v] of Object.entries(S(comparisonSchema).$defs ?? {})) if (!known.has(k)) expected.set(k, names(v))
    for (const [name, props] of expected) {
      expect(fields.has(name), `missing interface ${name}`).toBe(true)
      expect([...(fields.get(name) ?? [])].sort(), `fields of ${name}`).toEqual(props)
    }
    for (const name of fields.keys()) expect(expected.has(name), `interface ${name} has no backend model`).toBe(true)
  })

  it('the embedded engine definitions are identical to the ones in the result and envelope schemas', () => {
    const a = S(comparisonSchema).$defs ?? {}
    for (const src of [S(resultSchema).$defs ?? {}, S(envelopeSchema).$defs ?? {}]) for (const [k, v] of Object.entries(src)) if (k in a) expect(JSON.stringify(a[k]), k).toBe(JSON.stringify(v))
  })

  it('the recorded real comparison report satisfies the schema', () => {
    expect(checkAgainstSchema(comparisonReport, S(comparisonSchema))).toEqual([])
  })

  it('the schema checker rejects drifted reports', () => {
    const bad = structuredClone(comparisonReport) as unknown as Record<string, unknown>
    bad.invented = 1
    expect(checkAgainstSchema(bad, S(comparisonSchema)).join(' ')).toContain('unknown field "invented"')
    const miss = structuredClone(comparisonReport) as unknown as Record<string, unknown>
    delete miss.series
    expect(checkAgainstSchema(miss, S(comparisonSchema)).join(' ')).toContain('missing required field "series"')
  })
})
