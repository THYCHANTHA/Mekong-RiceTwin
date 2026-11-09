import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import capsSchema from './decision_capabilities.schema.json'
import evaluationSchema from './decision_evaluation.schema.json'
import reportSchema from './decision_report.schema.json'
import comparisonSchema from './simulation_comparison.schema.json'
import envelopeSchema from './simulation_envelope.schema.json'
import resultSchema from './simulation_result.schema.json'
import { checkAgainstSchema, type JsonSchema } from './schemaCheck'
import { decisionCapabilities, decisionReport } from '../test-utils/fakes'

const TS = readFileSync(resolve(process.cwd(), 'src/contracts/decisionApi.ts'), 'utf8')
const S = (x: unknown) => x as JsonSchema
const names = (s: JsonSchema) => Object.keys(s.properties ?? {}).sort()

function interfaceFields(): Map<string, string[]> {
  const out = new Map<string, string[]>()
  const re = /export interface (\w+) \{([\s\S]*?)\n\}/g
  for (let m = re.exec(TS); m; m = re.exec(TS)) out.set(m[1], [...m[2].matchAll(/^\s{2}(\w+)\??:/gm)].map((x) => x[1]))
  return out
}

describe('decision API types mirror the exported backend schemas (no drift)', () => {
  const fields = interfaceFields()
  const known = new Set([...Object.keys(S(resultSchema).$defs ?? {}), ...Object.keys(S(envelopeSchema).$defs ?? {}), ...Object.keys(S(comparisonSchema).$defs ?? {}), 'SimulationResult'])
  const tops: Array<[string, JsonSchema]> = [['OptimizationReport', S(reportSchema)], ['StrategyEvaluation', S(evaluationSchema)], ['DecisionCapabilities', S(capsSchema)]]

  it('every new backend model has an interface with exactly the same field names, and no interface lacks a model', () => {
    const expected = new Map<string, string[]>()
    for (const [name, schema] of tops) {
      expected.set(name, names(schema))
      for (const [k, v] of Object.entries(schema.$defs ?? {})) if (!known.has(k)) expected.set(k, names(v))
    }
    for (const [name, props] of expected) {
      expect(fields.has(name), `missing interface ${name}`).toBe(true)
      expect([...(fields.get(name) ?? [])].sort(), `fields of ${name}`).toEqual(props)
    }
    for (const name of fields.keys()) expect(expected.has(name), `interface ${name} has no backend model`).toBe(true)
  })

  it('shared definitions are identical in every schema they appear in (one contract, no copies)', () => {
    const all = [S(resultSchema), S(envelopeSchema), S(comparisonSchema), S(reportSchema), S(evaluationSchema), S(capsSchema)]
    const seen = new Map<string, string>()
    for (const s of all) for (const [k, v] of Object.entries(s.$defs ?? {})) {
      const text = JSON.stringify(v)
      if (seen.has(k)) expect(text, k).toBe(seen.get(k))
      else seen.set(k, text)
    }
  })

  it('the recorded real responses satisfy their schemas', () => {
    expect(checkAgainstSchema(decisionReport, S(reportSchema))).toEqual([])
    expect(checkAgainstSchema(decisionCapabilities, S(capsSchema))).toEqual([])
    expect(checkAgainstSchema(decisionReport.selected, { $ref: '#/$defs/StrategyRun' }, S(reportSchema))).toEqual([])
  })

  it('the schema checker rejects drifted reports and unsupported methods', () => {
    const bad = structuredClone(decisionReport) as unknown as Record<string, unknown>
    bad.invented = 1
    expect(checkAgainstSchema(bad, S(reportSchema)).join(' ')).toContain('unknown field "invented"')
    const m = structuredClone(decisionReport)
    ;(m.candidates[1].strategy as unknown as { method: string }).method = 'net'
    expect(checkAgainstSchema(m, S(reportSchema)).length).toBeGreaterThan(0)
  })
})
