'use server'

import { headers } from 'next/headers'
import { redirect } from 'next/navigation'
import { getAuthConfig, normalizeEmail } from '@/lib/auth/config'
import { clearFailures, isThrottled, recordFailure, verifyCredentials } from '@/lib/auth/credentials'
import { clearSessionCookie, createSessionToken, setSessionCookie } from '@/lib/auth/session'

export type LoginState = {
  error?: string
  email?: string
}

const MAX_EMAIL_LENGTH = 254
// bcrypt only considers the first 72 bytes; longer input is rejected outright.
const MAX_PASSWORD_BYTES = 72

async function clientKey() {
  const list = await headers()
  const forwarded = list.get('x-forwarded-for')?.split(',')[0]?.trim()
  return `ip:${forwarded || list.get('x-real-ip') || 'unknown'}`
}

export async function signInWithPassword(_previous: LoginState, formData: FormData): Promise<LoginState> {
  const emailInput = formData.get('email')
  const passwordInput = formData.get('password')
  const email = typeof emailInput === 'string' ? emailInput.slice(0, MAX_EMAIL_LENGTH) : ''
  const password = typeof passwordInput === 'string' ? passwordInput : ''

  if (!email.trim() || !password) return { error: 'Informe seu email e sua senha.', email }

  const config = getAuthConfig()
  if (!config) return { error: 'O login ainda não está configurado no servidor.', email }

  const keys = [await clientKey(), `email:${normalizeEmail(email)}`]
  if (isThrottled(keys)) return { error: 'Muitas tentativas. Aguarde alguns minutos e tente novamente.', email }

  const admin = new TextEncoder().encode(password).length <= MAX_PASSWORD_BYTES
    ? await verifyCredentials(config, email, password)
    : null

  if (!admin) {
    recordFailure(keys)
    return { error: 'Email ou senha incorretos.', email }
  }

  clearFailures(keys)
  await setSessionCookie(await createSessionToken(admin, config))
  redirect('/')
}

export async function signOutFromApp() {
  await clearSessionCookie()
  redirect('/login')
}
