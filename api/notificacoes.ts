// Envia notificações no celular (Web Push). Quem chama é o próprio banco (Supabase):
//  - todo dia às 7h (pg_cron) → { modo: 'diario' }
//  - quando um sócio cria algo → { modo: 'evento', activity }
//  - botão "Enviar teste" do painel → { modo: 'teste', email }
// A chave secreta e as chaves VAPID ficam no banco (schema private); aqui não precisa configurar nada.
import webpush from 'web-push'
import { dailyNote, eventNote, partnerByEmail, PARTNERS, type Note, type Payload } from './_lib/push.js'

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body, null, 2), { status, headers: { 'content-type': 'application/json; charset=utf-8' } })

async function rpc(fn: string, args: Record<string, unknown>) {
  const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.VITE_SUPABASE_ANON_KEY
  if (!url || !key) throw new Error('Faltam VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY na Vercel')
  const r = await fetch(`${url}/rest/v1/rpc/${fn}`, {
    method: 'POST',
    headers: { apikey: key, authorization: `Bearer ${key}`, 'content-type': 'application/json' },
    body: JSON.stringify(args),
  })
  if (!r.ok) throw Object.assign(new Error(await r.text()), { status: r.status })
  return r.status === 204 ? null : r.json()
}

async function handle(input: { chave?: string; modo?: string; activity?: string; email?: string }) {
  const chave = input.chave
  if (!chave) return json({ erro: 'Não autorizado' }, 401)
  const modo = input.modo ?? 'diario'

  let d: Payload
  try {
    d = (await rpc('push_payload', { p_key: chave, p_activity: input.activity ?? null, p_email: modo === 'teste' ? input.email ?? null : null })) as Payload
  } catch (e) {
    const st = (e as { status?: number }).status
    return json({ erro: 'Falha ao ler o banco', detalhe: String((e as Error).message).slice(0, 300) }, st && st < 500 ? 401 : 502)
  }
  if (!d.vapid_private || d.vapid_private.startsWith('COLE_')) return json({ erro: 'Chave VAPID privada não configurada no banco' }, 500)
  webpush.setVapidDetails('mailto:3sure.equipe@gmail.com', d.vapid_public, d.vapid_private)

  // Quem recebe o quê
  const notes = new Map<string, Note>() // email -> nota
  if (modo === 'diario') {
    for (const p of PARTNERS) notes.set(p.email.toLowerCase(), dailyNote(d, p))
  } else if (modo === 'evento') {
    if (!d.activity) return json({ ok: true, ignorado: 'atividade não encontrada' })
    const n = eventNote(d.activity)
    if (!n) return json({ ok: true, ignorado: 'tipo sem aviso' })
    for (const p of PARTNERS) if (p.id !== d.activity.actor) notes.set(p.email.toLowerCase(), n)
  } else if (modo === 'teste') {
    const p = input.email ? partnerByEmail(input.email) : undefined
    if (!p) return json({ erro: 'Sócio não encontrado' }, 400)
    notes.set(p.email.toLowerCase(), { title: '✅ Notificações ativadas', body: `Tudo certo, ${p.short}! Todo dia às 7h chega aqui o resumo do dia.`, url: '/', tag: 'teste' })
  } else return json({ erro: 'modo inválido' }, 400)

  const enviados: { para: string; ok: boolean; erro?: string }[] = []
  for (const s of d.subs) {
    const note = notes.get(s.email.toLowerCase())
    if (!note) continue
    try {
      await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify(note), { TTL: 60 * 60 * 12, urgency: 'high' })
      enviados.push({ para: s.email, ok: true })
    } catch (e) {
      const code = (e as { statusCode?: number }).statusCode
      if (code === 404 || code === 410) await rpc('push_forget', { p_key: chave, p_endpoint: s.endpoint }).catch(() => {})
      enviados.push({ para: s.email, ok: false, erro: String(code ?? (e as Error).message) })
    }
  }
  return json({ ok: true, modo, data: d.today, enviados })
}

export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as Record<string, string>
  return handle(body)
}

export async function GET(req: Request) {
  const u = new URL(req.url)
  return handle({ chave: u.searchParams.get('chave') ?? undefined, modo: u.searchParams.get('modo') ?? 'diario', email: u.searchParams.get('email') ?? undefined })
}
