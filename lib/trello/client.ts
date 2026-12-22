import 'server-only'
import type { Board } from '@/lib/schemas/task'

const BASE_URL = 'https://api.trello.com/1'

function credentials() {
  const key = process.env.TRELLO_API_KEY
  const token = process.env.TRELLO_API_TOKEN
  if (!key || !token) throw new Error('TRELLO_NOT_CONFIGURED')
  return { key, token }
}

async function trello<T>(path: string, init?: RequestInit): Promise<T> {
  const { key, token } = credentials()
  const url = new URL(`${BASE_URL}${path}`)
  url.searchParams.set('key', key)
  url.searchParams.set('token', token)
  const response = await fetch(url, { ...init, cache: 'no-store', headers: { Accept: 'application/json', ...init?.headers } })
  if (!response.ok) {
    if (response.status === 401 || response.status === 403) throw new Error('TRELLO_INVALID_CREDENTIALS')
    throw new Error(response.status === 429 ? 'TRELLO_RATE_LIMIT' : 'TRELLO_UNAVAILABLE')
  }
  return response.json() as Promise<T>
}

type RawBoard = { id: string; name: string; url: string; closed: boolean }
type RawList = { id: string; name: string; closed: boolean }
type RawLabel = { id: string; name: string; color: string | null }

export async function getBoards(): Promise<Board[]> {
  const workspaceId = process.env.TRELLO_WORKSPACE_ID
  const path = workspaceId ? `/organizations/${encodeURIComponent(workspaceId)}/boards` : '/members/me/boards'
  const boards = await trello<RawBoard[]>(`${path}?fields=id,name,url,closed&filter=open`)
  const openBoards = boards.filter((board) => !board.closed)
  return Promise.all(openBoards.map(async (board) => {
    const [lists, labels] = await Promise.all([
      trello<RawList[]>(`/boards/${encodeURIComponent(board.id)}/lists?filter=open&fields=id,name,closed`),
      trello<RawLabel[]>(`/boards/${encodeURIComponent(board.id)}/labels?limit=1000&fields=id,name,color`),
    ])
    return { ...board, lists: lists.filter((list) => !list.closed).map(({ id, name }) => ({ id, name })), labels: labels.map(({ id, name, color }) => ({ id, name, color })) }
  })).then((result) => result.filter((board) => board.lists.length > 0))
}

export async function createTrelloCard(input: { title: string; description: string; listId: string; dueDate: string | null }) {
  const params = new URLSearchParams({ idList: input.listId, name: input.title, desc: input.description })
  if (input.dueDate) params.set('due', new Date(`${input.dueDate}T23:59:00.000Z`).toISOString())
  return trello<{ id: string; url: string }>('/cards', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: params })
}

export async function addLabels(cardId: string, labelIds: string[]) {
  for (const id of labelIds) await trello(`/cards/${encodeURIComponent(cardId)}/idLabels`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ value: id }) })
}

export async function addChecklist(cardId: string, items: string[]) {
  const checklist = await trello<{ id: string }>(`/cards/${encodeURIComponent(cardId)}/checklists`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ name: 'Próximos passos' }) })
  for (const name of items) await trello(`/checklists/${encodeURIComponent(checklist.id)}/checkItems`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ name }) })
}
