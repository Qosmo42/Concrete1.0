import { useMemo, useState } from 'react'
import {
  ArrowDownCircle,
  ArrowUpCircle,
  CheckCircle2,
  Circle,
  Landmark,
  PiggyBank,
  Plus,
  Repeat,
  Rocket,
  Scale,
  Settings2,
  ShieldCheck,
  Trash2,
} from 'lucide-react'
import { PageHead } from '../components/Layout'
import { Empty, Field, Kpi, Modal, Progress, useForm, useRun } from '../components/ui'
import { BarChart } from '../components/BarChart'
import { insert, remove, update, useTable } from '../lib/db'
import { addMonths, brl, fmtDate, monthKey, monthLabel, monthsBetween, MONTHS } from '../lib/format'
import { FIN_CATEGORIES_IN, FIN_CATEGORIES_OUT, PRIORITIES } from '../lib/options'
import { monthItems, summarize, type FinItem } from '../lib/finance'
import { useSettings } from '../lib/settings'
import type { FinanceEntry, Investment } from '../lib/types'

type Tab = 'mes' | 'investimentos' | 'planejamento'

export function Financeiro() {
  const [tab, setTab] = useState<Tab>('mes')
  const [month, setMonth] = useState(monthKey())
  const entries = useTable('finance_entries').rows
  const clients = useTable('clients').rows
  const sales = useTable('nfc_sales').rows
  const investments = useTable('investments').rows
  const settings = useSettings()
  const [editing, setEditing] = useState<FinanceEntry | 'entrada' | 'saida' | null>(null)
  const [editInv, setEditInv] = useState<Investment | 'new' | null>(null)
  const [config, setConfig] = useState(false)

  const items = useMemo(() => monthItems(month, entries, clients, sales), [month, entries, clients, sales])
  const s = summarize(items)

  const activeInv = investments.filter((i) => i.status !== 'realizado')
  const monthlyForInv = activeInv.reduce((a, i) => a + monthlyNeeded(i), 0)
  const reserva = settings.get('reserva_minima')
  const saldo = settings.get('saldo_atual')
  const needed = s.outPending + reserva + monthlyForInv
  const gap = saldo + s.inPending - needed

  return (
    <>
      <PageHead
        title="Financeiro"
        sub="O que entra, o que sai, o que a gente quer conquistar — e quanto precisa ter em conta."
        actions={
          <>
            <div className="seg">
              <button onClick={() => setMonth(addMonths(month, -1))}>‹</button>
              <button className="on" onClick={() => setMonth(monthKey())}>
                {monthLabel(month)}
              </button>
              <button onClick={() => setMonth(addMonths(month, 1))}>›</button>
            </div>
            <button className="btn" onClick={() => setConfig(true)} title="Saldo em conta e reserva">
              <Settings2 size={16} /> Saldo & reserva
            </button>
          </>
        }
      />

      <div className="grid kpis" style={{ marginBottom: 20 }}>
        <Kpi
          icon={<ArrowUpCircle size={16} />}
          label="Previsto para entrar"
          value={brl(s.inPlanned)}
          sub={
            <>
              {brl(s.inPaid)} já recebido · <b>{brl(s.inPending)}</b> a receber
            </>
          }
        />
        <Kpi
          icon={<ArrowDownCircle size={16} />}
          label="A pagar no mês"
          value={brl(s.outPlanned)}
          sub={
            <>
              {brl(s.outPaid)} pago · <b>{brl(s.outPending)}</b> em aberto
            </>
          }
        />
        <Kpi
          icon={<Scale size={16} />}
          label="Resultado previsto"
          value={<span className={s.balance >= 0 ? 'delta-up' : 'delta-down'}>{brl(s.balance)}</span>}
          sub="entradas − saídas do mês"
        />
        <Kpi
          icon={<ShieldCheck size={16} />}
          label="Precisamos ter em conta"
          value={brl(needed)}
          highlight
          sub={
            <span className={gap >= 0 ? 'delta-up' : 'delta-down'}>
              {gap >= 0 ? `Sobra prevista de ${brl(gap)}` : `Faltam ${brl(-gap)}`}
            </span>
          }
        />
      </div>

      <div className="toolbar">
        <div className="seg">
          <button className={tab === 'mes' ? 'on' : ''} onClick={() => setTab('mes')}>
            Entradas & saídas
          </button>
          <button className={tab === 'investimentos' ? 'on' : ''} onClick={() => setTab('investimentos')}>
            Investimentos futuros
          </button>
          <button className={tab === 'planejamento' ? 'on' : ''} onClick={() => setTab('planejamento')}>
            Planejamento
          </button>
        </div>
        <span className="spacer" />
        {tab === 'mes' && (
          <>
            <button className="btn" onClick={() => setEditing('saida')}>
              <ArrowDownCircle size={16} /> Conta a pagar
            </button>
            <button className="btn primary" onClick={() => setEditing('entrada')}>
              <Plus size={16} /> Entrada
            </button>
          </>
        )}
        {tab === 'investimentos' && (
          <button className="btn primary" onClick={() => setEditInv('new')}>
            <Plus size={16} /> Novo investimento
          </button>
        )}
      </div>

      {tab === 'mes' && <MonthLists items={items} month={month} onEdit={setEditing} />}
      {tab === 'investimentos' && <Investments list={investments} onEdit={setEditInv} />}
      {tab === 'planejamento' && (
        <Planning
          month={month}
          needed={needed}
          saldo={saldo}
          reserva={reserva}
          outPending={s.outPending}
          inPending={s.inPending}
          monthlyForInv={monthlyForInv}
        />
      )}

      {editing && (
        <EntryForm
          entry={typeof editing === 'string' ? null : editing}
          type={typeof editing === 'string' ? editing : editing.type}
          month={month}
          onClose={() => setEditing(null)}
        />
      )}
      {editInv && <InvestmentForm inv={editInv === 'new' ? null : editInv} onClose={() => setEditInv(null)} />}
      {config && <ConfigForm onClose={() => setConfig(false)} />}
    </>
  )
}

export function monthlyNeeded(i: Investment) {
  const left = Math.max(0, Number(i.target_amount) - Number(i.saved_amount))
  if (!i.target_date) return 0
  const months = Math.max(1, monthsBetween(monthKey(), monthKey(i.target_date)))
  return left / months
}

/* ---------------- Lista do mês ---------------- */
function MonthLists({ items, month, onEdit }: { items: FinItem[]; month: string; onEdit: (e: FinanceEntry) => void }) {
  const run = useRun()

  const togglePaid = async (i: FinItem) => {
    if (i.sale) return run(() => update('nfc_sales', i.sale!.id, { payment_status: i.paid ? 'pendente' : 'pago' }, 'atualizou pagamento de'))
    if (i.entry) return run(() => update('finance_entries', i.entry!.id, { paid: !i.paid }, i.paid ? 'reabriu' : 'marcou como pago'))
    // ocorrência virtual -> cria lançamento real já pago
    const parent = i.template ? i.template.id : `client:${i.client!.id}`
    return run(
      () =>
        insert('finance_entries', {
          type: i.type,
          description: i.description,
          category: i.category,
          amount: i.amount,
          due_date: i.date,
          paid: true,
          recurring: false,
          recurring_end: null,
          parent_id: parent,
          client_id: i.client?.id ?? i.template?.client_id ?? null,
        }),
      i.type === 'entrada' ? 'Recebimento registrado' : 'Pagamento registrado',
    )
  }

  const Block = ({ type }: { type: 'entrada' | 'saida' }) => {
    const list = items.filter((i) => i.type === type)
    const total = list.reduce((a, i) => a + i.amount, 0)
    return (
      <div className="card">
        <h3>
          {type === 'entrada' ? <ArrowUpCircle size={16} color="var(--series-1)" /> : <ArrowDownCircle size={16} color="var(--series-2)" />}
          {type === 'entrada' ? 'Entradas' : 'Saídas / contas a pagar'}
          <span className="link" style={{ color: 'var(--text)' }}>
            {brl(total)}
          </span>
        </h3>
        {list.length === 0 && <Empty icon={<Landmark size={28} />} title={`Nada lançado em ${monthLabel(month)}`} />}
        <div className="list">
          {list.map((i) => (
            <div key={i.key} className="list-item">
              <button
                className="btn icon ghost sm"
                onClick={() => togglePaid(i)}
                title={i.paid ? 'Marcar como pendente' : type === 'entrada' ? 'Marcar como recebido' : 'Marcar como pago'}
                style={{ color: i.paid ? 'var(--ok)' : 'var(--text-3)' }}
              >
                {i.paid ? <CheckCircle2 size={19} /> : <Circle size={19} />}
              </button>
              <div className="grow clickable" onClick={() => (i.entry ? onEdit(i.entry) : i.template ? onEdit(i.template) : undefined)}>
                <div className="title" style={i.paid ? { color: 'var(--text-2)' } : undefined}>
                  {i.description}
                </div>
                <div className="meta">
                  {fmtDate(i.date)} · {i.category}
                  {i.source === 'recorrente' && (
                    <>
                      {' '}
                      · <Repeat size={11} style={{ verticalAlign: -1 }} /> mensal
                    </>
                  )}
                  {i.source === 'mensalidade' && ' · automático (cliente ativo)'}
                  {i.source === 'nfc' && ' · da aba Vendas NFC'}
                </div>
              </div>
              <div style={{ textAlign: 'right' }}>
                <b style={{ fontVariantNumeric: 'tabular-nums' }}>{brl(i.amount)}</b>
                <div className={`small ${i.paid ? 'delta-up' : 'muted'}`}>{i.paid ? (type === 'entrada' ? 'recebido' : 'pago') : 'pendente'}</div>
              </div>
            </div>
          ))}
        </div>
      </div>
    )
  }

  return (
    <div className="grid two">
      <Block type="entrada" />
      <Block type="saida" />
    </div>
  )
}

/* ---------------- Investimentos ---------------- */
function Investments({ list, onEdit }: { list: Investment[]; onEdit: (i: Investment) => void }) {
  const sorted = list.slice().sort((a, b) => Number(a.status === 'realizado') - Number(b.status === 'realizado') || (a.target_date ?? '9').localeCompare(b.target_date ?? '9'))
  const totalTarget = list.filter((i) => i.status !== 'realizado').reduce((a, i) => a + Number(i.target_amount), 0)
  const totalSaved = list.filter((i) => i.status !== 'realizado').reduce((a, i) => a + Number(i.saved_amount), 0)
  if (!list.length)
    return (
      <div className="card">
        <Empty icon={<Rocket size={34} />} title="Nenhum investimento planejado" text="Equipamentos, cursos, marketing… anote o que vocês querem conquistar." />
      </div>
    )
  return (
    <>
      <div className="card gold" style={{ marginBottom: 16 }}>
        <div className="row wrap" style={{ gap: 24 }}>
          <div>
            <div className="small text-2">Total dos objetivos em aberto</div>
            <b style={{ fontSize: 22 }}>{brl(totalTarget)}</b>
          </div>
          <div>
            <div className="small text-2">Já guardado</div>
            <b style={{ fontSize: 22 }}>{brl(totalSaved)}</b>
          </div>
          <div>
            <div className="small text-2">Guardar por mês (para cumprir os prazos)</div>
            <b style={{ fontSize: 22 }} className="gold-text">
              {brl(list.filter((i) => i.status !== 'realizado').reduce((a, i) => a + monthlyNeeded(i), 0))}
            </b>
          </div>
          <div style={{ flex: 1, minWidth: 200 }}>
            <Progress value={totalTarget ? (totalSaved / totalTarget) * 100 : 0} />
            <div className="small muted" style={{ marginTop: 6 }}>
              {totalTarget ? Math.round((totalSaved / totalTarget) * 100) : 0}% do total
            </div>
          </div>
        </div>
      </div>
      <div className="grid three">
        {sorted.map((i) => {
          const pct = Number(i.target_amount) ? (Number(i.saved_amount) / Number(i.target_amount)) * 100 : 0
          const months = i.target_date ? monthsBetween(monthKey(), monthKey(i.target_date)) : null
          return (
            <div key={i.id} className="card clickable" onClick={() => onEdit(i)} style={i.status === 'realizado' ? { opacity: 0.6 } : undefined}>
              <div className="row">
                <span className={`badge ${i.status === 'realizado' ? 'ok' : i.status === 'juntando' ? 'gold' : 'info'}`}>
                  {i.status === 'realizado' ? 'Realizado' : i.status === 'juntando' ? 'Juntando' : 'Planejado'}
                </span>
                <span className="badge">
                  <i className={`prio ${i.priority}`} /> {PRIORITIES.find((p) => p.id === i.priority)?.label}
                </span>
              </div>
              <h3 style={{ textTransform: 'none', letterSpacing: 0, fontSize: 16, color: 'var(--text)', margin: '12px 0 4px' }}>{i.title}</h3>
              {i.description && <div className="small text-2" style={{ marginBottom: 10 }}>{i.description}</div>}
              <div className="row small" style={{ marginBottom: 6 }}>
                <b>{brl(i.saved_amount)}</b>
                <span className="muted">de {brl(i.target_amount)}</span>
                <span className="spacer" />
                <span>{Math.round(pct)}%</span>
              </div>
              <Progress value={pct} ok={pct >= 100} />
              <div className="small muted" style={{ marginTop: 10 }}>
                {i.status === 'realizado'
                  ? 'Conquistado! 🎉'
                  : i.target_date
                    ? `Meta: ${fmtDate(i.target_date, { month: 'long', year: 'numeric' })} (${Math.max(0, months ?? 0)} meses) · guardar ${brl(monthlyNeeded(i))}/mês`
                    : 'Sem prazo definido'}
              </div>
            </div>
          )
        })}
      </div>
    </>
  )
}

/* ---------------- Planejamento ---------------- */
function Planning(p: { month: string; needed: number; saldo: number; reserva: number; outPending: number; inPending: number; monthlyForInv: number }) {
  const entries = useTable('finance_entries').rows
  const clients = useTable('clients').rows
  const sales = useTable('nfc_sales').rows
  const data = useMemo(
    () =>
      Array.from({ length: 6 }, (_, i) => {
        const k = addMonths(p.month, i - 1)
        const s = summarize(monthItems(k, entries, clients, sales))
        return { label: `${MONTHS[Number(k.slice(5)) - 1]}/${k.slice(2, 4)}`, values: { in: s.inPlanned, out: s.outPlanned }, bal: s.balance }
      }),
    [p.month, entries, clients, sales],
  )
  let acc = p.saldo
  return (
    <div className="grid two">
      <div className="card">
        <h3>Entradas × saídas previstas</h3>
        <BarChart
          data={data}
          series={[
            { key: 'in', label: 'Entradas', color: 'var(--series-1)' },
            { key: 'out', label: 'Saídas', color: 'var(--series-2)' },
          ]}
          format={brl}
        />
        <div className="small muted">Inclui mensalidades de clientes ativos, lançamentos recorrentes e vendas NFC.</div>
      </div>
      <div className="card gold">
        <h3>
          <PiggyBank size={16} /> Quanto precisamos ter em conta ({monthLabel(p.month)})
        </h3>
        <div className="list">
          <Line label="Contas a pagar em aberto no mês" value={p.outPending} />
          <Line label="Reserva de emergência mínima" value={p.reserva} />
          <Line label="Aporte mensal para investimentos" value={p.monthlyForInv} />
          <div className="list-item">
            <b className="grow">Total necessário</b>
            <b className="gold-text" style={{ fontSize: 20 }}>
              {brl(p.needed)}
            </b>
          </div>
          <Line label="Saldo atual em conta (informado)" value={p.saldo} />
          <Line label="+ A receber no mês" value={p.inPending} />
          <div className="list-item">
            <b className="grow">Situação</b>
            <b className={p.saldo + p.inPending - p.needed >= 0 ? 'delta-up' : 'delta-down'}>
              {p.saldo + p.inPending - p.needed >= 0 ? `Sobra ${brl(p.saldo + p.inPending - p.needed)}` : `Faltam ${brl(p.needed - p.saldo - p.inPending)}`}
            </b>
          </div>
        </div>
      </div>
      <div className="card" style={{ gridColumn: '1 / -1' }}>
        <h3>Projeção de caixa</h3>
        <div className="table-wrap" style={{ border: 0 }}>
          <table className="table">
            <thead>
              <tr>
                <th>Mês</th>
                <th className="num">Entradas</th>
                <th className="num">Saídas</th>
                <th className="num">Resultado</th>
                <th className="num">Caixa projetado*</th>
              </tr>
            </thead>
            <tbody>
              {data.slice(1).map((d) => {
                acc += d.bal
                return (
                  <tr key={d.label}>
                    <td>{d.label}</td>
                    <td className="num">{brl(d.values.in)}</td>
                    <td className="num">{brl(d.values.out)}</td>
                    <td className={`num ${d.bal >= 0 ? 'delta-up' : 'delta-down'}`}>{brl(d.bal)}</td>
                    <td className="num">
                      <b>{brl(acc)}</b>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
        <div className="small muted">* Partindo do saldo atual informado e somando o resultado previsto de cada mês (considera tudo como se fosse recebido/pago).</div>
      </div>
    </div>
  )
}
const Line = ({ label, value }: { label: string; value: number }) => (
  <div className="list-item">
    <span className="grow text-2">{label}</span>
    <span style={{ fontVariantNumeric: 'tabular-nums' }}>{brl(value)}</span>
  </div>
)

/* ---------------- Formulários ---------------- */
function EntryForm({ entry, type, month, onClose }: { entry: FinanceEntry | null; type: 'entrada' | 'saida'; month: string; onClose: () => void }) {
  const run = useRun()
  const clients = useTable('clients').rows
  const defDate = month === monthKey() ? new Date().toISOString().slice(0, 10) : `${month}-10`
  const { v, set, bind } = useForm<Partial<FinanceEntry>>(
    entry ?? {
      type,
      description: '',
      category: type === 'entrada' ? FIN_CATEGORIES_IN[1] : FIN_CATEGORIES_OUT[0],
      amount: 0,
      due_date: defDate,
      paid: false,
      recurring: false,
      recurring_end: null,
      parent_id: null,
      client_id: null,
    },
  )
  const cats = v.type === 'entrada' ? FIN_CATEGORIES_IN : FIN_CATEGORIES_OUT
  const save = async () => {
    if (!v.description?.trim() || !v.due_date) return
    const payload = { ...v, amount: Number(v.amount) || 0, recurring_end: v.recurring ? v.recurring_end || null : null, paid: v.recurring ? false : v.paid }
    if (await run(() => (entry ? update('finance_entries', entry.id, payload) : insert('finance_entries', payload)), 'Lançamento salvo')) onClose()
  }
  return (
    <Modal
      title={entry ? 'Editar lançamento' : v.type === 'entrada' ? 'Nova entrada' : 'Nova conta a pagar'}
      onClose={onClose}
      footer={
        <>
          {entry && (
            <button
              className="btn danger"
              style={{ marginRight: 'auto' }}
              onClick={async () => {
                if (confirm(entry.recurring ? 'Excluir este lançamento recorrente (todos os meses futuros)?' : 'Excluir este lançamento?') && (await run(() => remove('finance_entries', entry.id), 'Lançamento excluído')))
                  onClose()
              }}
            >
              <Trash2 size={16} /> Excluir
            </button>
          )}
          <button className="btn" onClick={onClose}>
            Cancelar
          </button>
          <button className="btn primary" onClick={save} disabled={!v.description?.trim()}>
            Salvar
          </button>
        </>
      }
    >
      <div className="form">
        <Field label="Tipo">
          <select {...bind('type')}>
            <option value="entrada">Entrada (receber)</option>
            <option value="saida">Saída (pagar)</option>
          </select>
        </Field>
        <Field label="Categoria">
          <select {...bind('category')}>
            {cats.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </Field>
        <Field label="Descrição *" full>
          <input autoFocus {...bind('description')} placeholder={v.type === 'entrada' ? 'Ex.: Projeto site — Cliente X' : 'Ex.: Assinatura Canva'} />
        </Field>
        <Field label="Valor (R$)">
          <input type="number" min={0} step="0.01" {...bind('amount', 'number')} />
        </Field>
        <Field label={v.recurring ? 'Primeiro vencimento' : 'Vencimento'}>
          <input type="date" {...bind('due_date')} />
        </Field>
        <Field label="Cliente (opcional)">
          <select value={v.client_id ?? ''} onChange={(e) => set('client_id')(e.target.value || null)}>
            <option value="">—</option>
            {clients.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label=" ">
          <div className="stack" style={{ gap: 8, marginTop: 6 }}>
            <label className="check">
              <input type="checkbox" checked={!!v.recurring} onChange={(e) => set('recurring')(e.target.checked)} /> Repete todo mês
            </label>
            {!v.recurring && (
              <label className="check">
                <input type="checkbox" checked={!!v.paid} onChange={(e) => set('paid')(e.target.checked)} /> Já {v.type === 'entrada' ? 'recebido' : 'pago'}
              </label>
            )}
          </div>
        </Field>
        {v.recurring && (
          <Field label="Repetir até (opcional)">
            <input type="date" value={v.recurring_end ?? ''} onChange={(e) => set('recurring_end')(e.target.value || null)} />
          </Field>
        )}
      </div>
      {v.recurring && <div className="alert info small mt">Lançamentos recorrentes aparecem em todos os meses. Marque como pago mês a mês na lista.</div>}
    </Modal>
  )
}

function InvestmentForm({ inv, onClose }: { inv: Investment | null; onClose: () => void }) {
  const run = useRun()
  const { v, bind, set } = useForm<Partial<Investment>>(
    inv ?? { title: '', description: '', target_amount: 0, saved_amount: 0, target_date: `${addMonths(monthKey(), 6)}-01`, priority: 'media', status: 'planejado' },
  )
  const [add, setAdd] = useState(0)
  const preview = { ...(v as Investment), saved_amount: Number(v.saved_amount) || 0, target_amount: Number(v.target_amount) || 0 }
  const save = async () => {
    if (!v.title?.trim()) return
    const payload = { ...v, target_amount: Number(v.target_amount) || 0, saved_amount: Number(v.saved_amount) || 0, target_date: v.target_date || null }
    if (await run(() => (inv ? update('investments', inv.id, payload) : insert('investments', payload)), 'Investimento salvo')) onClose()
  }
  return (
    <Modal
      title={inv ? 'Editar investimento' : 'Novo investimento futuro'}
      onClose={onClose}
      footer={
        <>
          {inv && (
            <button
              className="btn danger"
              style={{ marginRight: 'auto' }}
              onClick={async () => {
                if (confirm('Excluir este investimento?') && (await run(() => remove('investments', inv.id), 'Investimento excluído'))) onClose()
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
        <Field label="O que queremos conquistar? *" full>
          <input autoFocus {...bind('title')} placeholder="Ex.: Impressora para produzir as plaquinhas" />
        </Field>
        <Field label="Por quê / detalhes" full>
          <textarea {...bind('description')} />
        </Field>
        <Field label="Valor necessário (R$)">
          <input type="number" min={0} step="0.01" {...bind('target_amount', 'number')} />
        </Field>
        <Field label="Já guardado (R$)">
          <input type="number" min={0} step="0.01" {...bind('saved_amount', 'number')} />
        </Field>
        <Field label="Até quando?">
          <input type="date" value={v.target_date ?? ''} onChange={(e) => set('target_date')(e.target.value || null)} />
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
        <Field label="Status">
          <select {...bind('status')}>
            <option value="planejado">Planejado</option>
            <option value="juntando">Juntando dinheiro</option>
            <option value="realizado">Realizado</option>
          </select>
        </Field>
        <Field label="Adicionar ao guardado">
          <div className="row">
            <input className="input" type="number" min={0} step="0.01" value={add || ''} onChange={(e) => setAdd(Number(e.target.value))} />
            <button
              type="button"
              className="btn"
              onClick={() => {
                set('saved_amount')((Number(v.saved_amount) || 0) + add)
                setAdd(0)
                if (v.status === 'planejado') set('status')('juntando')
              }}
            >
              + Somar
            </button>
          </div>
        </Field>
        <div className="full card gold" style={{ padding: 14 }}>
          <div className="row small">
            <span className="text-2">Falta juntar</span>
            <span className="spacer" />
            <b>{brl(Math.max(0, preview.target_amount - preview.saved_amount))}</b>
          </div>
          <div className="row small">
            <span className="text-2">Guardar por mês para cumprir o prazo</span>
            <span className="spacer" />
            <b className="gold-text">{brl(monthlyNeeded(preview))}</b>
          </div>
        </div>
      </div>
    </Modal>
  )
}

function ConfigForm({ onClose }: { onClose: () => void }) {
  const s = useSettings()
  const run = useRun()
  const [saldo, setSaldo] = useState(s.get('saldo_atual'))
  const [reserva, setReserva] = useState(s.get('reserva_minima'))
  const [meta, setMeta] = useState(s.get('meta_mrr'))
  return (
    <Modal
      title="Saldo, reserva e metas"
      onClose={onClose}
      footer={
        <>
          <button className="btn" onClick={onClose}>
            Cancelar
          </button>
          <button
            className="btn primary"
            onClick={async () => {
              if (await run(async () => Promise.all([s.set('saldo_atual', saldo), s.set('reserva_minima', reserva), s.set('meta_mrr', meta)]), 'Configurações salvas')) onClose()
            }}
          >
            Salvar
          </button>
        </>
      }
    >
      <div className="form">
        <Field label="Saldo atual em conta (R$)" full>
          <input type="number" step="0.01" value={saldo || ''} onChange={(e) => setSaldo(Number(e.target.value))} />
        </Field>
        <Field label="Reserva mínima que queremos manter (R$)">
          <input type="number" step="0.01" value={reserva || ''} onChange={(e) => setReserva(Number(e.target.value))} />
        </Field>
        <Field label="Meta de receita recorrente / mês (R$)">
          <input type="number" step="0.01" value={meta || ''} onChange={(e) => setMeta(Number(e.target.value))} />
        </Field>
      </div>
      <div className="small muted mt">Atualize o saldo sempre que conferirem o extrato — os cálculos de "quanto precisamos ter em conta" usam esse valor.</div>
    </Modal>
  )
}
