import type { Session, User } from '@supabase/supabase-js'
import { createContext, useContext } from 'react'
import type { Tables } from '@/lib/supabase'

export type Profile = Pick<Tables<'profiles'>, 'id' | 'display_name' | 'avatar_path' | 'role'>

/** Authenticator assurance level: aal2 = this session passed two-factor verification. */
export type Aal = 'aal1' | 'aal2'

export interface AuthState {
  session: Session | null
  user: User | null
  profile: Profile | null
  /** Current session's assurance level (null while signed out). */
  aal: Aal | null
  loading: boolean
  signOut: () => Promise<void>
}

export const AuthContext = createContext<AuthState | null>(null)

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>')
  return ctx
}
