import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { DEMO_MODE, supabase } from './supabase'
import { partnerByEmail, type Partner } from '../config/partners'
import { resetStores, setActor } from './db'

type AuthCtx = {
  partner: Partner | null
  loading: boolean
  signIn: (email: string, password: string) => Promise<void>
  signUp: (email: string, password: string) => Promise<string>
  resetPassword: (email: string) => Promise<void>
  signOut: () => Promise<void>
}

const Ctx = createContext<AuthCtx | null>(null)
const DEMO_KEY = '3sure:demo-user'

const translate = (msg: string) => {
  if (/invalid login/i.test(msg)) return 'E-mail ou senha incorretos.'
  if (/email not confirmed/i.test(msg)) return 'Confirme seu e-mail pelo link que enviamos antes de entrar.'
  if (/already registered/i.test(msg)) return 'Este e-mail já tem cadastro. Use "Entrar" ou "Esqueci a senha".'
  if (/password should be/i.test(msg)) return 'A senha precisa ter pelo menos 6 caracteres.'
  if (/database error/i.test(msg)) return 'Este e-mail não tem permissão de acesso.'
  return msg
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [partner, setPartner] = useState<Partner | null>(null)
  const [loading, setLoading] = useState(true)

  const apply = (email?: string | null) => {
    const p = partnerByEmail(email) ?? null
    setPartner(p)
    if (p) setActor(p.id)
  }

  useEffect(() => {
    if (DEMO_MODE) {
      apply(localStorage.getItem(DEMO_KEY))
      setLoading(false)
      return
    }
    supabase!.auth.getSession().then(({ data }) => {
      apply(data.session?.user.email)
      setLoading(false)
    })
    const { data: sub } = supabase!.auth.onAuthStateChange((_e, session) => apply(session?.user.email))
    return () => sub.subscription.unsubscribe()
  }, [])

  const ensurePartner = (email: string) => {
    if (!partnerByEmail(email)) throw new Error('Acesso restrito aos sócios da 3Sure.')
  }

  const value: AuthCtx = {
    partner,
    loading,
    async signIn(email, password) {
      ensurePartner(email)
      if (DEMO_MODE) {
        localStorage.setItem(DEMO_KEY, email)
        apply(email)
        return
      }
      const { error } = await supabase!.auth.signInWithPassword({ email, password })
      if (error) throw new Error(translate(error.message))
    },
    async signUp(email, password) {
      ensurePartner(email)
      if (DEMO_MODE) return 'Modo demonstração: basta entrar.'
      const { data, error } = await supabase!.auth.signUp({
        email,
        password,
        options: { emailRedirectTo: window.location.origin },
      })
      if (error) throw new Error(translate(error.message))
      if (data.session) return ''
      return 'Conta criada! Confirme pelo link enviado ao seu e-mail e depois entre.'
    },
    async resetPassword(email) {
      ensurePartner(email)
      if (DEMO_MODE) return
      const { error } = await supabase!.auth.resetPasswordForEmail(email, { redirectTo: window.location.origin + '/nova-senha' })
      if (error) throw new Error(translate(error.message))
    },
    async signOut() {
      if (DEMO_MODE) localStorage.removeItem(DEMO_KEY)
      else await supabase!.auth.signOut()
      resetStores()
      setPartner(null)
    },
  }
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export const useAuth = () => {
  const c = useContext(Ctx)
  if (!c) throw new Error('useAuth fora do AuthProvider')
  return c
}
