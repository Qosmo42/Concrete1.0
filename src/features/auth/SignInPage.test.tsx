import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import { AuthContext, type AuthState } from '@/auth/auth-context'
import { SignInPage } from './SignInPage'

const signedOut: AuthState = {
  session: null,
  user: null,
  profile: null,
  aal: null,
  loading: false,
  signOut: async () => {},
}

describe('SignInPage', () => {
  it('renders the form and switches to sign-up', async () => {
    render(
      <AuthContext.Provider value={signedOut}>
        <MemoryRouter>
          <SignInPage />
        </MemoryRouter>
      </AuthContext.Provider>,
    )
    expect(screen.getByRole('heading', { name: 'Sign in' })).toBeInTheDocument()
    expect(screen.getByLabelText(/Email/)).toBeInTheDocument()
    expect(screen.getByLabelText(/Password/)).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: /Need an account/ }))
    expect(screen.getByRole('heading', { name: 'Create account' })).toBeInTheDocument()
  })
})
