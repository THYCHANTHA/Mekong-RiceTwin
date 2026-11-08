/**
 * A small structural checker for the JSON Schema that Pydantic exports (subset: $ref, type, properties, required, additionalProperties,
 * items, prefixItems, anyOf, const, enum). It validates SHAPE only (names, types, required keys, no unknown keys); it does not
 * evaluate formats, ranges or any agricultural meaning. Unknown keys are rejected because the backend models forbid extras.
 */
export type JsonSchema = {
  $ref?: string
  type?: string | string[]
  properties?: Record<string, JsonSchema>
  required?: string[]
  additionalProperties?: boolean | JsonSchema
  items?: JsonSchema
  prefixItems?: JsonSchema[]
  anyOf?: JsonSchema[]
  const?: unknown
  enum?: unknown[]
  $defs?: Record<string, JsonSchema>
}

const MAX_ERRORS = 25

function typeOf(v: unknown): string {
  if (v === null) return 'null'
  if (Array.isArray(v)) return 'array'
  if (typeof v === 'number') return Number.isInteger(v) ? 'integer' : 'number'
  return typeof v
}

export function checkAgainstSchema(value: unknown, schema: JsonSchema, root: JsonSchema = schema): string[] {
  const errors: string[] = []
  const walk = (v: unknown, s: JsonSchema, path: string): void => {
    if (errors.length >= MAX_ERRORS) return
    if (s.$ref) {
      const name = s.$ref.replace('#/$defs/', '')
      const target = root.$defs?.[name]
      if (!target) return void errors.push(`${path}: unresolved $ref ${s.$ref}`)
      return walk(v, target, path)
    }
    if (s.anyOf) {
      const attempts = s.anyOf.map((alt) => {
        const sub: string[] = []
        const saved = errors.length
        walk(v, alt, path)
        sub.push(...errors.splice(saved))
        return sub
      })
      if (!attempts.some((a) => a.length === 0)) errors.push(`${path}: matches none of the allowed alternatives (${attempts.map((a) => a[0] ?? '').join(' | ')})`)
      return
    }
    if (s.const !== undefined && v !== s.const) return void errors.push(`${path}: expected constant ${JSON.stringify(s.const)}`)
    if (s.enum && !s.enum.includes(v)) return void errors.push(`${path}: ${JSON.stringify(v)} is not one of ${JSON.stringify(s.enum)}`)
    const t = typeOf(v)
    if (s.type) {
      const allowed = Array.isArray(s.type) ? s.type : [s.type]
      const ok = allowed.some((a) => a === t || (a === 'number' && t === 'integer'))
      if (!ok) return void errors.push(`${path}: expected ${allowed.join('|')} but found ${t}`)
    }
    if (t === 'number' && !Number.isFinite(v as number)) errors.push(`${path}: non-finite number`)
    if (t === 'array') {
      const arr = v as unknown[]
      if (s.prefixItems) {
        if (arr.length !== s.prefixItems.length) errors.push(`${path}: expected ${s.prefixItems.length} items, found ${arr.length}`)
        s.prefixItems.forEach((p, i) => walk(arr[i], p, `${path}[${i}]`))
      } else if (s.items) {
        arr.forEach((x, i) => walk(x, s.items as JsonSchema, `${path}[${i}]`))
      }
    }
    if (t === 'object') {
      const obj = v as Record<string, unknown>
      for (const k of s.required ?? []) if (!(k in obj)) errors.push(`${path}: missing required field "${k}"`)
      const props = s.properties ?? {}
      for (const [k, x] of Object.entries(obj)) {
        if (k in props) walk(x, props[k], `${path}.${k}`)
        else if (typeof s.additionalProperties === 'object') walk(x, s.additionalProperties, `${path}.${k}`)
        else if (s.properties && s.additionalProperties !== true) errors.push(`${path}: unknown field "${k}"`)
      }
    }
  }
  walk(value, schema, '$')
  return errors
}
