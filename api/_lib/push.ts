// Monta os textos das notificações no celular (sem dependências de servidor).
import { PARTNERS, partnerById, type Partner } from '../../src/config/partners.js'
import { addDays } from './lembretes.js'

export type Payload = {
  today: string
  vapid_public: string
  vapid_private: string
  site_url: string
  subs: { email: string; endpoint: string; p256dh: string; auth: string }[]
  tasks: { title: string; due_date: string; due_time: string | null; assignee: string | null; priority: string }[]
  leads: { business: string; owner: string | null; next_action_date: string }[]
  receivables: { description: string; amount: number; due_date: string }[]
  billing: { name: string; monthly_fee: number; owner: string | null }[]
  ideas: { title: string }[]
  activity: { actor: string; action: string; entity: string; label: string } | null
}

export type Note = { title: string; body: string; url: string; tag: string }

const brl = (n: number) => Number(n || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
const mineOrAll = (owner: string | null, p: Partner) => !owner || owner === 'todos' || owner === p.id
const list = (xs: string[], max = 3) => xs.slice(0, max).join(', ') + (xs.length > max ? ` +${xs.length - max}` : '')

/** Resumo do dia de um sócio. */
export function dailyNote(d: Payload, p: Partner): Note {
  const today = d.today
  const week = addDays(today, 6)
  const tasks = d.tasks.filter((t) => mineOrAll(t.assignee, p))
  const late = tasks.filter((t) => t.due_date < today)
  const now = tasks
    .filter((t) => t.due_date === today)
    .sort((a, b) => (a.due_time ?? '99').localeCompare(b.due_time ?? '99'))
  const next = tasks.filter((t) => t.due_date > today && t.due_date <= week)
  const leads = d.leads.filter((l) => mineOrAll(l.owner, p))
  const billing = d.billing.filter((c) => mineOrAll(c.owner, p))

  const lines: string[] = []
  if (now.length) lines.push(`📌 Hoje: ${list(now.map((t) => (t.due_time ? t.due_time.slice(0, 5) + ' ' : '') + t.title))}`)
  if (late.length) lines.push(`⚠️ Atrasadas: ${list(late.map((t) => t.title))}`)
  if (leads.length) lines.push(`📞 Retornar: ${list(leads.map((l) => l.business))}`)
  if (billing.length) lines.push(`💰 Cobrar hoje: ${list(billing.map((c) => `${c.name} (${brl(c.monthly_fee)})`))}`)
  if (d.receivables.length)
    lines.push(`💵 A receber: ${d.receivables.length} pagamento(s), ${brl(d.receivables.reduce((a, r) => a + Number(r.amount), 0))}`)
  if (d.ideas.length) lines.push(`💡 Ideia pra hoje: ${list(d.ideas.map((i) => i.title), 2)}`)
  if (next.length) lines.push(`🗓️ Próximos 7 dias: ${next.length} tarefa(s)`)
  if (!lines.length) lines.push('Nada marcado para hoje. Bom dia de vendas! 🚀')

  return { title: `☀️ Bom dia, ${p.short}!`, body: lines.join('\n'), url: '/', tag: `resumo-${today}` }
}

const EVENT: Record<string, { icon: string; what: string; url: string }> = {
  nfc_sales: { icon: '💰', what: 'registrou uma venda de NFC', url: '/nfc' },
  clients: { icon: '🤝', what: 'cadastrou um cliente', url: '/clientes' },
  tasks: { icon: '📌', what: 'criou uma tarefa', url: '/agenda' },
  sites: { icon: '🌐', what: 'cadastrou um site', url: '/sites' },
  leads: { icon: '🎯', what: 'registrou um possível cliente', url: '/prospeccao' },
}

/** Aviso na hora quando um sócio cria algo. Retorna null se não for para avisar. */
export function eventNote(a: NonNullable<Payload['activity']>): Note | null {
  const e = EVENT[a.entity]
  if (!e) return null
  const who = partnerById(a.actor)?.short ?? 'Alguém'
  if (a.action === 'fechou') return { title: `🎉 ${who} fechou uma venda!`, body: a.label, url: e.url, tag: `ev-${Date.now()}` }
  return { title: `${e.icon} ${who} ${e.what}`, body: a.label, url: e.url, tag: `ev-${Date.now()}` }
}

export const partnerByEmail = (email: string) => PARTNERS.find((p) => p.email.toLowerCase() === email.toLowerCase())
export { PARTNERS }
