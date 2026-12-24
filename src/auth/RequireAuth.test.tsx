import { render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import type { User } from '@supabase/supabase-js'
import { AuthContext, type AuthState } from './auth-context'
import { RequireAuth } from './RequireAuth'

function renderWith(state: Partial<AuthState>, role?: 'admin') {
  const value: AuthState = {
    session: null,
    user: null,
    profile: null,
    aal: null,
    loading: false,
    signOut: async () => {},
    ...state,
  }
  return render(
    <AuthContext.Provider value={value}>
      <MemoryRouter initialEntries={['/secret']}>
        <Routes>
          <Route path="/" element={<p>home</p>} />
          <Route path="/sign-in" element={<p>sign in page</p>} />
          <Route path="/mfa" element={<p>mfa page</p>} />
          <Route
            path="/secret"
            element={
              <RequireAuth role={role}>
                <p>secret content</p>
              </RequireAuth>
            }
          />
        </Routes>
      </MemoryRouter>
    </AuthContext.Provider>,
  )
}

const user = { id: 'u1', email: 'a@example.com' } as User

describe('RequireAuth', () => {
  it('redirects signed-out visitors to sign-in', () => {
    renderWith({})
    expect(screen.getByText('sign in page')).toBeInTheDocument()
  })

  it('renders children for signed-in users', () => {
    renderWith({ user, profile: { id: 'u1', role: 'user', display_name: null, avatar_path: null } })
    expect(screen.getByText('secret content')).toBeInTheDocument()
  })

  it('sends non-admins home from admin routes', () => {
    renderWith(
      { user, profile: { id: 'u1', role: 'user', display_name: null, avatar_path: null } },
      'admin',
    )
    expect(screen.getByText('home')).toBeInTheDocument()
  })

  it('sends admins without two-factor to /mfa', () => {
    renderWith(
      {
        user,
        aal: 'aal1',
        profile: { id: 'u1', role: 'admin', display_name: null, avatar_path: null },
      },
      'admin',
    )
    expect(screen.getByText('mfa page')).toBeInTheDocument()
  })

  it('lets two-factor-verified admins into admin routes', () => {
    renderWith(
      {
        user,
        aal: 'aal2',
        profile: { id: 'u1', role: 'admin', display_name: null, avatar_path: null },
      },
      'admin',
    )
    expect(screen.getByText('secret content')).toBeInTheDocument()
  })
})
