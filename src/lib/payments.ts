// Planos de pagamento de projetos (site, Google, sistema…) — separados da mensalidade.
// Cada parcela vira um lançamento em "Financeiro" ligado ao cliente.
import type { FinanceEntry } from './types'
import { addMonths } from './format'

export type PlanKind = 'nenhum' | 'avista' | 'parcelado' | 'entrada'

export const PLAN_KINDS: { id: PlanKind; label: string; hint: string }[] = [
  { id: 'nenhum', label: 'Sem valor de projeto', hint: 'Só mensalidade ou serviço já pago em outro lugar.' },
  { id: 'avista', label: 'À vista', hint: 'Um pagamento único.' },
  { id: 'parcelado', label: 'Parcelado', hint: 'Valor dividido em parcelas mensais.' },
  { id: 'entrada', label: 'Entrada + restante na entrega', hint: 'Parte agora (ex.: 50%) e o resto quando o projeto for entregue.' },
]

export type PlanInput = {
  kind: PlanKind
  description: string // ex.: "Site + Perfil no Google"
  total: number
  method: string
  firstDate: string // data do pagamento à vista / 1ª parcela / entrada
  firstPaid: boolean // à vista, 1ª parcela ou entrada já recebida
  installments: number
  downAmount: number // valor da entrada
  deliveryDate: string // previsão de entrega (restante)
}

const round2 = (n: number) => Math.round(n * 100) / 100

const sameDayNextMonths = (date: string, n: number) => `${addMonths(date.slice(0, 7), n)}-${date.slice(8, 10)}`

/** Gera os lançamentos (entradas) do plano. */
export function buildPlanEntries(p: PlanInput, client: { id: string; name: string }): Partial<FinanceEntry>[] {
  const base = {
    type: 'entrada' as const,
    category: 'Projeto / Site',
    recurring: false,
    recurring_end: null,
    parent_id: null,
    client_id: client.id,
  }
  const what = `${p.description || 'Projeto'} — ${client.name}`
  const via = p.method ? ` (${p.method})` : ''
  const total = round2(p.total)
  if (p.kind === 'nenhum' || !(total > 0)) return []

  if (p.kind === 'avista')
    return [{ ...base, description: `${what} · à vista${via}`, amount: total, due_date: p.firstDate, paid: p.firstPaid }]

  if (p.kind === 'parcelado') {
    const n = Math.max(2, Math.floor(p.installments) || 2)
    const each = Math.floor((total / n) * 100) / 100
    return Array.from({ length: n }, (_, i) => ({
      ...base,
      description: `${what} · parcela ${i + 1}/${n}${via}`,
      amount: i === n - 1 ? round2(total - each * (n - 1)) : each,
      due_date: sameDayNextMonths(p.firstDate, i),
      paid: i === 0 ? p.firstPaid : false,
    }))
  }

  // entrada + restante na entrega
  const down = round2(Math.min(Math.max(0, p.downAmount), total))
  const pct = Math.round((down / total) * 100)
  const out: Partial<FinanceEntry>[] = [
    { ...base, description: `${what} · entrada ${pct}%${via}`, amount: down, due_date: p.firstDate, paid: p.firstPaid },
  ]
  if (total - down > 0)
    out.push({
      ...base,
      description: `${what} · restante na entrega`,
      amount: round2(total - down),
      due_date: p.deliveryDate || p.firstDate,
      paid: false,
    })
  return out
}
