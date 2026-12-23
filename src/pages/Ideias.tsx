import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Bell, CalendarPlus, Lightbulb, Pin, PinOff, Plus, ThumbsUp, Trash2 } from 'lucide-react'
import { PageHead } from '../components/Layout'
import { Avatar, Empty, Field, Modal, useForm, useRun } from '../components/ui'
import { insert, remove, update, useTable } from '../lib/db'
import { fmtDate, relDay, timeAgo, today } from '../lib/format'
import { IDEA_CATEGORIES, IDEA_STATUS, ideaCatLabel } from '../lib/options'
import { PARTNERS } from '../config/partners'
import { useAuth } from '../lib/auth'
import type { Idea, IdeaStatus } from '../lib/types'

const statusCls: Record<IdeaStatus, string> = { nova: 'gold', avaliando: 'info', aprovada: 'ok', feita: 'ok', arquivada: '' }

export function Ideias() {
  const { rows, loaded } = useTable('ideas')
  const { partner } = useAuth()
  const run = useRun()
  const [params, setParams] = useSearchParams()
  const [filter, setFilter] = useState<'abertas' | IdeaStatus | 'todas'>('abertas')
  const [cat, setCat] = useState('')
  const [editing, setEditing] = useState<Idea | 'new' | null>(null)

  useEffect(() => {
    const id = params.get('id')
    if (id && rows.length) {
      const c = rows.find((r) => r.id === id)
      if (c) setEditing(c)
      setParams({}, { replace: true })
    }
  }, [params, rows, setParams])

  const list = useMemo(
    () =>
      rows
        .filter((i) =>
          filter === 'todas' ? true : filter === 'abertas' ? !['feita', 'arquivada'].includes(i.status) : i.status === filter,
        )
        .filter((i) => !cat || i.category === cat)
        .sort((a, b) => Number(b.pinned) - Number(a.pinned) || (b.votes?.length ?? 0) - (a.votes?.length ?? 0) || b.created_at.localeCompare(a.created_at)),
    [rows, filter, cat],
  )

  const vote = (i: Idea) => {
    if (!partner) return
    const votes = i.votes?.includes(partner.id) ? i.votes.filter((x) => x !== partner.id) : [...(i.votes ?? []), partner.id]
    run(() => update('ideas', i.id, { votes }, ''))
  }

  const toTask = (i: Idea) =>
    run(
      () =>
        insert('tasks', {
          title: `Ideia: ${i.title}`,
          description: i.description,
          due_date: i.remind_on ?? today(),
          due_time: null,
          assignee: 'todos',
          priority: 'media',
          category: 'Outro',
          done: false,
          done_at: null,
        }),
      'Tarefa criada na agenda',
    )

  return (
    <>
      <PageHead
        title="Mural de ideias"
        sub="Anote toda ideia — votem, fixem as melhores e definam uma data para serem lembrados."
        actions={
          <button className="btn primary" onClick={() => setEditing('new')}>
            <Plus size={17} /> Nova ideia
          </button>
        }
      />
      <div className="toolbar">
        <div className="seg">
          {[{ id: 'abertas', label: 'Em aberto' }, ...IDEA_STATUS, { id: 'todas', label: 'Todas' }].map((s) => (
            <button key={s.id} className={filter === s.id ? 'on' : ''} onClick={() => setFilter(s.id as typeof filter)}>
              {s.label}
            </button>
          ))}
        </div>
        <select className="input" style={{ width: 'auto' }} value={cat} onChange={(e) => setCat(e.target.value)}>
          <option value="">Todas as categorias</option>
          {IDEA_CATEGORIES.map((c) => (
            <option key={c.id} value={c.id}>
              {c.label}
            </option>
          ))}
        </select>
      </div>

      {loaded && list.length === 0 ? (
        <div className="card">
          <Empty
            icon={<Lightbulb size={34} />}
            title="Nenhuma ideia por aqui"
            text="Toda grande solução começa com uma ideia anotada."
            action={
              <button className="btn primary" onClick={() => setEditing('new')}>
                <Plus size={16} /> Nova ideia
              </button>
            }
          />
        </div>
      ) : (
        <div className="board">
          {list.map((i) => {
            const st = IDEA_STATUS.find((s) => s.id === i.status)
            const mine = partner && i.votes?.includes(partner.id)
            return (
              <div key={i.id} className={`idea${i.pinned ? ' pinned' : ''}`}>
                <div className="row">
                  <span className={`badge ${statusCls[i.status]}`}>{st?.label}</span>
                  <span className="badge">{ideaCatLabel(i.category)}</span>
                  <span className="spacer" />
                  <button className="btn icon ghost sm" title={i.pinned ? 'Desafixar' : 'Fixar no topo'} onClick={() => run(() => update('ideas', i.id, { pinned: !i.pinned }, ''))}>
                    {i.pinned ? <PinOff size={15} /> : <Pin size={15} />}
                  </button>
                </div>
                <h3 className="clickable" onClick={() => setEditing(i)}>
                  {i.title}
                </h3>
                {i.description && <p>{i.description}</p>}
                {i.remind_on && i.status !== 'feita' && (
                  <div className={`badge ${i.remind_on <= today() ? 'warn' : 'gold'}`} style={{ marginBottom: 12 }}>
                    <Bell size={12} /> Lembrar: {relDay(i.remind_on)}{relDay(i.remind_on) !== fmtDate(i.remind_on) ? ` (${fmtDate(i.remind_on)})` : ''}
                  </div>
                )}
                <div className="row">
                  <button className={`vote${mine ? ' on' : ''}`} onClick={() => vote(i)} title="Votar">
                    <ThumbsUp size={14} /> {i.votes?.length ?? 0}
                  </button>
                  <span className="avatars">
                    {(i.votes ?? []).map((v) => (
                      <Avatar key={v} id={v} sm />
                    ))}
                  </span>
                  <span className="spacer" />
                  <button className="btn icon ghost sm" title="Transformar em tarefa na agenda" onClick={() => toTask(i)}>
                    <CalendarPlus size={15} />
                  </button>
                  <span className="small muted" title={new Date(i.created_at).toLocaleString('pt-BR')}>
                    {PARTNERS.find((p) => p.id === i.created_by)?.short ?? ''} · {timeAgo(i.created_at)}
                  </span>
                </div>
              </div>
            )
          })}
        </div>
      )}
      {editing && <IdeaForm idea={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
    </>
  )
}

function IdeaForm({ idea, onClose }: { idea: Idea | null; onClose: () => void }) {
  const run = useRun()
  const { partner } = useAuth()
  const { v, bind, set } = useForm<Partial<Idea>>(
    idea ?? { title: '', description: '', category: 'produto', status: 'nova', pinned: false, votes: partner ? [partner.id] : [], remind_on: null },
  )
  const save = async () => {
    if (!v.title?.trim()) return
    const payload = { ...v, remind_on: v.remind_on || null }
    if (await run(() => (idea ? update('ideas', idea.id, payload) : insert('ideas', payload)), idea ? 'Ideia atualizada' : 'Ideia anotada!')) onClose()
  }
  return (
    <Modal
      title={idea ? 'Editar ideia' : 'Nova ideia'}
      onClose={onClose}
      footer={
        <>
          {idea && (
            <button
              className="btn danger"
              style={{ marginRight: 'auto' }}
              onClick={async () => {
                if (confirm('Excluir esta ideia?') && (await run(() => remove('ideas', idea.id), 'Ideia excluída'))) onClose()
              }}
            >
              <Trash2 size={16} /> Excluir
            </button>
          )}
          <button className="btn" onClick={onClose}>
            Cancelar
          </button>
          <button className="btn primary" onClick={save} disabled={!v.title?.trim()}>
            Salvar
          </button>
        </>
      }
    >
      <div className="form">
        <Field label="Título *" full>
          <input autoFocus {...bind('title')} />
        </Field>
        <Field label="Descrição" full>
          <textarea placeholder="Detalhe a ideia, por que vale a pena, próximos passos…" {...bind('description')} />
        </Field>
        <Field label="Categoria">
          <select {...bind('category')}>
            {IDEA_CATEGORIES.map((c) => (
              <option key={c.id} value={c.id}>
                {c.label}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Status">
          <select {...bind('status')}>
            {IDEA_STATUS.map((s) => (
              <option key={s.id} value={s.id}>
                {s.label}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Lembrar a gente em">
          <input type="date" value={v.remind_on ?? ''} onChange={(e) => set('remind_on')(e.target.value || null)} />
        </Field>
        <Field label=" ">
          <label className="check" style={{ marginTop: 10 }}>
            <input type="checkbox" checked={!!v.pinned} onChange={(e) => set('pinned')(e.target.checked)} /> Fixar no topo do mural
          </label>
        </Field>
      </div>
    </Modal>
  )
}
