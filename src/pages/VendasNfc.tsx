import { useMemo, useState } from 'react'
import { CheckCircle2, Clock, Nfc, Plus, Trash2, TrendingUp, Coins, Package, Bookmark, CalendarClock, X } from 'lucide-react'
import { PageHead } from '../components/Layout'
import { Avatar, Empty, Field, Kpi, Modal, PartnerSelect, useForm, useRun } from '../components/ui'
import { BarChart } from '../components/BarChart'
import { MapPreview } from '../components/MapPreview'
import { insert, remove, update, useTable } from '../lib/db'
import { addMonths, brl, brlShort, fmtDate, monthKey, monthLabel, MONTHS, relDay, today, waLink } from '../lib/format'
import { NFC_MODELS, PAYMENT_METHODS, nfcModelLabel } from '../lib/options'
import type { Lead, NfcSale } from '../lib/types'
import { useAuth } from '../lib/auth'

const total = (s: NfcSale) => Number(s.quantity) * Number(s.unit_price)
// Pré-vendas ficam na Prospecção (tabela leads), marcadas na 1ª linha das observações.
const PRE_TAG = 'Pré-venda NFC'
export const isPreSale = (l: Lead) => (l.notes ?? '').startsWith(PRE_TAG)
const parsePre = (l: Lead) => {
  const [first, ...rest] = (l.notes ?? '').split('\n')
  const m = first.match(/·\s*(\d+)×\s*(.+?)(?:\s+·\s+em\s+(.+))?$/)
  const model = NFC_MODELS.find((x) => x.label === m?.[2]?.trim())?.id ?? 'google'
  return { quantity: Number(m?.[1]) || 1, model, city: m?.[3]?.trim() ?? '', notes: rest.join('\n').trim() }
}

const profit = (s: NfcSale) => Number(s.quantity) * (Number(s.unit_price) - Number(s.unit_cost))

export function VendasNfc() {
  const { rows, loaded } = useTable('nfc_sales')
  const run = useRun()
  const [month, setMonth] = useState(monthKey())
  const [editing, setEditing] = useState<NfcSale | 'new' | null>(null)
  const [preEditing, setPreEditing] = useState<Lead | 'new' | null>(null)
  const [converting, setConverting] = useState<Lead | null>(null)
  const leads = useTable('leads').rows
  const preSales = leads
    .filter((l) => isPreSale(l) && !['fechado', 'perdido'].includes(l.stage))
    .sort((a, b) => (a.next_action_date ?? '9999').localeCompare(b.next_action_date ?? '9999'))

  const inMonth = rows.filter((s) => monthKey(s.date) === month).sort((a, b) => b.date.localeCompare(a.date))
  const sum = (list: NfcSale[], f: (s: NfcSale) => number) => list.reduce((a, s) => a + f(s), 0)
  const prev = rows.filter((s) => monthKey(s.date) === addMonths(month, -1))

  const chart = useMemo(
    () =>
      Array.from({ length: 6 }, (_, i) => {
        const k = addMonths(month, i - 5)
        const l = rows.filter((s) => monthKey(s.date) === k)
        return { label: MONTHS[Number(k.slice(5)) - 1], values: { fat: sum(l, total) } }
      }),
    [rows, month],
  )

  const byModel = useMemo(() => {
    const m = new Map<string, number>()
    rows.forEach((s) => m.set(s.model, (m.get(s.model) ?? 0) + Number(s.quantity)))
    return [...m.entries()].sort((a, b) => b[1] - a[1])
  }, [rows])
  const maxModel = Math.max(1, ...byModel.map((x) => x[1]))

  const fat = sum(inMonth, total)
  const fatPrev = sum(prev, total)
  const pend = rows.filter((s) => s.payment_status === 'pendente')

  return (
    <>
      <PageHead
        title="Vendas de plaquinhas NFC"
        sub="Registre cada venda e acompanhe faturamento, lucro e o que falta receber."
        actions={
          <>
            <div className="seg">
              <button onClick={() => setMonth(addMonths(month, -1))}>‹</button>
              <button className="on" onClick={() => setMonth(monthKey())}>
                {monthLabel(month)}
              </button>
              <button onClick={() => setMonth(addMonths(month, 1))}>›</button>
            </div>
            <button className="btn" onClick={() => setPreEditing('new')}>
              <Bookmark size={16} /> Registrar pré-venda
            </button>
            <button className="btn primary" onClick={() => setEditing('new')}>
              <Plus size={17} /> Registrar venda
            </button>
          </>
        }
      />

      {preSales.length > 0 && (
        <div className="card" style={{ marginBottom: 20 }}>
          <h3>
            <Bookmark size={16} /> Pré-vendas — possíveis vendas
            <span className="link" style={{ color: 'var(--text-2)' }}>
              {preSales.length} {preSales.length === 1 ? 'estabelecimento' : 'estabelecimentos'}
            </span>
          </h3>
          <div className="list">
            {preSales.map((l) => {
              const pr = parsePre(l)
              const late = l.next_action_date && l.next_action_date <= today()
              return (
                <div key={l.id} className="list-item">
                  <div className="grow clickable" onClick={() => setPreEditing(l)}>
                    <div className="title">{l.business}</div>
                    <div className="meta">
                      {pr.quantity}× {nfcModelLabel(pr.model)}
                      {pr.city && ` · ${pr.city}`}
                      {Number(l.estimated_value) > 0 && ` · ${brl(l.estimated_value)}`}
                      {pr.notes && ` · ${pr.notes.split('\n')[0]}`}
                    </div>
                  </div>
                  <div className="small" style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                    <span className={late ? 'delta-down' : 'muted'}>
                      <CalendarClock size={12} style={{ verticalAlign: -1 }} /> {l.next_action_date ? `Voltar: ${relDay(l.next_action_date).toLowerCase()}` : 'sem data'}
                    </span>
                    <div className="row" style={{ gap: 6, justifyContent: 'flex-end', marginTop: 4 }}>
                      {l.phone && (
                        <a className="btn sm" href={waLink(l.phone)} target="_blank" rel="noreferrer">
                          WhatsApp
                        </a>
                      )}
                      <button className="btn sm primary" onClick={() => setConverting(l)}>
                        Virou venda
                      </button>
                      <button
                        className="btn icon sm ghost"
                        title="Não vai rolar"
                        onClick={() => confirm(`Marcar "${l.business}" como perdida?`) && run(() => update('leads', l.id, { stage: 'perdido' }, 'marcou como perdida'), 'Pré-venda arquivada')}
                      >
                        <X size={15} />
                      </button>
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      )}

      <div className="grid kpis" style={{ marginBottom: 20 }}>
        <Kpi icon={<Package size={16} />} label="Plaquinhas vendidas" value={sum(inMonth, (s) => Number(s.quantity))} sub={`${inMonth.length} ${inMonth.length === 1 ? 'venda' : 'vendas'} no mês`} />
        <Kpi
          icon={<Coins size={16} />}
          label="Faturamento do mês"
          value={brl(fat)}
          highlight
          sub={
            fatPrev > 0 ? (
              <span className={fat >= fatPrev ? 'delta-up' : 'delta-down'}>
                {fat >= fatPrev ? '▲' : '▼'} {Math.abs(Math.round(((fat - fatPrev) / fatPrev) * 100))}% vs. mês anterior
              </span>
            ) : (
              'sem vendas no mês anterior'
            )
          }
        />
        <Kpi icon={<TrendingUp size={16} />} label="Lucro estimado" value={brl(sum(inMonth, profit))} sub={fat ? `margem de ${Math.round((sum(inMonth, profit) / fat) * 100)}%` : 'preço − custo'} />
        <Kpi icon={<Clock size={16} />} label="A receber (todas)" value={brl(sum(pend, total))} sub={`${pend.length} ${pend.length === 1 ? 'venda pendente' : 'vendas pendentes'}`} />
      </div>

      <div className="grid two" style={{ marginBottom: 20 }}>
        <div className="card">
          <h3>Faturamento — últimos 6 meses</h3>
          <BarChart data={chart} series={[{ key: 'fat', label: 'Faturamento', color: 'var(--series-1)' }]} format={brl} />
        </div>
        <div className="card">
          <h3>Modelos mais vendidos</h3>
          {byModel.length === 0 && <div className="muted small">Sem vendas ainda.</div>}
          <div className="stack" style={{ gap: 12 }}>
            {byModel.slice(0, 6).map(([m, q]) => (
              <div key={m}>
                <div className="row small" style={{ marginBottom: 5 }}>
                  <b>{nfcModelLabel(m)}</b>
                  <span className="spacer" />
                  <span className="text-2">{q} un.</span>
                </div>
                <div className="progress">
                  <i style={{ width: `${(q / maxModel) * 100}%` }} />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {loaded && inMonth.length === 0 ? (
        <div className="card">
          <Empty
            icon={<Nfc size={34} />}
            title={`Nenhuma venda em ${monthLabel(month)}`}
            action={
              <button className="btn primary" onClick={() => setEditing('new')}>
                <Plus size={16} /> Registrar venda
              </button>
            }
          />
        </div>
      ) : (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Data</th>
                <th>Cliente</th>
                <th>Modelo</th>
                <th className="num">Qtd</th>
                <th className="num">Valor un.</th>
                <th className="num">Total</th>
                <th className="num">Lucro</th>
                <th>Vendedor</th>
                <th>Pagamento</th>
              </tr>
            </thead>
            <tbody>
              {inMonth.map((s) => (
                <tr key={s.id} className="clickable" onClick={() => setEditing(s)}>
                  <td className="small">{fmtDate(s.date)}</td>
                  <td>
                    <b>{s.customer_name}</b>
                  </td>
                  <td>{nfcModelLabel(s.model)}</td>
                  <td className="num">{s.quantity}</td>
                  <td className="num">{brl(s.unit_price)}</td>
                  <td className="num">
                    <b>{brl(total(s))}</b>
                  </td>
                  <td className="num">{brl(profit(s))}</td>
                  <td>
                    <Avatar id={s.seller} sm />
                  </td>
                  <td onClick={(e) => e.stopPropagation()}>
                    <button
                      className={`badge ${s.payment_status === 'pago' ? 'ok' : 'warn'}`}
                      style={{ cursor: 'pointer' }}
                      title="Clique para alternar"
                      onClick={() =>
                        run(() => update('nfc_sales', s.id, { payment_status: s.payment_status === 'pago' ? 'pendente' : 'pago' }, 'atualizou pagamento de'))
                      }
                    >
                      {s.payment_status === 'pago' ? <CheckCircle2 size={12} /> : <Clock size={12} />}
                      {s.payment_status === 'pago' ? 'Pago' : 'Pendente'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <td colSpan={3}>Total do mês</td>
                <td className="num">{sum(inMonth, (s) => Number(s.quantity))}</td>
                <td />
                <td className="num">{brl(fat)}</td>
                <td className="num">{brl(sum(inMonth, profit))}</td>
                <td colSpan={2} className="small muted">
                  {brlShort(fat)} faturado
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}

      {editing && <SaleForm sale={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
      {preEditing && <PreSaleForm lead={preEditing === 'new' ? null : preEditing} onClose={() => setPreEditing(null)} />}
      {converting && (
        <SaleForm
          sale={null}
          fromLead={converting}
          onClose={() => setConverting(null)}
        />
      )}
    </>
  )
}

function SaleForm({ sale, onClose, fromLead }: { sale: NfcSale | null; onClose: () => void; fromLead?: Lead }) {
  const pre = fromLead ? parsePre(fromLead) : null
  const run = useRun()
  const { partner } = useAuth()
  const clients = useTable('clients').rows
  const { v, set, bind, setV } = useForm<Partial<NfcSale>>(
    sale ?? {
      client_id: null,
      customer_name: '',
      date: today(),
      quantity: 1,
      model: 'google',
      unit_price: 0,
      unit_cost: 0,
      payment_status: 'pago',
      payment_method: 'Pix',
      seller: partner?.id ?? null,
      notes: '',
      ...(fromLead && pre
        ? {
            customer_name: fromLead.business,
            quantity: pre.quantity,
            model: pre.model,
            unit_price: pre.quantity ? Number(fromLead.estimated_value) / pre.quantity || 0 : 0,
            notes: pre.notes,
          }
        : {}),
    },
  )
  const t = (Number(v.quantity) || 0) * (Number(v.unit_price) || 0)
  const p = (Number(v.quantity) || 0) * ((Number(v.unit_price) || 0) - (Number(v.unit_cost) || 0))

  const save = async () => {
    if (!v.customer_name?.trim()) return
    const payload = { ...v, quantity: Number(v.quantity) || 1, unit_price: Number(v.unit_price) || 0, unit_cost: Number(v.unit_cost) || 0 }
    const ok = await run(async () => {
      if (sale) await update('nfc_sales', sale.id, payload)
      else {
        await insert('nfc_sales', payload)
        if (fromLead) await update('leads', fromLead.id, { stage: 'fechado' }, 'fechou')
      }
    }, sale ? 'Venda atualizada' : fromLead ? 'Pré-venda virou venda!' : 'Venda registrada')
    if (ok) onClose()
  }

  return (
    <Modal
      title={sale ? 'Editar venda' : 'Registrar venda de NFC'}
      onClose={onClose}
      footer={
        <>
          {sale && (
            <button
              className="btn danger"
              style={{ marginRight: 'auto' }}
              onClick={async () => {
                if (confirm('Excluir esta venda?') && (await run(() => remove('nfc_sales', sale.id), 'Venda excluída'))) onClose()
              }}
            >
              <Trash2 size={16} /> Excluir
            </button>
          )}
          <button className="btn" onClick={onClose}>
            Cancelar
          </button>
          <button className="btn primary" onClick={save} disabled={!v.customer_name?.trim()}>
            Salvar
          </button>
        </>
      }
    >
      <div className="form">
        <Field label="Cliente cadastrado">
          <select
            value={v.client_id ?? ''}
            onChange={(e) => {
              const c = clients.find((x) => x.id === e.target.value)
              setV((s) => ({ ...s, client_id: c?.id ?? null, customer_name: c?.name ?? s.customer_name }))
            }}
          >
            <option value="">— Venda avulsa —</option>
            {clients
              .slice()
              .sort((a, b) => a.name.localeCompare(b.name))
              .map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
          </select>
        </Field>
        <Field label="Nome do comprador *">
          <input {...bind('customer_name')} />
        </Field>
        <Field label="Data">
          <input type="date" {...bind('date')} />
        </Field>
        <Field label="Modelo da plaquinha">
          <select {...bind('model')}>
            {NFC_MODELS.map((m) => (
              <option key={m.id} value={m.id}>
                {m.label}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Quantidade">
          <input type="number" min={1} {...bind('quantity', 'number')} />
        </Field>
        <Field label="Preço de venda por unidade (R$)">
          <input type="number" min={0} step="0.01" {...bind('unit_price', 'number')} />
        </Field>
        <Field label="Custo por unidade (R$)">
          <input type="number" min={0} step="0.01" {...bind('unit_cost', 'number')} />
        </Field>
        <Field label="Vendido por">
          <PartnerSelect value={v.seller ?? null} onChange={set('seller')} />
        </Field>
        <Field label="Pagamento">
          <select {...bind('payment_status')}>
            <option value="pago">Pago</option>
            <option value="pendente">Pendente</option>
          </select>
        </Field>
        <Field label="Forma de pagamento">
          <select {...bind('payment_method')}>
            {PAYMENT_METHODS.map((m) => (
              <option key={m}>{m}</option>
            ))}
          </select>
        </Field>
        <Field label="Observações" full>
          <textarea placeholder="Link programado na placa, cor, entrega…" {...bind('notes')} />
        </Field>
        <div className="full card gold" style={{ padding: 14 }}>
          <div className="row">
            <span className="text-2">Total da venda</span>
            <span className="spacer" />
            <b style={{ fontSize: 18 }}>{brl(t)}</b>
          </div>
          <div className="row small">
            <span className="muted">Lucro estimado</span>
            <span className="spacer" />
            <span className={p >= 0 ? 'delta-up' : 'delta-down'}>{brl(p)}</span>
          </div>
        </div>
      </div>
    </Modal>
  )
}

function PreSaleForm({ lead, onClose }: { lead: Lead | null; onClose: () => void }) {
  const run = useRun()
  const { partner } = useAuth()
  const pre = lead ? parsePre(lead) : { quantity: 1, model: 'google', city: 'Porto Alegre', notes: '' }
  const [f, setF] = useState({
    business: lead?.business ?? '',
    contact_name: lead?.contact_name ?? '',
    phone: lead?.phone ?? '',
    instagram: lead?.instagram ?? '',
    model: pre.model,
    quantity: pre.quantity,
    city: pre.city,
    estimated_value: Number(lead?.estimated_value) || 0,
    next_action_date: lead?.next_action_date ?? '',
    owner: lead?.owner ?? partner?.id ?? null,
    notes: pre.notes,
  })
  const set = <K extends keyof typeof f>(k: K, val: (typeof f)[K]) => setF((s) => ({ ...s, [k]: val }))

  const save = async () => {
    if (!f.business.trim()) return
    const header = `${PRE_TAG} · ${Math.max(1, Number(f.quantity) || 1)}× ${nfcModelLabel(f.model)}${f.city.trim() ? ` · em ${f.city.trim()}` : ''}`
    const payload: Partial<Lead> = {
      business: f.business.trim(),
      contact_name: f.contact_name,
      phone: f.phone,
      instagram: f.instagram,
      estimated_value: Number(f.estimated_value) || 0,
      next_action_date: f.next_action_date || null,
      owner: f.owner,
      notes: f.notes.trim() ? `${header}\n${f.notes.trim()}` : header,
    }
    const ok = await run(
      () => (lead ? update('leads', lead.id, payload) : insert('leads', { ...payload, segment: '', stage: 'respondeu' })),
      lead ? 'Pré-venda atualizada' : 'Pré-venda registrada',
    )
    if (ok) onClose()
  }

  return (
    <Modal
      title={lead ? 'Editar pré-venda' : 'Registrar pré-venda'}
      onClose={onClose}
      footer={
        <>
          {lead && (
            <button
              className="btn danger"
              style={{ marginRight: 'auto' }}
              onClick={async () => {
                if (confirm('Excluir esta pré-venda?') && (await run(() => remove('leads', lead.id), 'Pré-venda excluída'))) onClose()
              }}
            >
              <Trash2 size={16} /> Excluir
            </button>
          )}
          <button className="btn" onClick={onClose}>
            Cancelar
          </button>
          <button className="btn primary" onClick={save} disabled={!f.business.trim()}>
            Salvar
          </button>
        </>
      }
    >
      <div className="small muted" style={{ marginBottom: 14 }}>
        Para não esquecer quem se interessou mas pediu para voltar depois. Não entra no faturamento. Também aparece na Prospecção e no Painel, com lembrete na data de retorno.
      </div>
      <div className="form">
        <Field label="Estabelecimento *">
          <input autoFocus value={f.business} onChange={(e) => set('business', e.target.value)} />
        </Field>
        <Field label="Cidade">
          <input value={f.city} onChange={(e) => set('city', e.target.value)} />
        </Field>
        <div className="full">
          <MapPreview name={f.business} city={f.city} />
        </div>
        <Field label="Pessoa de contato">
          <input value={f.contact_name} onChange={(e) => set('contact_name', e.target.value)} />
        </Field>
        <Field label="WhatsApp / telefone">
          <input inputMode="tel" placeholder="51 99999-9999" value={f.phone} onChange={(e) => set('phone', e.target.value)} />
        </Field>
        <Field label="Instagram">
          <input placeholder="@empresa" value={f.instagram} onChange={(e) => set('instagram', e.target.value)} />
        </Field>
        <Field label="Modelo de interesse">
          <select value={f.model} onChange={(e) => set('model', e.target.value)}>
            {NFC_MODELS.map((m) => (
              <option key={m.id} value={m.id}>
                {m.label}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Quantidade prevista">
          <input type="number" min={1} value={f.quantity} onChange={(e) => set('quantity', Number(e.target.value) || 1)} />
        </Field>
        <Field label="Valor estimado total (R$)">
          <input type="number" min={0} step="0.01" value={f.estimated_value || ''} onChange={(e) => set('estimated_value', Number(e.target.value) || 0)} />
        </Field>
        <Field label="Voltar em">
          <input type="date" value={f.next_action_date} onChange={(e) => set('next_action_date', e.target.value)} />
        </Field>
        <Field label="Responsável">
          <PartnerSelect value={f.owner} onChange={(val) => set('owner', val)} />
        </Field>
        <Field label="Observações" full>
          <textarea placeholder="Ex.: cliente se interessou, pediu para voltar ano que vem." value={f.notes} onChange={(e) => set('notes', e.target.value)} />
        </Field>
      </div>
    </Modal>
  )
}
