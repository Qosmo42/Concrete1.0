import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { SetupScreen } from './SetupScreen'

describe('SetupScreen', () => {
  it('explains how to connect a backend when settings are missing', () => {
    render(<SetupScreen problem={{ ok: false, kind: 'missing', message: 'Missing' }} />)
    expect(screen.getByText('No backend connected yet')).toBeInTheDocument()
    expect(screen.getByText(/npm run db:start/)).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Your app starts here.' })).toBeInTheDocument()
  })

  it('refuses loudly when a secret key is configured', () => {
    render(<SetupScreen problem={{ ok: false, kind: 'secret', message: 'SECRET key' }} />)
    expect(screen.getByText(/Refusing to start/)).toBeInTheDocument()
  })
})
