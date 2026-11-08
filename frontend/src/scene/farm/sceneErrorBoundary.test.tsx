import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { SceneErrorBoundary } from './FarmScene'

function Boom(): never {
  throw new Error('shader failed to compile')
}

describe('SceneErrorBoundary', () => {
  it('shows a readable message (and keeps the rest of the page alive) when the 3D scene throws', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    render(
      <>
        <SceneErrorBoundary>
          <Boom />
        </SceneErrorBoundary>
        <p data-testid="rest-of-page">timeline</p>
      </>,
    )
    expect(screen.getByTestId('scene-error').textContent).toContain('shader failed to compile')
    expect(screen.getByTestId('scene-error').textContent).toContain('still show the simulation result')
    expect(screen.getByTestId('rest-of-page')).toBeTruthy()
    spy.mockRestore()
    warn.mockRestore()
  })

  it('renders its children when nothing fails', () => {
    render(
      <SceneErrorBoundary>
        <p data-testid="ok">fine</p>
      </SceneErrorBoundary>,
    )
    expect(screen.getByTestId('ok')).toBeTruthy()
    expect(screen.queryByTestId('scene-error')).toBeNull()
  })
})
