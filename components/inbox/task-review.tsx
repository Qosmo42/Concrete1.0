'use client'

import { ArrowRight, LayoutDashboard, LoaderCircle, Plus, RefreshCw, Send, Trash2 } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardAction, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
import { Field, FieldDescription, FieldGroup, FieldLabel, FieldLegend, FieldSet } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { type Board, type TaskDraft } from '@/lib/schemas/task'

const taskTypes = [
  { value: 'Feature', label: 'Funcionalidade' }, { value: 'Bug', label: 'Bug' },
  { value: 'Improvement', label: 'Melhoria' }, { value: 'Marketing', label: 'Marketing' },
  { value: 'Commercial', label: 'Comercial' }, { value: 'Finance', label: 'Financeiro' },
  { value: 'Infrastructure', label: 'Infraestrutura' }, { value: 'Research', label: 'Pesquisa' },
  { value: 'Idea', label: 'Ideia' }, { value: 'Administrative', label: 'Administrativo' },
] as const

const priorities = [
  { value: 'Urgent', label: 'Urgente' }, { value: 'High', label: 'Alta' },
  { value: 'Medium', label: 'Média' }, { value: 'Low', label: 'Baixa' },
] as const

// Trello label colors: base name plus optional _light/_dark shade.
const labelColors: Record<string, { name: string; hex: string }> = {
  green: { name: 'Verde', hex: '#4bce97' }, yellow: { name: 'Amarelo', hex: '#f5cd47' },
  orange: { name: 'Laranja', hex: '#fea362' }, red: { name: 'Vermelho', hex: '#f87168' },
  purple: { name: 'Roxo', hex: '#9f8fef' }, blue: { name: 'Azul', hex: '#579dff' },
  sky: { name: 'Azul-celeste', hex: '#6cc3e0' }, lime: { name: 'Verde-limão', hex: '#94c748' },
  pink: { name: 'Rosa', hex: '#e774bb' }, black: { name: 'Preto', hex: '#8590a2' },
}
const shades: Record<string, { name: string; amount: number }> = { light: { name: 'claro', amount: 0.45 }, dark: { name: 'escuro', amount: -0.35 } }

function mix(hex: string, amount: number) {
  const channels = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))
  const target = amount > 0 ? 255 : 0
  return `#${channels.map((c) => Math.round(c + (target - c) * Math.abs(amount)).toString(16).padStart(2, '0')).join('')}`
}

function describeLabel(label: Board['labels'][number]) {
  const [base, shade] = (label.color ?? '').split('_')
  const color = labelColors[base]
  const tone = shade ? shades[shade] : undefined
  const colorName = color ? `${color.name}${tone ? ` ${tone.name}` : ''}` : 'Sem cor'
  const hex = color ? (tone ? mix(color.hex, tone.amount) : color.hex) : undefined
  return { text: label.name.trim() || colorName, unnamed: !label.name.trim(), colorName, hex }
}

type DraftUpdater = <K extends keyof TaskDraft>(key: K, value: TaskDraft[K]) => void

type TaskReviewProps = {
  draft: TaskDraft
  originalText: string
  boards: Board[]
  busy: boolean
  saving: boolean
  onUpdate: DraftUpdater
  onCreate: () => void
  onRegenerate: () => void
  onCancel: () => void
}

export function TaskReview({ draft, originalText, boards, busy, saving, onUpdate, onCreate, onRegenerate, onCancel }: TaskReviewProps) {
  const selectedBoard = boards.find((board) => board.id === draft.boardId)
  const hasEmptyChecklistItem = draft.checklist.some((item) => !item.trim())

  return (
    <Card role="region" className="mt-8 shadow-sm" aria-labelledby="preview-heading">
      <CardHeader className="grid grid-cols-[1fr_auto] border-b border-border pb-4">
        <div>
          <CardTitle id="preview-heading" role="heading" aria-level={2} className="text-lg font-semibold">Revise antes de criar</CardTitle>
          <CardDescription className="mt-1 leading-relaxed">A IA preparou um rascunho. Nada será enviado sem sua confirmação.</CardDescription>
        </div>
        <CardAction><Badge variant="secondary"><LayoutDashboard data-icon="inline-start" />Prévia do card</Badge></CardAction>
      </CardHeader>

      <CardContent className="pt-5">
        <details className="mb-5 rounded-lg bg-muted/50 p-4">
          <summary className="cursor-pointer text-sm font-medium">Ver texto original</summary>
          <p className="mt-3 whitespace-pre-wrap text-sm leading-relaxed text-muted-foreground">{originalText}</p>
        </details>

        <FieldGroup className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field className="sm:col-span-2">
            <FieldLabel htmlFor="task-title">Título</FieldLabel>
            <Input id="task-title" value={draft.title} onChange={(event) => onUpdate('title', event.target.value)} maxLength={200} required />
          </Field>

          <Field className="sm:col-span-2">
            <FieldLabel htmlFor="task-description">Descrição</FieldLabel>
            <Textarea id="task-description" value={draft.description} onChange={(event) => onUpdate('description', event.target.value)} maxLength={10000} className="min-h-28 leading-relaxed" />
          </Field>

          <Field>
            <FieldLabel>Quadro</FieldLabel>
            <Select value={draft.boardId} onValueChange={(value) => {
              if (typeof value !== 'string') return
              const board = boards.find((entry) => entry.id === value)
              onUpdate('boardId', value)
              onUpdate('listId', board?.lists[0]?.id ?? '')
              onUpdate('labelIds', [])
            }}>
              <SelectTrigger aria-label="Quadro"><SelectValue placeholder="Selecione um quadro" /></SelectTrigger>
              <SelectContent><SelectGroup><SelectLabel>Quadros disponíveis</SelectLabel>{boards.map((board) => <SelectItem key={board.id} value={board.id}>{board.name}</SelectItem>)}</SelectGroup></SelectContent>
            </Select>
          </Field>

          <Field>
            <FieldLabel>Lista</FieldLabel>
            <Select value={draft.listId} onValueChange={(value) => { if (typeof value === 'string') onUpdate('listId', value) }}>
              <SelectTrigger aria-label="Lista"><SelectValue placeholder="Selecione uma lista" /></SelectTrigger>
              <SelectContent><SelectGroup><SelectLabel>Listas abertas</SelectLabel>{(selectedBoard?.lists ?? []).map((list) => <SelectItem key={list.id} value={list.id}>{list.name}</SelectItem>)}</SelectGroup></SelectContent>
            </Select>
          </Field>

          <Field>
            <FieldLabel>Tipo</FieldLabel>
            <Select value={draft.type} onValueChange={(value) => { if (typeof value === 'string') onUpdate('type', value as TaskDraft['type']) }}>
              <SelectTrigger aria-label="Tipo da tarefa"><SelectValue /></SelectTrigger>
              <SelectContent><SelectGroup><SelectLabel>Tipos de tarefa</SelectLabel>{taskTypes.map((type) => <SelectItem key={type.value} value={type.value}>{type.label}</SelectItem>)}</SelectGroup></SelectContent>
            </Select>
          </Field>

          <Field>
            <FieldLabel>Prioridade</FieldLabel>
            <Select value={draft.priority} onValueChange={(value) => { if (typeof value === 'string') onUpdate('priority', value as TaskDraft['priority']) }}>
              <SelectTrigger aria-label="Prioridade"><SelectValue /></SelectTrigger>
              <SelectContent><SelectGroup><SelectLabel>Prioridades</SelectLabel>{priorities.map((priority) => <SelectItem key={priority.value} value={priority.value}>{priority.label}</SelectItem>)}</SelectGroup></SelectContent>
            </Select>
          </Field>

          <FieldSet className="sm:col-span-2">
            <FieldLegend variant="label">Etiquetas <span className="font-normal text-muted-foreground">(opcional)</span></FieldLegend>
            {selectedBoard?.labels.length ? <FieldGroup className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {selectedBoard.labels.map((label, index) => {
                const id = `label-${index}`
                const info = describeLabel(label)
                return <Field key={label.id} orientation="horizontal" className="items-center">
                  <Checkbox id={id} checked={draft.labelIds.includes(label.id)} disabled={!draft.labelIds.includes(label.id) && draft.labelIds.length >= 20} aria-label={info.unnamed ? `Etiqueta ${info.colorName}` : `Etiqueta ${info.text} (${info.colorName})`} onCheckedChange={(checked) => onUpdate('labelIds', checked ? [...draft.labelIds, label.id] : draft.labelIds.filter((id) => id !== label.id))} />
                  <FieldLabel htmlFor={id} className="font-normal">
                    <span aria-hidden="true" className={`h-3 w-6 shrink-0 rounded-sm ${info.hex ? '' : 'border border-dashed border-border'}`} style={info.hex ? { backgroundColor: info.hex } : undefined} />
                    <span className={info.unnamed ? 'text-muted-foreground' : undefined}>{info.text}</span>
                  </FieldLabel>
                </Field>
              })}
            </FieldGroup> : <FieldDescription>Este quadro não tem etiquetas disponíveis.</FieldDescription>}
          </FieldSet>

          <FieldSet className="sm:col-span-2">
            <FieldLegend variant="label">Checklist <span className="font-normal text-muted-foreground">(opcional)</span></FieldLegend>
            <FieldGroup className="gap-2">
              {draft.checklist.map((item, index) => <Field key={`${index}-${item}`} orientation="horizontal" className="items-center">
                <Input aria-label={`Item ${index + 1} do checklist`} value={item} onChange={(event) => onUpdate('checklist', draft.checklist.map((entry, itemIndex) => itemIndex === index ? event.target.value : entry))} maxLength={500} />
                <Button type="button" variant="ghost" size="icon" aria-label={`Remover item ${index + 1}`} onClick={() => onUpdate('checklist', draft.checklist.filter((_, itemIndex) => itemIndex !== index))}><Trash2 /></Button>
              </Field>)}
            </FieldGroup>
            <Button type="button" variant="outline" className="mt-3 w-fit disabled:bg-muted disabled:text-muted-foreground disabled:opacity-100" disabled={draft.checklist.length >= 30} onClick={() => onUpdate('checklist', [...draft.checklist, ''])}><Plus data-icon="inline-start" />Adicionar item</Button>
          </FieldSet>

          <Field className="sm:col-span-2">
            <FieldLabel htmlFor="task-due-date">Prazo</FieldLabel>
            <FieldDescription>Preencha somente se a tarefa tiver um prazo definido.</FieldDescription>
            <Input id="task-due-date" type="date" value={draft.dueDate ?? ''} onChange={(event) => onUpdate('dueDate', event.target.value || null)} className="w-fit" />
          </Field>
        </FieldGroup>
      </CardContent>

      <CardFooter className="flex-col items-stretch gap-3 border-t border-border bg-muted/30 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="ghost" onClick={onCancel}>Cancelar</Button>
          <Button type="button" variant="outline" disabled={busy} className="disabled:bg-muted disabled:text-muted-foreground disabled:opacity-100" onClick={onRegenerate}><RefreshCw data-icon="inline-start" />Gerar novamente</Button>
        </div>
        <Button type="button" onClick={onCreate} disabled={!draft.title.trim() || !draft.boardId || !draft.listId || hasEmptyChecklistItem || busy} className="h-10 disabled:bg-muted disabled:text-muted-foreground disabled:opacity-100">
          {saving ? <LoaderCircle className="animate-spin" /> : <Send />}{saving ? 'Criando card…' : 'Criar card no Trello'}<ArrowRight data-icon="inline-end" />
        </Button>
      </CardFooter>
    </Card>
  )
}
