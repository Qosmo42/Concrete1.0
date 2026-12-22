import { NextRequest, NextResponse } from 'next/server'
import { authorizeRequest } from '@/lib/auth/guard'
import { interpretSchema } from '@/lib/schemas/task'
import { getBoards } from '@/lib/trello/client'
import { interpretTask } from '@/lib/ai/interpret'
import { AiError, aiErrorResponses } from '@/lib/ai/errors'

export const maxDuration = 60

export async function POST(request: NextRequest) {
  const denied = await authorizeRequest(request)
  if (denied) return NextResponse.json({ error: denied.error }, { status: denied.status, headers: { 'Cache-Control': 'no-store' } })
  try {
    const body = interpretSchema.safeParse(await request.json())
    if (!body.success) return NextResponse.json({ error: 'Descreva uma tarefa com até 5.000 caracteres.' }, { status: 400 })
    const boards = await getBoards()
    if (!boards.length) return NextResponse.json({ error: 'Não há quadros com listas abertas disponíveis no Trello.' }, { status: 422 })
    const task = await interpretTask(body.data.text, boards)
    const chosenBoard = boards.find((board) => board.name.toLocaleLowerCase('pt-BR') === task.boardName.toLocaleLowerCase('pt-BR')) ?? boards.find((board) => /gest[aã]o geral/i.test(board.name)) ?? boards[0]
    const chosenList = chosenBoard.lists.find((list) => list.name.toLocaleLowerCase('pt-BR') === task.listName.toLocaleLowerCase('pt-BR')) ?? chosenBoard.lists[0]
    const labels = chosenBoard.labels.filter((label) => task.labels.includes(label.name)).map((label) => label.name)
    return NextResponse.json({ task: { ...task, boardId: chosenBoard.id, boardName: chosenBoard.name, listId: chosenList.id, listName: chosenList.name, labels } }, { headers: { 'Cache-Control': 'no-store, private' } })
  } catch (error) {
    if (error instanceof AiError) {
      const { status, message } = aiErrorResponses[error.code]
      return NextResponse.json({ error: message }, { status, headers: { 'Cache-Control': 'no-store' } })
    }
    const message = error instanceof Error ? error.message : ''
    const errors: Record<string, string> = { TRELLO_NOT_CONFIGURED: 'Configure as credenciais do Trello antes de organizar tarefas.', TRELLO_INVALID_CREDENTIALS: 'As credenciais do Trello são inválidas.', TRELLO_RATE_LIMIT: 'O Trello está recebendo muitas solicitações. Tente novamente em instantes.', TRELLO_UNAVAILABLE: 'O Trello está indisponível no momento.' }
    const status = message === 'TRELLO_NOT_CONFIGURED' ? 503 : 502
    return NextResponse.json({ error: errors[message] ?? 'Não foi possível organizar a tarefa. Tente novamente ou continue manualmente.' }, { status, headers: { 'Cache-Control': 'no-store' } })
  }
}
