import { NextRequest, NextResponse } from 'next/server'
import { isAuthConfigured } from '@/lib/auth/config'
import { getRequestSession } from '@/lib/auth/session'

const noStore = { 'Cache-Control': 'no-store' }

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl
  if (pathname === '/login' || pathname === '/api/health') return NextResponse.next()

  const isApi = pathname.startsWith('/api/')

  if (!isAuthConfigured()) {
    if (isApi) return NextResponse.json({ error: 'A autenticação ainda não está configurada.' }, { status: 503, headers: noStore })
    return NextResponse.redirect(new URL('/login?setup=required', request.nextUrl))
  }

  if (await getRequestSession(request)) return NextResponse.next()

  if (isApi) return NextResponse.json({ error: 'Autenticação necessária.' }, { status: 401, headers: noStore })
  return NextResponse.redirect(new URL('/login', request.nextUrl))
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|apple-icon.png|icon.svg|icon-dark-32x32.png|icon-light-32x32.png|icons/|logo-inbox-blepi\\.webp|manifest.webmanifest).*)'],
}
