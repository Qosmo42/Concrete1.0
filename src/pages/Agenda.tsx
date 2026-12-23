import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { CalendarDays, Check, Clock, List, Plus, Trash2, CalendarCheck } from 'lucide-react'
import { PageHead } from '../components/Layout'
import { Avatar, Empty, Field, Modal, PartnerSelect, useForm, useRun } from '../components/ui'
import { insert, remove, update, useTable } from '../lib/db'
import { addMonths, daysUntil, fmtDate, fmtDateLong, isoDate, monthKey, monthLabel, parseDate, relDay, today } from '../lib/format'
import { PRIORITIES, TASK_CATEGORIES } from '../lib/options'
import { PARTNERS } from '../config/partners'
import { useAuth } from '../lib/auth'
import type { Task } from '../lib/types'

export function Agenda() {
  const { rows, loaded } = useTable('tasks')
  const { partner } = useAuth()
  const run = useRun()
  const [params, setParams] = useSearchParams()
  const [view, setView] = useState<'lista' | 'calendario'>('lista')
  const [who, setWho] = useState<string>('todos')
  const [editing, setEditing] = useState<Task | 'new' | null>(null)
  const [newDate, setNewDate] = useState<string | null>(null)
  const [quick, setQuick] = useState('')
  const [showDone, setShowDone] = useState(false)

  useEffect(() => {
    const id = params.get('id')
    if (id && rows.length) {
      const c = rows.find((r) => r.id === id)
      if (c) setEditing(c)
      setParams({}, { replace: true })
    }
  }, [params, rows, setParams])

  const filtered = rows.filter((t) => who === 'todos' || t.assignee === who || t.assignee === 'todos')
  const open = filtered.filter((t) => !t.done)
  const sortT = (a: Task, b: Task) =>
    (a.due_date ?? '9999').localeCompare(b.due_date ?? '9999') || (a.due_time ?? '99').localeCompare(b.due_time ?? '99')

  const groups = useMemo(() => {
    const g = { late: [] as Task[], today: [] as Task[], tomorrow: [] as Task[], week: [] as Task[], later: [] as Task[], none: [] as Task[] }
    for (const t of open.slice().sort(sortT)) {
      if (!t.due_date) g.none.push(t)
      else {
        const d = daysUntil(t.due_date)
        if (d < 0) g.late.push(t)
        else if (d === 0) g.today.push(t)
        else if (d === 1) g.tomorrow.push(t)
        else if (d <= 7) g.week.push(t)
        else g.later.push(t)
      }
    }
    return g
  }, [open])

  const toggle = (t: Task) =>
    run(() => update('tasks', t.id, { done: !t.done, done_at: !t.done ? new Date().toISOString() : null }, !t.done ? 'concluiu' : 'reabriu'), !t.done ? 'Tarefa concluída ✓' : undefined)

  const addQuick = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!quick.trim()) return
    if (
      await run(() =>
        insert('tasks', {
          title: quick.trim(),
          description: '',
          due_date: today(),
          due_time: null,
          assignee: partner?.id ?? 'todos',
          priority: 'media',
          category: 'Outro',
          done: false,
          done_at: null,
        }),
      )
    )
      setQuick('')
  }

  const Section = ({ title, list, cls }: { title: string; list: Task[]; cls?: string }) =>
    list.length ? (
      <>
        <div className={`group-title ${cls ?? ''}`}>
          {title} <span className="badge">{list.length}</span>
        </div>
        {list.map((t) => (
          <TaskRow key={t.id} t={t} onToggle={() => toggle(t)} onOpen={() => setEditing(t)} />
        ))}
      </>
    ) : null

  const done = filtered.filter((t) => t.done).sort((a, b) => (b.done_at ?? '').localeCompare(a.done_at ?? ''))

  return (
    <>
      <PageHead
        title="Agenda"
        sub="Tudo o que a gente precisa fazer — com responsável, prazo e prioridade."
        actions={
          <>
            <div className="seg">
              <button className={view === 'lista' ? 'on' : ''} onClick={() => setView('lista')}>
                <List size={14} style={{ verticalAlign: -2 }} /> Lista
              </button>
              <button className={view === 'calendario' ? 'on' : ''} onClick={() => setView('calendario')}>
                <CalendarDays size={14} style={{ verticalAlign: -2 }} /> Calendário
              </button>
            </div>
            <button className="btn primary" onClick={() => setEditing('new')}>
              <Plus size={17} /> Nova tarefa
            </button>
          </>
        }
      />
      <div className="toolbar">
        <div className="seg">
          <button className={who === 'todos' ? 'on' : ''} onClick={() => setWho('todos')}>
            Todos
          </button>
          {PARTNERS.map((p) => (
            <button key={p.id} className={who === p.id ? 'on' : ''} onClick={() => setWho(p.id)}>
              {p.id === partner?.id ? 'Minhas' : p.short}
            </button>
          ))}
        </div>
        <form onSubmit={addQuick} className="search field" style={{ maxWidth: 460 }}>
          <Plus size={16} />
          <input placeholder="Adicionar rápido para hoje e apertar Enter…" value={quick} onChange={(e) => setQuick(e.target.value)} />
        </form>
      </div>

      {view === 'lista' ? (
        <div style={{ maxWidth: 900 }}>
          {loaded && open.length === 0 && (
            <div className="card">
              <Empty icon={<CalendarCheck size={34} />} title="Tudo em dia!" text="Nenhuma tarefa pendente neste filtro." />
            </div>
          )}
          <Section title="Atrasadas" list={groups.late} cls="bad" />
          <Section title="Hoje" list={groups.today} cls="gold" />
          <Section title="Amanhã" list={groups.tomorrow} />
          <Section title="Próximos 7 dias" list={groups.week} />
          <Section title="Mais pra frente" list={groups.later} />
          <Section title="Sem data" list={groups.none} />
          {done.length > 0 && (
            <>
              <button className="btn ghost sm mt" onClick={() => setShowDone(!showDone)}>
                {showDone ? 'Esconder' : 'Mostrar'} concluídas ({done.length})
              </button>
              {showDone && done.slice(0, 50).map((t) => <TaskRow key={t.id} t={t} onToggle={() => toggle(t)} onOpen={() => setEditing(t)} />)}
            </>
          )}
        </div>
      ) : (
        <Calendar
          tasks={filtered}
          onOpen={setEditing}
          onDay={(d) => {
            setNewDate(d)
            setEditing('new')
          }}
        />
      )}
      {editing && (
        <TaskForm
          task={editing === 'new' ? null : editing}
          defaultDate={newDate}
          onClose={() => {
            setEditing(null)
            setNewDate(null)
          }}
        />
      )}
    </>
  )
}

function TaskRow({ t, onToggle, onOpen }: { t: Task; onToggle: () => void; onOpen: () => void }) {
  const late = !t.done && t.due_date && t.due_date < today()
  return (
    <div className={`task${t.done ? ' done' : ''}`}>
      <button className={`tick${t.done ? ' on' : ''}`} onClick={onToggle} aria-label={t.done ? 'Reabrir' : 'Concluir'}>
        {t.done && <Check size={14} strokeWidth={3} />}
      </button>
      <div style={{ flex: 1, minWidth: 0 }} className="clickable" onClick={onOpen}>
        <div className="t-title">{t.title}</div>
        <div className="t-meta">
          <span title={`Prioridade ${t.priority}`}>
            <i className={`prio ${t.priority}`} /> {PRIORITIES.find((p) => p.id === t.priority)?.label}
          </span>
          {t.due_date && (
            <span style={late ? { color: 'var(--bad)', fontWeight: 700 } : undefined}>
              <Clock size={12} style={{ verticalAlign: -2 }} /> {relDay(t.due_date)}
              {t.due_time ? ` · ${t.due_time.slice(0, 5)}` : ''}
            </span>
          )}
          {t.category && <span className="badge">{t.category}</span>}
          {t.description && <span className="muted">· {t.description.slice(0, 70)}</span>}
        </div>
      </div>
      <Avatar id={t.assignee} sm />
    </div>
  )
}

function Calendar({ tasks, onOpen, onDay }: { tasks: Task[]; onOpen: (t: Task) => void; onDay: (d: string) => void }) {
  const [month, setMonth] = useState(monthKey())
  const clients = useTable('clients').rows.filter((c) => c.status === 'ativo' && c.billing_day && Number(c.monthly_fee) > 0)
  const ideas = useTable('ideas').rows.filter((i) => i.remind_on && !['feita', 'arquivada'].includes(i.status))
  const first = parseDate(`${month}-01`)
  const start = new Date(first)
  start.setDate(1 - ((first.getDay() + 6) % 7)) // segunda-feira
  const days = Array.from({ length: 42 }, (_, i) => {
    const d = new Date(start)
    d.setDate(start.getDate() + i)
    return isoDate(d)
  })
  const lastDay = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate()
  return (
    <div className="card">
      <div className="row" style={{ marginBottom: 14 }}>
        <button className="btn sm" onClick={() => setMonth(addMonths(month, -1))}>
          ‹
        </button>
        <b className="display" style={{ minWidth: 190, textAlign: 'center' }}>
          {monthLabel(month)}
        </b>
        <button className="btn sm" onClick={() => setMonth(addMonths(month, 1))}>
          ›
        </button>
        <button className="btn sm ghost" onClick={() => setMonth(monthKey())}>
          Hoje
        </button>
        <span className="spacer" />
        <span className="small muted">
          <i className="cal-legend" style={{ display: 'inline-block', width: 10, height: 10, borderRadius: 3, background: 'var(--info-bg)', marginRight: 6 }} />
          cobranças de clientes
        </span>
      </div>
      <div className="cal">
        {['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'].map((d) => (
          <div key={d} className="dow">
            {d}
          </div>
        ))}
        {days.map((d) => {
          const inMonth = monthKey(d) === month
          const dayNum = Number(d.slice(8))
          const ts = tasks.filter((t) => t.due_date === d)
          const bills = inMonth ? clients.filter((c) => Math.min(c.billing_day!, lastDay) === dayNum) : []
          const rem = ideas.filter((i) => i.remind_on === d)
          return (
            <div key={d} className={`day${inMonth ? '' : ' out'}${d === today() ? ' today' : ''}`} onClick={() => onDay(d)} title={fmtDateLong(d)}>
              <div className="n">{dayNum}</div>
              {ts.map((t) => (
                <span
                  key={t.id}
                  className={`ev${t.done ? ' done' : ''}`}
                  onClick={(e) => {
                    e.stopPropagation()
                    onOpen(t)
                  }}
                >
                  {t.due_time ? t.due_time.slice(0, 5) + ' ' : ''}
                  {t.title}
                </span>
              ))}
              {rem.map((i) => (
                <span key={i.id} className="ev" title="Lembrete de ideia">
                  💡 {i.title}
                </span>
              ))}
              {bills.map((c) => (
                <span key={c.id} className="ev bill" title="Dia de cobrança">
                  $ {c.name}
                </span>
              ))}
            </div>
          )
        })}
      </div>
    </div>
  )
}

function TaskForm({ task, onClose, defaultDate }: { task: Task | null; onClose: () => void; defaultDate: string | null }) {
  const run = useRun()
  const { partner } = useAuth()
  const { v, set, bind } = useForm<Partial<Task>>(
    task ?? {
      title: '',
      description: '',
      due_date: defaultDate ?? today(),
      due_time: '',
      assignee: partner?.id ?? 'todos',
      priority: 'media',
      category: 'Comercial',
      done: false,
      done_at: null,
    },
  )
  const save = async () => {
    if (!v.title?.trim()) return
    const payload = { ...v, due_date: v.due_date || null, due_time: v.due_time || null }
    if (await run(() => (task ? update('tasks', task.id, payload) : insert('tasks', payload)), task ? 'Tarefa atualizada' : 'Tarefa adicionada')) onClose()
  }
  return (
    <Modal
      title={task ? 'Editar tarefa' : 'Nova tarefa'}
      onClose={onClose}
      footer={
        <>
          {task && (
            <button
              className="btn danger"
              style={{ marginRight: 'auto' }}
              onClick={async () => {
                if (confirm('Excluir esta tarefa?') && (await run(() => remove('tasks', task.id), 'Tarefa excluída'))) onClose()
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
        <Field label="O que precisa ser feito? *" full>
          <input autoFocus {...bind('title')} />
        </Field>
        <Field label="Detalhes" full>
          <textarea {...bind('description')} />
        </Field>
        <Field label="Data">
          <input type="date" value={v.due_date ?? ''} onChange={(e) => set('due_date')(e.target.value || null)} />
        </Field>
        <Field label="Horário (opcional)">
          <input type="time" value={v.due_time ?? ''} onChange={(e) => set('due_time')(e.target.value || null)} />
        </Field>
        <Field label="Responsável">
          <PartnerSelect value={v.assignee ?? null} onChange={set('assignee')} allowAll />
        </Field>
        <Field label="Prioridade">
          <select {...bind('priority')}>
            {PRIORITIES.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Categoria">
          <select {...bind('category')}>
            {TASK_CATEGORIES.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </Field>
        {task?.done && task.done_at && (
          <Field label="Concluída em">
            <input disabled value={fmtDate(task.done_at.slice(0, 10), { day: '2-digit', month: 'long', year: 'numeric' })} />
          </Field>
        )}
      </div>
    </Modal>
  )
}
