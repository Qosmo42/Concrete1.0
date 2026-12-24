import type { Session } from '@supabase/supabase-js'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useState, type ReactNode } from 'react'
import { supabase } from '@/lib/supabase'
import { AuthContext, type Aal } from './auth-context'

/** Reads the assurance level from the access token the database will see. */
function aalFromSession(session: Session | null): Aal | null {
  if (!session) return null
  try {
    const payload = session.access_token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')
    return (JSON.parse(atob(payload)) as { aal?: Aal }).aal ?? 'aal1'
  } catch {
    return 'aal1'
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient()
  const [session, setSession] = useState<Session | null>(null)
  const [sessionLoading, setSessionLoading] = useState(true)

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session)
      setSessionLoading(false)
    })
    const { data } = supabase.auth.onAuthStateChange((event, next) => {
      setSession(next)
      // Drop every cached query on sign-in/out so one user's data never leaks to the next.
      if (event === 'SIGNED_IN' || event === 'SIGNED_OUT') queryClient.clear()
      // After 2FA, permissions change: refetch everything with the stronger session.
      if (event === 'MFA_CHALLENGE_VERIFIED') queryClient.invalidateQueries()
    })
    return () => data.subscription.unsubscribe()
  }, [queryClient])

  const userId = session?.user.id
  const profileQuery = useQuery({
    queryKey: ['profile', userId],
    enabled: !!userId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('profiles')
        .select('id, display_name, avatar_path, role')
        .eq('id', userId!)
        .single()
      if (error) throw error
      return data
    },
  })

  return (
    <AuthContext.Provider
      value={{
        session,
        user: session?.user ?? null,
        profile: profileQuery.data ?? null,
        aal: aalFromSession(session),
        loading: sessionLoading || (!!userId && profileQuery.isPending),
        signOut: async () => {
          await supabase.auth.signOut()
        },
      }}
    >
      {children}
    </AuthContext.Provider>
  )
}
