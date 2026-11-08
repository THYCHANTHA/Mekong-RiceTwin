import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import schemaJson from './simulation_result.schema.json'
import demoJson from '../fixtures/synthetic_demo_season_v1.json'
import type { JsonSchema } from './schemaCheck'

const SCHEMA = schemaJson as unknown as JsonSchema
const TS_SOURCE = readFileSync(resolve(process.cwd(), 'src/contracts/simulationResult.ts'), 'utf8')

/** interface name -> field names, read from the TypeScript source text. */
function interfaceFields(): Map<string, string[]> {
  const out = new Map<string, string[]>()
  const re = /export interface (\w+) \{([\s\S]*?)\n\}/g
  for (let m = re.exec(TS_SOURCE); m; m = re.exec(TS_SOURCE)) {
    const names = [...m[2].matchAll(/^\s{2}(\w+)\??:/gm)].map((x) => x[1])
    out.set(m[1], names)
  }
  return out
}

describe('TypeScript contract mirrors the backend schema (no drift)', () => {
  const fields = interfaceFields()
  const defs = SCHEMA.$defs ?? {}

  it('every backend model has a TypeScript interface with exactly the same field names', () => {
    const expected = new Map<string, string[]>(Object.entries(defs).map(([k, v]) => [k, Object.keys(v.properties ?? {})]))
    expected.set('SimulationResult', Object.keys(SCHEMA.properties ?? {}))
    for (const [name, props] of expected) {
      expect(fields.has(name), `missing TypeScript interface ${name}`).toBe(true)
      expect([...(fields.get(name) ?? [])].sort(), `fields of ${name}`).toEqual([...props].sort())
    }
  })

  it('there is no TypeScript interface without a backend model (nothing invented on the front end)', () => {
    const known = new Set([...Object.keys(defs), 'SimulationResult'])
    for (const name of fields.keys()) expect(known.has(name), `interface ${name} has no backend model`).toBe(true)
  })

  it('the committed fixture has exactly the schema top-level fields', () => {
    expect(Object.keys(demoJson).sort()).toEqual(Object.keys(SCHEMA.properties ?? {}).sort())
  })
})
