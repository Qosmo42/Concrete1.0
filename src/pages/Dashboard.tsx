import { Link, useNavigate } from 'react-router-dom'
import { Activity as ActivityIcon, Bell, CalendarCheck, Check, Coins, Lightbulb, Nfc, Plus, Rocket, Target, ThumbsUp, UserCheck, Wallet } from 'lucide-react'
import { useAuth } from '../lib/auth'
import { update, useTable } from '../lib/db'
import { brl, daysUntil, greeting, isoDate, monthKey, relDay, timeAgo, today } from '../lib/format'
import { monthItems, mrr, summarize } from '../lib/finance'
import { useSettings } from '../lib/settings'
import { Avatar, Kpi, Progress, useRun } from '../components/ui'
import { partnerById } from '../config/partners'
import { monthlyNeeded } from './Financeiro'

const ENTITY: Record<string, string> = {
  clients: 'cliente',
  nfc_sales: 'venda NFC',
  ideas: 'ideia',
  tasks: 'tarefa',
  finance_entries: 'lançamento',
  investments: 'investimento',
  leads: 'lead',
  sites: 'site',
}

export function Dashboard() {
  const { partner } = useAuth()
  const nav = useNavigate()
  const run = useRun()
  const clients = useTable('clients').rows
  const sales = useTable('nfc_sales').rows
  const tasks = useTable('tasks').rows
  const ideas = useTable('ideas').rows
  const entries = useTable('finance_entries').rows
  const leads = useTable('leads').rows
  const investments = useTable('investments').rows
  const activity = useTable('activity').rows
  const settings = useSettings()

  const m = monthKey()
  const ativos = clients.filter((c) => c.status === 'ativo')
  const rec = mrr(clients)
  const meta = settings.get('meta_mrr')
  const salesMonth = sales.filter((s) => monthKey(s.date) === m)
  const fin = summarize(monthItems(m, entries, clients, sales))

  const mine = tasks
    .filter((t) => !t.done && t.due_date && t.due_date <= today() && (t.assignee === partner?.id || t.assignee === 'todos'))
    .sort((a, b) => (a.due_date ?? '').localeCompare(b.due_date ?? '') || (a.due_time ?? '99').localeCompare(b.due_time ?? '99'))
  const upcoming = tasks
    .filter((t) => !t.done && t.due_date && t.due_date > today() && daysUntil(t.due_date) <= 7)
    .sort((a, b) => a.due_date!.localeCompare(b.due_date!))
    .slice(0, 5)

  // Lembretes automáticos
  const reminders: { key: string; icon: React.ReactNode; text: string; when: string; to: string; urgent: boolean }[] = []
  ideas
    .filter((i) => i.remind_on && !['feita', 'arquivada'].includes(i.status) && daysUntil(i.remind_on) <= 3)
    .forEach((i) => reminders.push({ key: 'i' + i.id, icon: <Lightbulb size={15} />, text: `Ideia: ${i.title}`, when: i.remind_on!, to: `/ideias?id=${i.id}`, urgent: i.remind_on! <= today() }))
  leads
    .filter((l) => l.next_action_date && !['fechado', 'perdido'].includes(l.stage) && daysUntil(l.next_action_date) <= 1)
    .forEach((l) => reminders.push({ key: 'l' + l.id, icon: <Target size={15} />, text: `Retornar contato: ${l.business}`, when: l.next_action_date!, to: `/prospeccao?id=${l.id}`, urgent: l.next_action_date! <= today() }))
  const dToday = new Date().getDate()
  ativos
    .filter((c) => c.billing_day && Number(c.monthly_fee) > 0)
    .forEach((c) => {
      const diff = c.billing_day! - dToday
      if (diff >= 0 && diff <= 3) {
        const d = new Date()
        d.setDate(c.billing_day!)
        const when = isoDate(d)
        reminders.push({ key: 'c' + c.id, icon: <Coins size={15} />, text: `Cobrar ${brl(c.monthly_fee)} de ${c.name}`, when, to: '/financeiro', urgent: diff === 0 })
      }
    })
  sales
    .filter((s) => s.payment_status === 'pendente' && daysUntil(s.date) <= -7)
    .forEach((s) => reminders.push({ key: 's' + s.id, icon: <Nfc size={15} />, text: `Pagamento NFC pendente: ${s.customer_name}`, when: s.date, to: '/nfc', urgent: true }))
  reminders.sort((a, b) => a.when.localeCompare(b.when))

  const topIdeas = ideas
    .filter((i) => !['feita', 'arquivada'].includes(i.status))
    .sort((a, b) => Number(b.pinned) - Number(a.pinned) || (b.votes?.length ?? 0) - (a.votes?.length ?? 0))
    .slice(0, 4)

  const inv = investments.filter((i) => i.status !== 'realizado').slice(0, 3)

  return (
    <>
      <div className="hero">
        <img className="mark" src="/logo-icon.png" alt="" />
        <div className="small text-2">
          {new Date().toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).replace(/^./, (c) => c.toUpperCase())}
        </div>
        <h1>
          {greeting()}, <span className="gold-text">{partner?.short}</span>
        </h1>
        <p>
          {mine.length
            ? `Você tem ${mine.length} ${mine.length === 1 ? 'tarefa' : 'tarefas'} para hoje${mine.some((t) => t.due_date! < today()) ? ' (algumas atrasadas)' : ''}.`
            : 'Nada pendente para você hoje. Bora crescer a 3Sure! 🚀'}
          {reminders.length > 0 && ` ${reminders.length} ${reminders.length === 1 ? 'lembrete' : 'lembretes'} no radar.`}
        </p>
        <div className="row wrap" style={{ marginTop: 16 }}>
          <button className="btn primary sm" onClick={() => nav('/agenda')}>
            <Plus size={15} /> Tarefa
          </button>
          <button className="btn sm" onClick={() => nav('/nfc')}>
            <Nfc size={15} /> Venda NFC
          </button>
          <button className="btn sm" onClick={() => nav('/clientes')}>
            <UserCheck size={15} /> Cliente
          </button>
          <button className="btn sm" onClick={() => nav('/ideias')}>
            <Lightbulb size={15} /> Ideia
          </button>
        </div>
      </div>

      <div className="grid kpis" style={{ marginBottom: 20 }}>
        <Kpi icon={<UserCheck size={16} />} label="Clientes ativos" value={ativos.length} sub={<Link to="/clientes">ver todos →</Link>} />
        <div className="card kpi gold highlight">
          <div className="label">
            <Wallet size={16} /> Receita recorrente
          </div>
          <div className="value">{brl(rec)}</div>
          {meta > 0 ? (
            <>
              <div style={{ margin: '8px 0 4px' }}>
                <Progress value={(rec / meta) * 100} />
              </div>
              <div className="sub">
                {Math.round((rec / meta) * 100)}% da meta de {brl(meta)}/mês
              </div>
            </>
          ) : (
            <div className="sub">defina uma meta no Financeiro</div>
          )}
        </div>
        <Kpi
          icon={<Nfc size={16} />}
          label="NFC vendidas no mês"
          value={salesMonth.reduce((a, s) => a + Number(s.quantity), 0)}
          sub={brl(salesMonth.reduce((a, s) => a + Number(s.quantity) * Number(s.unit_price), 0)) + ' faturado'}
        />
        <Kpi
          icon={<Coins size={16} />}
          label="Resultado previsto do mês"
          value={<span className={fin.balance >= 0 ? 'delta-up' : 'delta-down'}>{brl(fin.balance)}</span>}
          sub={`${brl(fin.inPlanned)} entra · ${brl(fin.outPlanned)} sai`}
        />
      </div>

      <div className="grid two" style={{ marginBottom: 16 }}>
        <div className="card">
          <h3>
            <CalendarCheck size={16} /> Minha agenda de hoje
            <Link className="link" to="/agenda">
              abrir agenda →
            </Link>
          </h3>
          {mine.length === 0 && <div className="muted small">Tudo em dia ✓</div>}
          <div className="list">
            {mine.slice(0, 6).map((t) => (
              <div key={t.id} className="list-item">
                <button
                  className="tick"
                  aria-label="Concluir"
                  onClick={() => run(() => update('tasks', t.id, { done: true, done_at: new Date().toISOString() }, 'concluiu'), 'Tarefa concluída ✓')}
                >
                  <Check size={13} strokeWidth={3} style={{ opacity: 0 }} />
                </button>
                <div className="grow">
                  <div className="title">{t.title}</div>
                  <div className="meta" style={t.due_date! < today() ? { color: 'var(--bad)' } : undefined}>
                    <i className={`prio ${t.priority}`} /> {relDay(t.due_date)}
                    {t.due_time ? ` · ${t.due_time.slice(0, 5)}` : ''}
                  </div>
                </div>
                <Avatar id={t.assignee} sm />
              </div>
            ))}
          </div>
          {upcoming.length > 0 && (
            <>
              <div className="group-title" style={{ marginTop: 12 }}>
                Próximos dias
              </div>
              <div className="list">
                {upcoming.map((t) => (
                  <div key={t.id} className="list-item">
                    <div className="grow">
                      <div className="title" style={{ fontWeight: 600 }}>
                        {t.title}
                      </div>
                      <div className="meta">{relDay(t.due_date)}</div>
                    </div>
                    <Avatar id={t.assignee} sm />
                  </div>
                ))}
              </div>
            </>
          )}
        </div>

        <div className="card">
          <h3>
            <Bell size={16} /> Lembretes
          </h3>
          {reminders.length === 0 && <div className="muted small">Nenhum lembrete para os próximos dias.</div>}
          <div className="list">
            {reminders.slice(0, 8).map((r) => (
              <Link key={r.key} to={r.to} className="list-item" style={{ color: 'inherit', textDecoration: 'none' }}>
                <span className={`badge ${r.urgent ? 'warn' : 'gold'}`} style={{ padding: 6 }}>
                  {r.icon}
                </span>
                <div className="grow">
                  <div className="title">{r.text}</div>
                  <div className="meta">{relDay(r.when)}</div>
                </div>
              </Link>
            ))}
          </div>
        </div>
      </div>

      <div className="grid three">
        <div className="card">
          <h3>
            <Lightbulb size={16} /> Ideias em destaque
            <Link className="link" to="/ideias">
              mural →
            </Link>
          </h3>
          {topIdeas.length === 0 && <div className="muted small">Nenhuma ideia ainda.</div>}
          <div className="list">
            {topIdeas.map((i) => (
              <Link key={i.id} to={`/ideias?id=${i.id}`} className="list-item" style={{ color: 'inherit', textDecoration: 'none' }}>
                <div className="grow">
                  <div className="title">
                    {i.pinned && '📌 '}
                    {i.title}
                  </div>
                  <div className="meta">{i.description?.slice(0, 60)}</div>
                </div>
                <span className="badge gold">
                  <ThumbsUp size={11} /> {i.votes?.length ?? 0}
                </span>
              </Link>
            ))}
          </div>
        </div>

        <div className="card">
          <h3>
            <Rocket size={16} /> Investimentos futuros
            <Link className="link" to="/financeiro">
              ver →
            </Link>
          </h3>
          {inv.length === 0 && <div className="muted small">Nenhum objetivo cadastrado.</div>}
          <div className="stack" style={{ gap: 14 }}>
            {inv.map((i) => {
              const pct = Number(i.target_amount) ? (Number(i.saved_amount) / Number(i.target_amount)) * 100 : 0
              return (
                <div key={i.id}>
                  <div className="row small" style={{ marginBottom: 5 }}>
                    <b>{i.title}</b>
                    <span className="spacer" />
                    <span className="muted">{Math.round(pct)}%</span>
                  </div>
                  <Progress value={pct} />
                  <div className="small muted" style={{ marginTop: 4 }}>
                    {brl(i.saved_amount)} de {brl(i.target_amount)}
                    {monthlyNeeded(i) > 0 && ` · ${brl(monthlyNeeded(i))}/mês`}
                  </div>
                </div>
              )
            })}
          </div>
        </div>

        <div className="card">
          <h3>
            <ActivityIcon size={16} /> Atividade da equipe
          </h3>
          {activity.length === 0 && <div className="muted small">As ações dos sócios aparecem aqui.</div>}
          {activity
            .slice()
            .sort((a, b) => b.created_at.localeCompare(a.created_at))
            .slice(0, 7)
            .map((a) => (
              <div key={a.id} className="activity-item">
                <Avatar id={a.actor} sm />
                <div>
                  <b>{partnerById(a.actor)?.short ?? 'Alguém'}</b> {a.action} {ENTITY[a.entity] ?? ''} <span className="text-2">“{a.label}”</span>
                  <div className="when">{timeAgo(a.created_at)}</div>
                </div>
              </div>
            ))}
        </div>
      </div>
    </>
  )
}
