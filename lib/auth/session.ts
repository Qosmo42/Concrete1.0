import 'server-only'
import { SignJWT, jwtVerify } from 'jose'
import { cookies } from 'next/headers'
import type { NextRequest } from 'next/server'
import { getAuthConfig, type Admin, type AuthConfig } from '@/lib/auth/config'

export const SESSION_COOKIE = 'blepi_session'
export const SESSION_MAX_AGE = 7 * 24 * 60 * 60

const ISSUER = 'blepi-inbox'
const AUDIENCE = 'blepi-inbox:admin'
const ALGORITHM = 'HS256'

export type Session = {
  adminId: Admin['id']
  email: string
}

/**
 * Derives a fingerprint of the admin's current credentials. It is stored in the
 * token instead of anything password-related, so rotating an admin's email or
 * password hash invalidates that admin's existing sessions. The hash itself
 * never leaves the server: only an HMAC keyed with SESSION_SECRET is embedded.
 */
async function credentialFingerprint(admin: Admin, secret: Uint8Array) {
  const key = await crypto.subtle.importKey('raw', secret as BufferSource, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  const data = new TextEncoder().encode(`credential-version\u0000${admin.id}\u0000${admin.email}\u0000${admin.passwordHash}`)
  const signature = new Uint8Array(await crypto.subtle.sign('HMAC', key, data))
  return Buffer.from(signature).toString('base64url')
}

function timingSafeEqual(a: string, b: string) {
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return diff === 0
}

export async function createSessionToken(admin: Admin, config: AuthConfig) {
  return new SignJWT({ email: admin.email, cv: await credentialFingerprint(admin, config.secret) })
    .setProtectedHeader({ alg: ALGORITHM, typ: 'JWT' })
    .setSubject(admin.id)
    .setIssuer(ISSUER)
    .setAudience(AUDIENCE)
    .setIssuedAt()
    .setExpirationTime(`${SESSION_MAX_AGE}s`)
    .sign(config.secret)
}

export async function verifySessionToken(token: string | undefined): Promise<Session | null> {
  const config = getAuthConfig()
  if (!config || !token) return null

  try {
    const { payload } = await jwtVerify(token, config.secret, {
      issuer: ISSUER,
      audience: AUDIENCE,
      algorithms: [ALGORITHM],
      requiredClaims: ['sub', 'exp', 'iat', 'email', 'cv'],
    })
    const admin = config.admins.find((entry) => entry.id === payload.sub)
    if (!admin || payload.email !== admin.email || typeof payload.cv !== 'string') return null
    if (!timingSafeEqual(payload.cv, await credentialFingerprint(admin, config.secret))) return null
    return { adminId: admin.id, email: admin.email }
  } catch {
    return null
  }
}

export function sessionCookieOptions(maxAge = SESSION_MAX_AGE) {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax' as const,
    path: '/',
    maxAge,
  }
}

/** Reads the session in Server Components, Server Actions and Route Handlers. */
export async function getSession() {
  const store = await cookies()
  return verifySessionToken(store.get(SESSION_COOKIE)?.value)
}

/** Reads the session from a request (used by the proxy). */
export function getRequestSession(request: NextRequest) {
  return verifySessionToken(request.cookies.get(SESSION_COOKIE)?.value)
}

export async function setSessionCookie(token: string) {
  const store = await cookies()
  store.set(SESSION_COOKIE, token, sessionCookieOptions())
}

export async function clearSessionCookie() {
  const store = await cookies()
  store.set(SESSION_COOKIE, '', sessionCookieOptions(0))
}
