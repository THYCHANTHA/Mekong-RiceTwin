import { render, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { HealthIndicator } from './HealthIndicator'

describe('HealthIndicator', () => {
  it('shows ok state with the service name', async () => {
    const f = vi
      .fn()
      .mockResolvedValue(new Response(JSON.stringify({ status: 'ok', service: 'mekong-rice-twin-api' }), { status: 200 }))
    render(<HealthIndicator fetchImpl={f as unknown as typeof fetch} />)
    await waitFor(() => expect(screen.getByTestId('health-indicator').dataset.state).toBe('ok'))
    expect(screen.getByTestId('health-indicator').textContent).toContain('mekong-rice-twin-api')
  })
  it('shows an error state when the API is unreachable (no fake success)', async () => {
    const f = vi.fn().mockRejectedValue(new Error('connection refused'))
    render(<HealthIndicator fetchImpl={f as unknown as typeof fetch} />)
    await waitFor(() => expect(screen.getByTestId('health-indicator').dataset.state).toBe('error'))
    expect(screen.getByTestId('health-indicator').textContent).toContain('connection refused')
  })
})
