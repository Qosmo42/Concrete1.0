'use client'

import { Check, CheckCircle2, ExternalLink } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card'

type TaskSuccessProps = {
  title: string
  boardName: string
  listName: string
  url: string
  partialError?: string
  onNewTask: () => void
}

export function TaskSuccess({ title, boardName, listName, url, partialError, onNewTask }: TaskSuccessProps) {
  return (
    <Card role="region" className="mt-9 shadow-sm" aria-labelledby="success-heading">
      <CardHeader>
        <div className="flex size-11 items-center justify-center rounded-full bg-muted"><CheckCircle2 aria-hidden="true" /></div>
        <CardTitle id="success-heading" role="heading" aria-level={2} className="mt-2 text-xl font-semibold">Card criado com sucesso!</CardTitle>
        <CardDescription className="text-base font-medium text-foreground">{title}</CardDescription>
        <CardDescription>{boardName}{listName ? ` · ${listName}` : ''}</CardDescription>
      </CardHeader>
      {partialError && <CardContent><p role="alert" className="rounded-lg border border-border bg-muted/40 p-3 text-sm leading-relaxed">O card existe, mas uma etapa complementar falhou: {partialError}</p></CardContent>}
      <CardFooter className="flex-col items-stretch gap-2 sm:flex-row">
        <a href={url} target="_blank" rel="noopener noreferrer" className="inline-flex h-9 items-center justify-center gap-2 rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground outline-none transition-colors hover:bg-primary/90 focus-visible:ring-2 focus-visible:ring-ring">Abrir no Trello <ExternalLink aria-hidden="true" /></a>
        <Button type="button" variant="outline" onClick={onNewTask}><Check data-icon="inline-start" />Criar nova tarefa</Button>
      </CardFooter>
    </Card>
  )
}
