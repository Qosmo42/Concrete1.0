import { redirect } from 'next/navigation'
import { InboxApp } from '@/components/inbox/inbox-app'
import { isAuthConfigured } from '@/lib/auth/config'
import { getSession } from '@/lib/auth/session'
import { getBoards } from '@/lib/trello/client'
import type { Board } from '@/lib/schemas/task'

export const dynamic = 'force-dynamic'

const trelloErrors: Record<string, { message: string; needsConfiguration?: boolean }> = {
  TRELLO_NOT_CONFIGURED: { message: 'Configure as credenciais do Trello no ambiente do servidor para carregar seus quadros.', needsConfiguration: true },
  TRELLO_INVALID_CREDENTIALS: { message: 'As credenciais do Trello são inválidas. Confira a chave e o token no ambiente do servidor.', needsConfiguration: true },
  TRELLO_RATE_LIMIT: { message: 'O Trello está recebendo muitas solicitações. Tente novamente em instantes.' },
  TRELLO_UNAVAILABLE: { message: 'O Trello está indisponível no momento. Tente novamente.' },
}

type InitialData = { initialBoards: Board[]; initialBoardError?: string; initialNeedsConfiguration?: boolean }

async function loadInitialData(): Promise<InitialData> {
  try {
    const boards = await getBoards()
    return { initialBoards: boards, initialBoardError: boards.length ? undefined : 'Nenhum quadro com listas abertas foi encontrado no Trello.' }
  } catch (error) {
    const code = error instanceof Error ? error.message : ''
    const details = trelloErrors[code] ?? { message: 'Não foi possível carregar os quadros do Trello.' }
    return { initialBoards: [], initialBoardError: details.message, initialNeedsConfiguration: details.needsConfiguration }
  }
}

export default async function Page() {
  if (!isAuthConfigured()) redirect('/login?setup=required')
  const session = await getSession()
  if (!session) redirect('/login')

  const data = await loadInitialData()
  return <InboxApp {...data} userEmail={session.email} />
}
