// Lógica dos lembretes por e-mail (sem dependências de servidor, fácil de testar).
import { PARTNERS, type Partner } from '../../src/config/partners.js'

export type TaskRow = {
  id: string
  title: string
  description: string | null
  due_date: string | null
  due_time: string | null
  assignee: string | null
  priority: 'baixa' | 'media' | 'alta'
  category: string | null
  done: boolean
}

export type Digest = {
  partner: Partner
  late: TaskRow[]
  today: TaskRow[]
  tomorrow: TaskRow[]
}

/** Data de hoje no fuso de Brasília (YYYY-MM-DD) */
export function todayBR(now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now)
}

export function addDays(iso: string, n: number) {
  const [y, m, d] = iso.split('-').map(Number)
  const dt = new Date(Date.UTC(y, m - 1, d + n))
  return dt.toISOString().slice(0, 10)
}

const byTime = (a: TaskRow, b: TaskRow) =>
  (a.due_date ?? '').localeCompare(b.due_date ?? '') || (a.due_time ?? '99').localeCompare(b.due_time ?? '99')

/** Separa as demandas abertas por sócio: atrasadas, hoje e amanhã. Sócios sem nada ficam de fora. */
export function buildDigests(tasks: TaskRow[], today: string): Digest[] {
  const tomorrow = addDays(today, 1)
  const open = tasks.filter((t) => !t.done && t.due_date && t.due_date <= tomorrow).sort(byTime)
  return PARTNERS.map((partner) => {
    const mine = open.filter((t) => t.assignee === partner.id || t.assignee === 'todos' || !t.assignee)
    return {
      partner,
      late: mine.filter((t) => t.due_date! < today),
      today: mine.filter((t) => t.due_date === today),
      tomorrow: mine.filter((t) => t.due_date === tomorrow),
    }
  }).filter((d) => d.late.length + d.today.length + d.tomorrow.length > 0)
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)

const fmt = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('pt-BR', { timeZone: 'UTC', day: '2-digit', month: '2-digit' })
}

const PRIO: Record<string, { label: string; color: string }> = {
  alta: { label: 'Alta', color: '#e5574f' },
  media: { label: 'Média', color: '#e3a33a' },
  baixa: { label: 'Baixa', color: '#8e8e93' },
}

function section(title: string, color: string, list: TaskRow[]) {
  if (!list.length) return ''
  const rows = list
    .map((t) => {
      const p = PRIO[t.priority] ?? PRIO.media
      const when = `${fmt(t.due_date!)}${t.due_time ? ' · ' + t.due_time.slice(0, 5) : ''}`
      const who = t.assignee === 'todos' ? ' · Todos os sócios' : ''
      return `
      <tr><td style="padding:12px 16px;border-bottom:1px solid #26262a;">
        <div style="font-size:15px;font-weight:700;color:#f4f1ea;">${esc(t.title)}</div>
        <div style="font-size:12px;color:#9a968e;margin-top:4px;">
          <span style="color:${p.color};">●</span> ${p.label} · ${when}${t.category ? ' · ' + esc(t.category) : ''}${who}
        </div>
        ${t.description ? `<div style="font-size:13px;color:#b9b5ac;margin-top:6px;">${esc(t.description.slice(0, 200))}</div>` : ''}
      </td></tr>`
    })
    .join('')
  return `
  <div style="margin:22px 0 8px;font-size:11px;font-weight:800;letter-spacing:2px;text-transform:uppercase;color:${color};">${title} (${list.length})</div>
  <table width="100%" cellpadding="0" cellspacing="0" style="background:#121213;border:1px solid #26262a;border-radius:12px;border-collapse:separate;overflow:hidden;">${rows}</table>`
}

export function renderEmail(d: Digest, siteUrl: string) {
  const total = d.late.length + d.today.length + d.tomorrow.length
  const subjectParts = []
  if (d.late.length) subjectParts.push(`${d.late.length} atrasada${d.late.length > 1 ? 's' : ''}`)
  if (d.today.length) subjectParts.push(`${d.today.length} para hoje`)
  if (d.tomorrow.length) subjectParts.push(`${d.tomorrow.length} para amanhã`)
  const subject = `⏰ 3Sure · ${subjectParts.join(', ')}`

  const html = `<!doctype html><html><body style="margin:0;background:#050505;font-family:Arial,Helvetica,sans-serif;">
  <div style="max-width:560px;margin:0 auto;padding:28px 18px;">
    <div style="text-align:center;padding-bottom:18px;border-bottom:1px solid #26262a;">
      <img src="${siteUrl}/logo-full-t.png" alt="3Sure" width="180" style="width:180px;height:auto;">
    </div>
    <h1 style="font-size:20px;color:#f4f1ea;margin:24px 0 6px;font-weight:700;">Bom dia, <span style="color:#e6c06a;">${esc(d.partner.short)}</span>!</h1>
    <p style="color:#b9b5ac;font-size:14px;margin:0;">Você tem <b style="color:#f4f1ea;">${total} ${total === 1 ? 'demanda' : 'demandas'}</b> no radar da agenda.</p>
    ${section('⚠ Atrasadas', '#e5574f', d.late)}
    ${section('Hoje', '#e6c06a', d.today)}
    ${section('Amanhã', '#b9b5ac', d.tomorrow)}
    <div style="text-align:center;margin:28px 0 10px;">
      <a href="${siteUrl}/agenda" style="display:inline-block;background:#d8a94e;background-image:linear-gradient(135deg,#8a5e1e,#d8a94e 30%,#fbeec0 50%,#d4a24c 70%,#8a5e1e);color:#1a1206;text-decoration:none;font-weight:800;padding:13px 26px;border-radius:10px;font-size:14px;">Abrir a agenda</a>
    </div>
    <p style="text-align:center;color:#6f6c66;font-size:11px;letter-spacing:3px;margin-top:28px;">TECNOLOGIA E INOVAÇÃO</p>
  </div></body></html>`

  const text = [
    `Bom dia, ${d.partner.short}! Você tem ${total} demanda(s) no radar:`,
    ...(['late', 'today', 'tomorrow'] as const).flatMap((k) => {
      const list = d[k]
      if (!list.length) return []
      const t = k === 'late' ? 'ATRASADAS' : k === 'today' ? 'HOJE' : 'AMANHÃ'
      return [``, t, ...list.map((x) => `- ${x.title} (${fmt(x.due_date!)}${x.due_time ? ' ' + x.due_time.slice(0, 5) : ''})`)]
    }),
    ``,
    `Abrir a agenda: ${siteUrl}/agenda`,
  ].join('\n')

  return { subject, html, text }
}
