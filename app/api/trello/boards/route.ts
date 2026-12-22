import { NextRequest, NextResponse } from 'next/server'
import { authorizeRequest } from '@/lib/auth/guard'
import { getBoards } from '@/lib/trello/client'

export const dynamic = 'force-dynamic'

export async function GET(request: NextRequest) {
  const denied = await authorizeRequest(request)
  if (denied) return NextResponse.json({ error: denied.error }, { status: denied.status, headers: { 'Cache-Control': 'no-store' } })
  try {
    const boards = await getBoards()
    return NextResponse.json({ boards }, { headers: { 'Cache-Control': 'no-store, private' } })
  } catch (error) {
    const message = error instanceof Error ? error.message : ''
    const status = message === 'TRELLO_NOT_CONFIGURED' ? 503 : message === 'TRELLO_INVALID_CREDENTIALS' ? 401 : 502
    const messages: Record<string, string> = { TRELLO_NOT_CONFIGURED: 'O Trello ainda não foi configurado.', TRELLO_INVALID_CREDENTIALS: 'As credenciais do Trello são inválidas.', TRELLO_RATE_LIMIT: 'O Trello está recebendo muitas solicitações. Tente novamente em instantes.', TRELLO_UNAVAILABLE: 'O Trello está indisponível no momento.' }
    return NextResponse.json({ error: messages[message] ?? 'Não foi possível carregar os quadros do Trello.' }, { status, headers: { 'Cache-Control': 'no-store' } })
  }
}
