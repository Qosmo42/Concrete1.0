import 'server-only'
import { isAuthConfigured } from '@/lib/auth/config'
import { getRequestSession } from '@/lib/auth/session'
import type { NextRequest } from 'next/server'

export type AuthorizationFailure = {
  error: string
  status: 401 | 403 | 503
}

function isSameOrigin(request: NextRequest) {
  const origin = request.headers.get('origin')
  if (!origin) return false
  try { return new URL(origin).origin === new URL(request.url).origin } catch { return false }
}

export async function authorizeRequest(request: NextRequest): Promise<AuthorizationFailure | null> {
  if (!isAuthConfigured()) return { error: 'A autenticação ainda não está configurada.', status: 503 }

  const session = await getRequestSession(request)
  if (!session) return { error: 'Autenticação necessária.', status: 401 }
  if (request.method !== 'GET' && !isSameOrigin(request)) return { error: 'Requisição de outra origem não permitida.', status: 403 }
  if (request.headers.get('sec-fetch-site') === 'cross-site') return { error: 'Requisição de outra origem não permitida.', status: 403 }

  return null
}
