import { createHash } from 'node:crypto'
import { NextRequest, NextResponse } from 'next/server'
import { authorizeRequest } from '@/lib/auth/guard'
import { createCardSchema } from '@/lib/schemas/task'
import { addChecklist, addLabels, createTrelloCard, getBoards } from '@/lib/trello/client'

export const runtime = 'nodejs'

const resultHeaders = { 'Cache-Control': 'no-store' }
const idempotency = new Map<string, { createdAt: number; fingerprint: string; operation: Promise<Outcome>; settled: boolean }>()
type Outcome = { status: number; body: { id?: string; url?: string; partial?: boolean; error?: string } }

export async function POST(request: NextRequest) {
  const denied = await authorizeRequest(request)
  if (denied) return NextResponse.json({ error: denied.error }, { status: denied.status, headers: resultHeaders })

  const contentLength = Number(request.headers.get('content-length') ?? 0)
  if (Number.isFinite(contentLength) && contentLength > 64_000) {
    return NextResponse.json({ error: 'A solicitação excede o tamanho permitido.' }, { status: 413, headers: resultHeaders })
  }

  const key = request.headers.get('idempotency-key')
  if (!key || !/^[A-Za-z0-9_-]{16,100}$/.test(key)) {
    return NextResponse.json({ error: 'Não foi possível validar a solicitação. Tente novamente.' }, { status: 400, headers: resultHeaders })
  }

  try {
    const parsed = createCardSchema.safeParse(await request.json())
    if (!parsed.success) return NextResponse.json({ error: 'Revise os campos da tarefa e tente novamente.' }, { status: 400, headers: resultHeaders })
    const input = parsed.data
    const fingerprint = createHash('sha256').update(JSON.stringify(input)).digest('hex')
    const now = Date.now()

    for (const [entry, cached] of idempotency) {
      if (cached.settled && now - cached.createdAt > 86_400_000) idempotency.delete(entry)
    }

    const prior = idempotency.get(key)
    if (prior && prior.fingerprint !== fingerprint) {
      return NextResponse.json({ error: 'Esta solicitação já foi usada para outro conteúdo. Inicie uma nova tarefa.' }, { status: 409, headers: resultHeaders })
    }
    if (prior) {
      const result = await prior.operation
      return NextResponse.json(result.body, { status: result.status, headers: resultHeaders })
    }
    if (idempotency.size >= 5_000) {
      return NextResponse.json({ error: 'Muitas criações estão em andamento. Tente novamente em instantes.' }, { status: 503, headers: resultHeaders })
    }

    const operation = (async (): Promise<Outcome> => {
      const boards = await getBoards()
      const board = boards.find((entry) => entry.id === input.boardId)
      const list = board?.lists.find((entry) => entry.id === input.listId)
      if (!board || !list) {
        return { status: 422, body: { error: 'O quadro ou a lista selecionada não estão disponíveis. Atualize a página e selecione um destino válido.' } }
      }
      if (new Set(input.labelIds).size !== input.labelIds.length || input.labelIds.some((id) => !board.labels.some((label) => label.id === id))) {
        return { status: 422, body: { error: 'Uma ou mais etiquetas não pertencem ao quadro selecionado.' } }
      }

      const metadata = [`Tipo: ${input.type}`, `Prioridade: ${input.priority}`].join(String.fromCharCode(10))
      const description = input.description.trim()
        ? [input.description.trim(), metadata].join(String.fromCharCode(10, 10))
        : metadata
      const card = await createTrelloCard({ title: input.title, description, listId: list.id, dueDate: input.dueDate })
      try {
        if (input.labelIds.length) await addLabels(card.id, input.labelIds)
        if (input.checklist.length) await addChecklist(card.id, input.checklist)
        return { status: 200, body: { url: card.url, id: card.id } }
      } catch {
        return { status: 502, body: { partial: true, error: 'O card foi criado, mas não foi possível adicionar todas as etiquetas ou itens do checklist.', url: card.url, id: card.id } }
      }
    })()
    const cached = { createdAt: now, fingerprint, operation, settled: false }
    idempotency.set(key, cached)

    try {
      const result = await operation
      cached.settled = true
      return NextResponse.json(result.body, { status: result.status, headers: resultHeaders })
    } catch (error) {
      if (idempotency.get(key) === cached) idempotency.delete(key)
      throw error
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : ''
    const messages: Record<string, string> = {
      TRELLO_NOT_CONFIGURED: 'O Trello ainda não foi configurado.',
      TRELLO_INVALID_CREDENTIALS: 'As credenciais do Trello são inválidas.',
      TRELLO_RATE_LIMIT: 'O Trello está recebendo muitas solicitações. Tente novamente em instantes.',
      TRELLO_UNAVAILABLE: 'O Trello está indisponível no momento.',
    }
    const status = message === 'TRELLO_NOT_CONFIGURED' ? 503 : message === 'TRELLO_INVALID_CREDENTIALS' ? 401 : 502
    return NextResponse.json({ error: messages[message] ?? 'Não foi possível criar o card no Trello.' }, { status, headers: resultHeaders })
  }
}
