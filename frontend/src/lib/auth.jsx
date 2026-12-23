import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { forgetPushOnLogout } from './push'
import { resetNotifications } from './notifications'
import { clearSavedContent } from './pwa'
import { api } from './api'

const AuthContext = createContext(null)

export function AuthProvider({ children }) {
  // undefined = still loading, null = guest
  const [state, setState] = useState({ user: undefined, permissions: [], modulesOff: [] })

  const apply = useCallback((me) => setState(me?.authenticated ? { user: me.user, permissions: me.permissions, modulesOff: me.modules_off || [] } : { user: null, permissions: [], modulesOff: [] }), [])
  const refresh = useCallback(() => api.get('/api/auth/me').then(apply).catch(() => apply(null)), [apply])
  useEffect(() => { refresh() }, [refresh])
  const [expired, setExpired] = useState(false)
  useEffect(() => {
    const onExpired = () => { setExpired(true); apply(null) }
    window.addEventListener('svt:session-expired', onExpired)
    return () => window.removeEventListener('svt:session-expired', onExpired)
  }, [apply])

  const value = useMemo(() => ({
    user: state.user,
    loading: state.user === undefined,
    permissions: state.permissions,
    // v10.2: modules switched off by the administration for this role (the server enforces it too).
    modulesOff: state.modulesOff,
    can: (perm) => state.permissions.includes(perm),
    isStaff: state.permissions.includes('content.manage_own'),
    // Professors edit their own items; admins edit everything (the server enforces the same rule).
    canEdit: (item) => state.permissions.includes('content.manage_all') ||
      (state.permissions.includes('content.manage_own') && (item?.origin === 'ai_draft' || (!!state.user && item?.created_by_id === state.user.id))),
    sessionExpired: expired,
    // Returns { mfa: true } when a second step (2FA code) is needed.
    login: async (username, password, remember = false) => {
      const me = await api.post('/api/auth/login', { username, password, remember })
      if (me.mfa_required) return { mfa: true }
      setExpired(false); apply(me); return { mfa: false }
    },
    loginMfa: async (code) => { const me = await api.post('/api/auth/2fa/login', { code }); setExpired(false); apply(me) },
    register: async (data) => apply(await api.post('/api/auth/register', data)),
    setMe: apply,
    logout: async () => {
      await forgetPushOnLogout(); await api.post('/api/auth/logout').catch(() => {}); await clearSavedContent()
      resetNotifications(); apply(null)
    },
    refresh,
  }), [state, apply, refresh, expired])

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth() {
  return useContext(AuthContext)
}
