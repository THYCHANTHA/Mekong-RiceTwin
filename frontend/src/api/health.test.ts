import { describe, expect, it, vi } from 'vitest'
import { fetchHealth, parseHealth } from './health'

describe('parseHealth', () => {
  it('accepts the exact contract', () => {
    expect(parseHealth({ status: 'ok', service: 'mekong-rice-twin-api' })).toEqual({
      status: 'ok',
      service: 'mekong-rice-twin-api',
    })
  })
  it.each([[null], ['ok'], [{}], [{ status: 'degraded', service: 'x' }], [{ status: 'ok' }], [{ status: 'ok', service: '' }]])(
    'rejects invalid payload %j',
    (bad) => {
      expect(() => parseHealth(bad)).toThrow()
    },
  )
})

describe('fetchHealth', () => {
  it('requests /api/health and parses the body', async () => {
    const f = vi
      .fn()
      .mockResolvedValue(new Response(JSON.stringify({ status: 'ok', service: 'mekong-rice-twin-api' }), { status: 200 }))
    await expect(fetchHealth(f as unknown as typeof fetch)).resolves.toMatchObject({ service: 'mekong-rice-twin-api' })
    expect(f).toHaveBeenCalledWith('/api/health')
  })
  it('throws on HTTP error', async () => {
    const f = vi.fn().mockResolvedValue(new Response('nope', { status: 503 }))
    await expect(fetchHealth(f as unknown as typeof fetch)).rejects.toThrow('HTTP 503')
  })
})
