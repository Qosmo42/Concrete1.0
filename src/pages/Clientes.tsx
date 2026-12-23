import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { AtSign, MessageCircle, Plus, Search, Trash2, Users, Globe, Wallet, UserCheck, Nfc, CheckCircle2, Circle } from 'lucide-react'
import { PageHead } from '../components/Layout'
import { Avatar, Empty, Field, Kpi, Modal, PartnerSelect, useForm, useRun } from '../components/ui'
import { insert, remove, update, useTable } from '../lib/db'
import { brl, fmtDate, today, waLink, isoDate, parseDate } from '../lib/format'
import { PAYMENT_METHODS, SEGMENTS, SERVICES, nfcModelLabel, serviceLabel } from '../lib/options'
import { MapPreview } from '../components/MapPreview'
import { PLAN_KINDS, buildPlanEntries, type PlanInput } from '../lib/payments'
import { mrr } from '../lib/finance'
import type { Client, ClientStatus } from '../lib/types'
import { useAuth } from '../lib/auth'

const STATUS: { id: ClientStatus; label: string; cls: string }[] = [
  { id: 'ativo', label: 'Ativo', cls: 'ok' },
  { id: 'pausado', label: 'Pausado', cls: 'warn' },
  { id: 'encerrado', label: 'Encerrado', cls: 'bad' },
]

export function Clientes() {
  const { rows, loaded } = useTable('clients')
  const sales = useTable('nfc_sales').rows
  const [params, setParams] = useSearchParams()
  const [q, setQ] = useState('')
  const [status, setStatus] = useState<ClientStatus | 'todos'>('ativo')
  const [editing, setEditing] = useState<Client | 'new' | null>(null)

  useEffect(() => {
    const id = params.get('id')
    if (id && rows.length) {
      const c = rows.find((r) => r.id === id)
      if (c) setEditing(c)
      setParams({}, { replace: true })
    }
  }, [params, rows, setParams])

  const list = useMemo(() => {
    const s = q.toLowerCase()
    return rows
      .filter((c) => status === 'todos' || c.status === status)
      .filter((c) => !s || [c.name, c.contact_name, c.instagram, c.segment, c.city].some((x) => x?.toLowerCase().includes(s)))
      .sort((a, b) => a.name.localeCompare(b.name))
  }, [rows, q, status])

  const ativos = rows.filter((c) => c.status === 'ativo')
  const nfcByClient = (id: string) => sales.filter((s) => s.client_id === id).reduce((a, s) => a + Number(s.quantity), 0)

  return (
    <>
      <PageHead
        title="Clientes"
        sub="Todos os clientes da 3Sure, serviços contratados e mensalidades."
        actions={
          <button className="btn primary" onClick={() => setEditing('new')}>
            <Plus size={17} /> Novo cliente
          </button>
        }
      />

      <div className="grid kpis" style={{ marginBottom: 20 }}>
        <Kpi icon={<UserCheck size={16} />} label="Clientes ativos" value={ativos.length} sub={`${rows.length} cadastrados no total`} />
        <Kpi icon={<Wallet size={16} />} label="Receita recorrente (MRR)" value={brl(mrr(rows))} sub="soma das mensalidades ativas" highlight />
        <Kpi
          icon={<Globe size={16} />}
          label="Ticket médio"
          value={brl(ativos.length ? mrr(rows) / ativos.length : 0)}
          sub="mensalidade média por cliente"
        />
        <Kpi icon={<Nfc size={16} />} label="Com plaquinha NFC" value={ativos.filter((c) => c.services?.includes('nfc')).length} sub="clientes ativos" />
      </div>

      <div className="toolbar">
        <div className="search field">
          <Search size={16} />
          <input placeholder="Buscar por nome, contato, @instagram…" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <div className="seg">
          {[{ id: 'todos', label: 'Todos' }, ...STATUS].map((s) => (
            <button key={s.id} className={status === s.id ? 'on' : ''} onClick={() => setStatus(s.id as ClientStatus | 'todos')}>
              {s.label}
            </button>
          ))}
        </div>
      </div>

      {loaded && list.length === 0 ? (
        <div className="card">
          <Empty
            icon={<Users size={34} />}
            title={rows.length ? 'Nenhum cliente neste filtro' : 'Nenhum cliente cadastrado ainda'}
            text="Cadastre o primeiro cliente ativo da 3Sure."
            action={
              <button className="btn primary" onClick={() => setEditing('new')}>
                <Plus size={16} /> Novo cliente
              </button>
            }
          />
        </div>
      ) : (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Cliente</th>
                <th>Serviços</th>
                <th>Contato</th>
                <th className="num">Mensalidade</th>
                <th>Desde</th>
                <th>Resp.</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {list.map((c) => {
                const st = STATUS.find((s) => s.id === c.status)!
                const nfc = nfcByClient(c.id)
                return (
                  <tr key={c.id} className="clickable" onClick={() => setEditing(c)}>
                    <td>
                      <b>{c.name}</b>
                      <div className="small muted">
                        {[c.segment, c.city].filter(Boolean).join(' · ')}
                        {nfc > 0 && ` · ${nfc} NFC`}
                      </div>
                    </td>
                    <td>
                      <div className="chips" style={{ gap: 4 }}>
                        {(c.services ?? []).map((s) => (
                          <span key={s} className="badge gold">
                            {serviceLabel(s)}
                          </span>
                        ))}
                      </div>
                    </td>
                    <td onClick={(e) => e.stopPropagation()}>
                      <div className="row" style={{ gap: 6 }}>
                        <span className="small">{c.contact_name}</span>
                        {c.phone && (
                          <a className="btn icon sm" href={waLink(c.phone)} target="_blank" rel="noreferrer" title="WhatsApp">
                            <MessageCircle size={15} />
                          </a>
                        )}
                        {c.instagram && (
                          <a
                            className="btn icon sm"
                            href={`https://instagram.com/${c.instagram.replace('@', '')}`}
                            target="_blank"
                            rel="noreferrer"
                            title="AtSign"
                          >
                            <AtSign size={15} />
                          </a>
                        )}
                        {c.site_url && (
                          <a className="btn icon sm" href={c.site_url} target="_blank" rel="noreferrer" title="Site">
                            <Globe size={15} />
                          </a>
                        )}
                      </div>
                    </td>
                    <td className="num">
                      {Number(c.monthly_fee) > 0 ? (
                        <>
                          {brl(c.monthly_fee)}
                          {c.billing_day ? <div className="small muted">dia {c.billing_day}</div> : null}
                        </>
                      ) : (
                        <span className="small muted">sem mensalidade</span>
                      )}
                    </td>
                    <td className="small">{fmtDate(c.start_date, { month: 'short', year: '2-digit' })}</td>
                    <td>
                      <Avatar id={c.owner} sm />
                    </td>
                    <td>
                      <span className={`badge ${st.cls}`}>{st.label}</span>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}

      {editing && <ClientForm client={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
    </>
  )
}

export function ClientForm({ client, onClose, prefill }: { client: Client | null; onClose: () => void; prefill?: Partial<Client> }) {
  const run = useRun()
  const { partner } = useAuth()
  const { v, set, bind } = useForm<Partial<Client>>(
    client ?? {
      name: '',
      contact_name: '',
      segment: '',
      phone: '',
      email: '',
      instagram: '',
      city: 'Porto Alegre',
      services: ['site'],
      monthly_fee: 0,
      setup_fee: 0,
      start_date: today(),
      billing_day: 10,
      status: 'ativo',
      site_url: '',
      owner: partner?.id ?? null,
      notes: '',
      ...prefill,
    },
  )

  const [hasMonthly, setHasMonthly] = useState(client ? Number(client.monthly_fee) > 0 : prefill?.monthly_fee === undefined || Number(prefill.monthly_fee) > 0)
  const in30 = () => {
    const d = parseDate(today())
    d.setDate(d.getDate() + 30)
    return isoDate(d)
  }
  const [plan, setPlan] = useState<PlanInput>({
    kind: 'nenhum',
    description: '',
    total: client ? Number(client.setup_fee) || 0 : Number(prefill?.setup_fee) || 0,
    method: 'Pix',
    firstDate: today(),
    firstPaid: true,
    installments: 3,
    downAmount: 0,
    deliveryDate: in30(),
  })
  const setP = <K extends keyof PlanInput>(k: K, val: PlanInput[K]) => setPlan((p) => ({ ...p, [k]: val }))

  const entries = useTable('finance_entries').rows
  const sales = useTable('nfc_sales').rows
  const projectEntries = client
    ? entries.filter((e) => e.client_id === client.id && !e.recurring && !e.parent_id?.startsWith('client:')).sort((a, b) => a.due_date.localeCompare(b.due_date))
    : []
  const clientSales = client ? sales.filter((s) => s.client_id === client.id).sort((a, b) => a.date.localeCompare(b.date)) : []
  const payItems = [
    ...clientSales.map((s) => ({
      key: `n:${s.id}`,
      date: s.date,
      title: `Plaquinha NFC ${s.quantity}× ${nfcModelLabel(s.model)}`,
      meta: s.payment_method || '',
      amount: Number(s.quantity) * Number(s.unit_price),
      paid: s.payment_status === 'pago',
      toggle: () => update('nfc_sales', s.id, { payment_status: s.payment_status === 'pago' ? 'pendente' : 'pago' }, 'atualizou pagamento de'),
    })),
    ...projectEntries.map((e) => ({
      key: e.id,
      date: e.due_date,
      title: e.description.replace(` — ${client?.name}`, ''),
      meta: e.category,
      amount: Number(e.amount),
      paid: e.paid,
      toggle: () => update('finance_entries', e.id, { paid: !e.paid }, e.paid ? 'reabriu' : 'marcou como pago'),
    })),
  ].sort((a, b) => a.date.localeCompare(b.date))
  const payTotal = payItems.reduce((a, i) => a + i.amount, 0)
  const payDone = payItems.filter((i) => i.paid).reduce((a, i) => a + i.amount, 0)
  const preview = buildPlanEntries(plan, { id: 'x', name: v.name || 'cliente' })
  const planDesc = () =>
    plan.description ||
    (v.services ?? [])
      .filter((s) => !['nfc', 'manutencao'].includes(s))
      .map(serviceLabel)
      .join(' + ')

  const toggle = (s: string) => set('services')(v.services?.includes(s) ? v.services.filter((x) => x !== s) : [...(v.services ?? []), s])

  const save = async () => {
    if (!v.name?.trim()) return
    const usePlan = plan.kind !== 'nenhum' && plan.total > 0
    const payload = {
      ...v,
      monthly_fee: hasMonthly ? Number(v.monthly_fee) || 0 : 0,
      billing_day: hasMonthly ? Number(v.billing_day) || null : null,
      setup_fee: usePlan ? Number(client?.setup_fee || 0) + plan.total : Number(v.setup_fee) || 0,
    }
    const ok = await run(async () => {
      const saved = client ? (await update('clients', client.id, payload), { id: client.id, name: payload.name ?? client.name }) : await insert('clients', payload)
      if (usePlan) {
        for (const e of buildPlanEntries({ ...plan, description: planDesc() }, { id: saved.id, name: saved.name ?? '' })) await insert('finance_entries', e)
      }
    }, client ? 'Cliente atualizado' : 'Cliente cadastrado')
    if (ok) onClose()
  }

  return (
    <Modal
      title={client ? client.name : 'Novo cliente'}
      onClose={onClose}
      wide
      footer={
        <>
          {client && (
            <button
              className="btn danger"
              style={{ marginRight: 'auto' }}
              onClick={async () => {
                if (confirm(`Excluir o cliente "${client.name}"?`) && (await run(() => remove('clients', client.id), 'Cliente excluído'))) onClose()
              }}
            >
              <Trash2 size={16} /> Excluir
            </button>
          )}
          <button className="btn" onClick={onClose}>
            Cancelar
          </button>
          <button className="btn primary" onClick={save} disabled={!v.name?.trim()}>
            Salvar
          </button>
        </>
      }
    >
      <div className="form">
        <Field label="Nome da empresa *">
          <input autoFocus {...bind('name')} />
        </Field>
        <Field label="Segmento">
          <select {...bind('segment')}>
            <option value="">—</option>
            {SEGMENTS.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </Field>
        <Field label="Pessoa de contato">
          <input {...bind('contact_name')} />
        </Field>
        <Field label="WhatsApp / telefone">
          <input inputMode="tel" placeholder="51 99999-9999" {...bind('phone')} />
        </Field>
        <Field label="AtSign">
          <input placeholder="@empresa" {...bind('instagram')} />
        </Field>
        <Field label="E-mail">
          <input type="email" {...bind('email')} />
        </Field>
        <Field label="Cidade">
          <input {...bind('city')} />
        </Field>
        <Field label="Link do site entregue">
          <input placeholder="https://" {...bind('site_url')} />
        </Field>
        <div className="full">
          <MapPreview name={v.name} city={v.city} />
        </div>
        <Field label="Serviços contratados" full>
          <div className="chips">
            {SERVICES.map((s) => (
              <button type="button" key={s.id} className={`chip${v.services?.includes(s.id) ? ' on' : ''}`} onClick={() => toggle(s.id)}>
                {s.label}
              </button>
            ))}
          </div>
        </Field>
        <Field label="Cliente desde">
          <input type="date" {...bind('start_date')} />
        </Field>
        <Field label="Tem mensalidade?">
          <div className="seg">
            <button type="button" className={hasMonthly ? 'on' : ''} onClick={() => setHasMonthly(true)}>
              Sim
            </button>
            <button type="button" className={!hasMonthly ? 'on' : ''} onClick={() => setHasMonthly(false)}>
              Não
            </button>
          </div>
        </Field>
        {hasMonthly && (
          <>
            <Field label="Mensalidade (R$)">
              <input type="number" min={0} step="0.01" {...bind('monthly_fee', 'number')} />
            </Field>
            <Field label="Dia de cobrança">
              <input type="number" min={1} max={31} {...bind('billing_day', 'number')} />
            </Field>
          </>
        )}

        <div className="full" style={{ borderTop: '1px solid var(--border)', paddingTop: 14, marginTop: 4 }}>
          <b>Pagamentos</b>
          <div className="small muted">Valor de projetos (site, Google, sistema…) e plaquinhas deste cliente.</div>
        </div>

        {payItems.length > 0 && (
          <div className="full">
            <div className="list">
              {payItems.map((i) => (
                <div key={i.key} className="list-item">
                  <button
                    type="button"
                    className="btn icon ghost sm"
                    onClick={() => run(i.toggle)}
                    title={i.paid ? 'Marcar como pendente' : 'Marcar como recebido'}
                    style={{ color: i.paid ? 'var(--ok)' : 'var(--text-3)' }}
                  >
                    {i.paid ? <CheckCircle2 size={19} /> : <Circle size={19} />}
                  </button>
                  <div className="grow">
                    <div className="title">{i.title}</div>
                    <div className="meta">
                      {fmtDate(i.date, { day: '2-digit', month: 'short', year: '2-digit' })}
                      {i.meta && ` · ${i.meta}`}
                    </div>
                  </div>
                  <div style={{ textAlign: 'right' }}>
                    <b style={{ fontVariantNumeric: 'tabular-nums' }}>{brl(i.amount)}</b>
                    <div className={`small ${i.paid ? 'delta-up' : 'muted'}`}>{i.paid ? 'recebido' : 'a receber'}</div>
                  </div>
                </div>
              ))}
            </div>
            <div className="row small" style={{ justifyContent: 'space-between', marginTop: 8 }}>
              <span className="muted">Total {brl(payTotal)}</span>
              <span>
                <span className="delta-up">Recebido {brl(payDone)}</span> · <b>A receber {brl(payTotal - payDone)}</b>
              </span>
            </div>
          </div>
        )}

        <Field label={payItems.length ? 'Lançar novo pagamento de projeto' : 'Forma de pagamento do projeto'} full>
          <div className="chips">
            {PLAN_KINDS.map((k) => (
              <button type="button" key={k.id} className={`chip${plan.kind === k.id ? ' on' : ''}`} onClick={() => setP('kind', k.id)}>
                {k.id === 'nenhum' && payItems.length ? 'Nenhum novo' : k.label}
              </button>
            ))}
          </div>
          <div className="small muted">{PLAN_KINDS.find((k) => k.id === plan.kind)?.hint}</div>
        </Field>

        {plan.kind !== 'nenhum' && (
          <>
            <Field label="O que foi vendido">
              <input placeholder={planDesc() || 'Ex.: Site + Perfil no Google'} value={plan.description} onChange={(e) => setP('description', e.target.value)} />
            </Field>
            <Field label="Valor total do projeto (R$)">
              <input
                type="number"
                min={0}
                step="0.01"
                value={plan.total || ''}
                onChange={(e) => {
                  const t = Number(e.target.value) || 0
                  setPlan((p) => ({ ...p, total: t, downAmount: p.downAmount && p.downAmount !== p.total / 2 ? p.downAmount : t / 2 }))
                }}
              />
            </Field>
            <Field label="Meio de pagamento">
              <select value={plan.method} onChange={(e) => setP('method', e.target.value)}>
                {PAYMENT_METHODS.map((m) => (
                  <option key={m}>{m}</option>
                ))}
              </select>
            </Field>
            {plan.kind === 'parcelado' && (
              <Field label="Número de parcelas">
                <input type="number" min={2} max={48} value={plan.installments} onChange={(e) => setP('installments', Number(e.target.value) || 2)} />
              </Field>
            )}
            {plan.kind === 'entrada' && (
              <Field label="Valor da entrada (R$)">
                <input type="number" min={0} step="0.01" value={plan.downAmount || ''} onChange={(e) => setP('downAmount', Number(e.target.value) || 0)} />
              </Field>
            )}
            <Field label={plan.kind === 'avista' ? 'Data do pagamento' : plan.kind === 'parcelado' ? 'Data da 1ª parcela' : 'Data da entrada'}>
              <input type="date" value={plan.firstDate} onChange={(e) => setP('firstDate', e.target.value)} />
            </Field>
            {plan.kind === 'entrada' && (
              <Field label="Previsão de entrega (restante)">
                <input type="date" value={plan.deliveryDate} onChange={(e) => setP('deliveryDate', e.target.value)} />
              </Field>
            )}
            <label className="full row small" style={{ gap: 8 }}>
              <input type="checkbox" checked={plan.firstPaid} onChange={(e) => setP('firstPaid', e.target.checked)} />
              {plan.kind === 'avista' ? 'Já recebido' : plan.kind === 'parcelado' ? '1ª parcela já recebida' : 'Entrada já recebida'}
            </label>
            {preview.length > 0 && (
              <div className="full small muted">
                Ao salvar, entra no Financeiro:{' '}
                {preview.map((e, idx) => (
                  <span key={idx}>
                    {idx > 0 && ' · '}
                    {brl(e.amount)} em {fmtDate(e.due_date)}
                    {e.paid ? ' (recebido)' : ''}
                  </span>
                ))}
              </div>
            )}
          </>
        )}
        <Field label="Status">
          <select {...bind('status')}>
            {STATUS.map((s) => (
              <option key={s.id} value={s.id}>
                {s.label}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Sócio responsável">
          <PartnerSelect value={v.owner ?? null} onChange={set('owner')} allowNone />
        </Field>
        <Field label="Observações" full>
          <textarea placeholder="Acessos, combinados, preferências do cliente…" {...bind('notes')} />
        </Field>
      </div>
    </Modal>
  )
}
