'use client'

import { useEffect, useState } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import { Check, CircleAlert, LoaderCircle, LogOut, Moon, Sun, X } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card'
import { Field, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Separator } from '@/components/ui/separator'
import { Textarea } from '@/components/ui/textarea'
import { TaskReview } from '@/components/inbox/task-review'
import { TaskSuccess } from '@/components/inbox/task-success'
import { signOutFromApp } from '@/app/auth-actions'
import type { Board, TaskDraft } from '@/lib/schemas/task'

type Props = {
  initialBoards: Board[]
  initialBoardError?: string
  initialNeedsConfiguration?: boolean
  userEmail: string
}

type LoadingAction = 'ai' | 'card' | null

type CreatedCard = { title: string; boardName: string; listName: string; url: string; partialError?: string }

type ApiResponse = {
  error?: string
  task?: Omit<TaskDraft, 'boardId' | 'listId' | 'labelIds'> & { boardName: string; listName: string; labels: string[] }
  url?: string
  title?: string
  board?: string
  list?: string
  partial?: boolean
}

export function InboxApp({ initialBoards, initialBoardError, initialNeedsConfiguration = false, userEmail }: Props) {
  const [boards, setBoards] = useState(initialBoards)
  const [boardError, setBoardError] = useState(initialBoardError ?? '')
  const [needsConfiguration, setNeedsConfiguration] = useState(initialNeedsConfiguration)
  const [connected, setConnected] = useState(!initialBoardError)
  const [input, setInput] = useState('')
  const [draft, setDraft] = useState<TaskDraft | null>(null)
  const [requestKey, setRequestKey] = useState('')
  const [loading, setLoading] = useState<LoadingAction>(null)
  const [refreshingBoards, setRefreshingBoards] = useState(false)
  const [error, setError] = useState('')
  const [hiddenBoardError, setHiddenBoardError] = useState(false)
  const [created, setCreated] = useState<CreatedCard | null>(null)
  const [theme, setTheme] = useState<'light' | 'dark'>('light')

  const visibleError = error || (hiddenBoardError ? '' : boardError)
  const configured = needsConfiguration

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark')
  }, [theme])

  async function refreshBoards() {
    setRefreshingBoards(true)
    setHiddenBoardError(false)
    try {
      const response = await fetch('/api/trello/boards', { cache: 'no-store' })
      const result = await response.json() as { boards?: Board[]; error?: string }
      if (!response.ok || !result.boards) {
        setConnected(false)
        setNeedsConfiguration(response.status === 503)
        setBoardError(result.error ?? 'Não foi possível carregar os quadros do Trello.')
        return
      }
      setBoards(result.boards)
      setConnected(true)
      setNeedsConfiguration(false)
      setBoardError(result.boards.length ? '' : 'Nenhum quadro com listas abertas foi encontrado no Trello.')
    } catch {
      setConnected(false)
      setBoardError('Não foi possível conectar ao Trello. Verifique a rede e tente novamente.')
    } finally {
      setRefreshingBoards(false)
    }
  }

  async function interpret() {
    if (!input.trim() || loading || !boards.length) return
    setLoading('ai')
    setError('')
    setHiddenBoardError(false)
    try {
      const response = await fetch('/api/ai/interpret', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: input.trim() }),
      })
      const result = await response.json() as ApiResponse
      if (!response.ok || !result.task) {
        setNeedsConfiguration(response.status === 503)
        throw new Error(result.error ?? 'Não foi possível organizar a tarefa.')
      }
      const task = result.task
      const board = boards.find((entry) => entry.name === task.boardName) ?? boards[0]
      const list = board.lists.find((entry) => entry.name === task.listName) ?? board.lists[0]
      if (!list) throw new Error('O quadro selecionado não possui listas abertas. Atualize os quadros e tente novamente.')
      setDraft({
        title: task.title,
        description: task.description,
        boardId: board.id,
        listId: list.id,
        type: task.type,
        priority: task.priority,
        labelIds: board.labels.filter((label) => task.labels.includes(label.name)).map((label) => label.id),
        checklist: task.checklist,
        dueDate: task.dueDate,
      })
      setRequestKey(crypto.randomUUID())
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Ocorreu um erro inesperado. Tente novamente.')
    } finally {
      setLoading(null)
    }
  }

  async function createCard() {
    if (!draft || loading || !draft.title.trim() || !draft.boardId || !draft.listId) return
    setLoading('card')
    setError('')
    try {
      const response = await fetch('/api/trello/cards', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Idempotency-Key': requestKey || crypto.randomUUID() },
        body: JSON.stringify({ ...draft, checklist: draft.checklist.map((item) => item.trim()).filter(Boolean) }),
      })
      const result = await response.json() as ApiResponse
      if (!response.ok && !result.partial) throw new Error(result.error ?? 'Não foi possível criar o card no Trello.')
      setCreated({ title: result.title ?? draft.title, boardName: result.board ?? boards.find((board) => board.id === draft.boardId)?.name ?? '', listName: result.list ?? boards.flatMap((board) => board.lists).find((list) => list.id === draft.listId)?.name ?? '', url: result.url ?? '', partialError: result.partial ? result.error : undefined })
      setDraft(null)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Ocorreu um erro inesperado. Tente novamente.')
    } finally {
      setLoading(null)
    }
  }

  function updateDraft<K extends keyof TaskDraft>(key: K, value: TaskDraft[K]) {
    setDraft((current) => current ? { ...current, [key]: value } : current)
  }

  function startManual() {
    const board = boards[0]
    const list = board?.lists[0]
    if (!board || !list) return
    setError('')
    setDraft({ title: '', description: input.trim(), boardId: board.id, listId: list.id, type: 'Administrative', priority: 'Medium', labelIds: [], checklist: [], dueDate: null })
    setRequestKey(crypto.randomUUID())
  }

  function cancelReview() {
    setDraft(null)
    setRequestKey('')
    setError('')
  }

  function reset() {
    setInput('')
    setDraft(null)
    setCreated(null)
    setRequestKey('')
    setError('')
    setNeedsConfiguration(false)
    setHiddenBoardError(false)
  }

  function handleKeyDown(event: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
      if (event.nativeEvent.isComposing || event.keyCode === 229) return
      event.preventDefault()
      void interpret()
    }
  }

  return (
    <main className="min-h-screen bg-background text-foreground">
      <div className="mx-auto flex min-h-screen w-full max-w-3xl flex-col px-5 sm:px-8">
        <header className="flex items-center justify-between border-b border-border py-5">
          <Link href="/" className="flex shrink-0 items-center rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" aria-label="Blepi Inbox início">
            <Image src="/logo-inbox-blepi-wordmark.webp" alt="" width={501} height={96} priority className="h-6 w-auto sm:h-7 dark:hidden" />
            <Image src="/logo-inbox-blepi-wordmark-dark.webp" alt="" width={501} height={96} priority className="hidden h-6 w-auto sm:h-7 dark:block" />
          </Link>
          <div className="flex items-center gap-2 sm:gap-3">
            <Badge variant={connected ? 'secondary' : 'outline'} aria-label={connected ? 'Trello conectado' : 'Trello não conectado'} className="gap-2">
              <span aria-hidden="true" className={`size-1.5 rounded-full ${connected ? 'bg-primary' : 'bg-muted-foreground'}`} />
              <span className="hidden sm:inline">{connected ? 'Trello conectado' : 'Aguardando Trello'}</span>
              <span className="sm:hidden">Trello</span>
            </Badge>
            <span className="hidden max-w-44 truncate text-xs text-muted-foreground md:block" title={userEmail}>{userEmail}</span>
            <form action={signOutFromApp}>
              <Button type="submit" variant="ghost" size="sm" aria-label="Encerrar sessão" title="Encerrar sessão"><LogOut data-icon="inline-start" /><span className="hidden sm:inline">Sair</span></Button>
            </form>
            <Button type="button" variant="ghost" size="icon" aria-label={theme === 'dark' ? 'Ativar modo claro' : 'Ativar modo escuro'} onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}>
              {theme === 'dark' ? <Sun /> : <Moon />}
            </Button>
          </div>
        </header>

        <section className="flex flex-1 flex-col justify-center py-12 sm:py-16">
          {!created && !draft && <>
            <div className="mb-8">
              <p className="mb-3 text-sm font-medium text-muted-foreground">Seu espaço para organizar o que vem a seguir</p>
              <h1 className="text-balance text-3xl font-semibold tracking-tight sm:text-4xl">O que precisamos fazer?</h1>
              <p className="mt-3 max-w-xl text-pretty text-base leading-relaxed text-muted-foreground">Descreva uma tarefa, ideia ou pendência. A inteligência artificial organiza tudo e cria o card no Trello.</p>
            </div>

            <Card className="overflow-hidden shadow-sm">
              <CardHeader className="sr-only">
                <CardTitle>Nova tarefa</CardTitle>
                <CardDescription>Descreva o que precisa ser feito para criar uma tarefa no Trello.</CardDescription>
              </CardHeader>
              <CardContent className="p-0">
                <Field className="gap-0">
                  <FieldLabel htmlFor="task-input" className="sr-only">Descreva uma tarefa</FieldLabel>
                  <Textarea id="task-input" value={input} onChange={(event) => setInput(event.target.value.slice(0, 10000))} onKeyDown={handleKeyDown} maxLength={10000} placeholder="Ex.: Precisamos melhorar a busca de produtos do site e adicionar filtros por categoria..." className="min-h-48 resize-y border-0 bg-transparent px-5 py-5 text-base leading-relaxed shadow-none focus-visible:ring-0 sm:px-6" />
                </Field>
                <div className="flex items-center justify-between px-5 pb-3 text-xs text-muted-foreground sm:px-6">
                  <span>{input.length.toLocaleString('pt-BR')} / 10.000 caracteres</span>
                  <span className="hidden items-center gap-1 sm:flex"><kbd className="rounded border border-border bg-muted px-1.5 py-0.5 font-mono">⌘</kbd><span>+</span><kbd className="rounded border border-border bg-muted px-1.5 py-0.5 font-mono">Enter</kbd></span>
                  <span className="sr-only">Use Control ou Command mais Enter para organizar com IA.</span>
                </div>
                <Separator />
                <CardFooter className="flex-col items-stretch gap-3 bg-muted/30 sm:flex-row sm:items-center sm:justify-between">
                  <p className="text-sm text-muted-foreground">A IA prepara um rascunho para sua revisão.</p>
                  <Button type="button" onClick={() => void interpret()} disabled={!input.trim() || loading !== null || boards.length === 0} className="h-10 disabled:bg-muted disabled:text-muted-foreground disabled:opacity-100">
                    {loading === 'ai' ? <LoaderCircle className="animate-spin" /> : <Check />}
                    {loading === 'ai' ? 'Organizando…' : 'Organizar com IA'}
                  </Button>
                </CardFooter>
              </CardContent>
            </Card>

            {boards.length > 0 && <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm text-muted-foreground">Prefere preencher os campos por conta própria?</p>
              <Button type="button" variant="outline" size="sm" onClick={startManual} disabled={loading !== null} className="disabled:bg-muted disabled:text-muted-foreground disabled:opacity-100"><Check data-icon="inline-start" />Criar manualmente</Button>
            </div>}

            {visibleError && <div role="alert" className="mt-6 flex items-start gap-3 rounded-xl border border-destructive/20 bg-destructive/5 p-4 text-sm">
              <CircleAlert className="mt-0.5 shrink-0 text-destructive" aria-hidden="true" />
              <div className="min-w-0 flex-1">
                <p className="font-medium text-foreground">{visibleError}</p>
                {configured && !boardError && <p className="mt-2 leading-relaxed text-muted-foreground">Configure as credenciais de OpenRouter e Trello no ambiente do servidor. Nenhuma chave será exibida aqui.</p>}
                {boardError && <Button type="button" variant="outline" size="sm" className="mt-3 disabled:bg-muted disabled:text-muted-foreground disabled:opacity-100" disabled={refreshingBoards} onClick={() => void refreshBoards()}>{refreshingBoards ? <LoaderCircle className="animate-spin" /> : null}Tentar carregar o Trello novamente</Button>}
              </div>
              <Button type="button" variant="ghost" size="icon" aria-label="Fechar aviso" onClick={() => { setError(''); setHiddenBoardError(true) }}><X /></Button>
            </div>}

            <div className="mt-8 flex items-center gap-2 text-xs text-muted-foreground"><span className="grid size-5 place-items-center rounded-full border border-border"><Check aria-hidden="true" /></span>Você revisa tudo antes de criar o card.</div>
          </>}

          {draft && <TaskReview draft={draft} originalText={input} boards={boards} busy={loading !== null} saving={loading === 'card'} onUpdate={updateDraft} onCreate={() => void createCard()} onRegenerate={() => void interpret()} onCancel={cancelReview} />}
          {created && <TaskSuccess title={created.title} boardName={created.boardName} listName={created.listName} url={created.url} partialError={created.partialError} onNewTask={reset} />}

          {visibleError && draft && <div role="alert" className="mt-5 flex flex-wrap items-start gap-3 rounded-xl border border-destructive/20 bg-destructive/5 p-4 text-sm"><CircleAlert aria-hidden="true" className="mt-0.5 shrink-0 text-destructive" /><p className="min-w-0 flex-1">{visibleError}</p>{configured && <p className="w-full text-muted-foreground">Verifique as credenciais do servidor.</p>}<Button type="button" variant="ghost" size="icon" aria-label="Fechar aviso" onClick={() => setError('')}><X /></Button></div>}
        </section>

        <footer className="flex items-center justify-between border-t border-border py-4 text-xs text-muted-foreground">
          <span>Blepi Inbox</span><span className="flex items-center gap-1.5"><span className="size-1.5 rounded-full bg-primary" aria-hidden="true" />Sem armazenamento de tarefas</span>
        </footer>
      </div>
    </main>
  )
}
