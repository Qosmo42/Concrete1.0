import type { Client, FinanceEntry, NfcSale } from './types'
import { monthKey } from './format'
import { nfcModelLabel } from './options'

export type FinItem = {
  key: string
  source: 'lancamento' | 'recorrente' | 'mensalidade' | 'nfc'
  type: 'entrada' | 'saida'
  description: string
  category: string
  amount: number
  date: string
  paid: boolean
  entry?: FinanceEntry // lançamento real
  template?: FinanceEntry // modelo recorrente (ocorrência virtual)
  client?: Client // mensalidade virtual
  sale?: NfcSale
}

const dayIn = (key: string, day: number) => {
  const [y, m] = key.split('-').map(Number)
  const last = new Date(y, m, 0).getDate()
  return `${key}-${String(Math.min(Math.max(1, day), last)).padStart(2, '0')}`
}

export function monthItems(key: string, entries: FinanceEntry[], clients: Client[], sales: NfcSale[]): FinItem[] {
  const items: FinItem[] = []
  const concrete = entries.filter((e) => !e.recurring && monthKey(e.due_date) === key)
  const childOf = new Set(concrete.map((e) => e.parent_id).filter(Boolean))

  for (const e of concrete)
    items.push({
      key: e.id,
      source: e.parent_id?.startsWith('client:') ? 'mensalidade' : e.parent_id ? 'recorrente' : 'lancamento',
      type: e.type,
      description: e.description,
      category: e.category,
      amount: Number(e.amount),
      date: e.due_date,
      paid: e.paid,
      entry: e,
    })

  for (const t of entries.filter((e) => e.recurring)) {
    const start = monthKey(t.due_date)
    if (key < start) continue
    if (t.recurring_end && key > monthKey(t.recurring_end)) continue
    if (childOf.has(t.id)) continue
    items.push({
      key: `r:${t.id}:${key}`,
      source: 'recorrente',
      type: t.type,
      description: t.description,
      category: t.category,
      amount: Number(t.amount),
      date: dayIn(key, Number(t.due_date.slice(8, 10))),
      paid: false,
      template: t,
    })
  }

  for (const c of clients) {
    if (c.status !== 'ativo' || !(Number(c.monthly_fee) > 0)) continue
    if (c.start_date && key < monthKey(c.start_date)) continue
    if (childOf.has(`client:${c.id}`)) continue
    items.push({
      key: `c:${c.id}:${key}`,
      source: 'mensalidade',
      type: 'entrada',
      description: `Mensalidade — ${c.name}`,
      category: 'Mensalidade',
      amount: Number(c.monthly_fee),
      date: dayIn(key, c.billing_day || 10),
      paid: false,
      client: c,
    })
  }

  for (const s of sales) {
    if (monthKey(s.date) !== key) continue
    items.push({
      key: `n:${s.id}`,
      source: 'nfc',
      type: 'entrada',
      description: `NFC ${s.quantity}× ${nfcModelLabel(s.model)} — ${s.customer_name}`,
      category: 'Plaquinhas NFC',
      amount: Number(s.quantity) * Number(s.unit_price),
      date: s.date,
      paid: s.payment_status === 'pago',
      sale: s,
    })
  }

  return items.sort((a, b) => a.date.localeCompare(b.date))
}

export function summarize(items: FinItem[]) {
  const s = { inPlanned: 0, inPaid: 0, outPlanned: 0, outPaid: 0 }
  for (const i of items) {
    if (i.type === 'entrada') {
      s.inPlanned += i.amount
      if (i.paid) s.inPaid += i.amount
    } else {
      s.outPlanned += i.amount
      if (i.paid) s.outPaid += i.amount
    }
  }
  return { ...s, balance: s.inPlanned - s.outPlanned, inPending: s.inPlanned - s.inPaid, outPending: s.outPlanned - s.outPaid }
}

export const mrr = (clients: Client[]) =>
  clients.filter((c) => c.status === 'ativo').reduce((a, c) => a + (Number(c.monthly_fee) || 0), 0)
