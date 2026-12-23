// Endpoint chamado todo dia pela Vercel (ver "crons" em vercel.json).
// Envia a cada sócio um e-mail com as demandas atrasadas, de hoje e de amanhã.
//
// Variáveis de ambiente necessárias na Vercel (NUNCA com prefixo VITE_):
//   SUPABASE_SERVICE_ROLE_KEY  chave secreta do Supabase (lê as tarefas no servidor)
//   GMAIL_USER                 e-mail que envia (ex.: 3sure.equipe@gmail.com)
//   GMAIL_APP_PASSWORD         "senha de app" do Gmail (16 letras)
//   CRON_SECRET                senha qualquer que protege este endereço
// Já existentes: VITE_SUPABASE_URL
import nodemailer from 'nodemailer'
import { buildDigests, renderEmail, todayBR, type TaskRow } from './_lib/lembretes.js'

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body, null, 2), { status, headers: { 'content-type': 'application/json; charset=utf-8' } })

export async function GET(req: Request) {
  const url = new URL(req.url)
  const secret = process.env.CRON_SECRET
  const auth = req.headers.get('authorization')
  if (!secret || (auth !== `Bearer ${secret}` && url.searchParams.get('chave') !== secret)) {
    return json({ erro: 'Não autorizado' }, 401)
  }

  const supaUrl = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  const gmailUser = process.env.GMAIL_USER
  const gmailPass = process.env.GMAIL_APP_PASSWORD?.replace(/\s/g, '')
  const missing = Object.entries({ VITE_SUPABASE_URL: supaUrl, SUPABASE_SERVICE_ROLE_KEY: serviceKey, GMAIL_USER: gmailUser, GMAIL_APP_PASSWORD: gmailPass })
    .filter(([, v]) => !v)
    .map(([k]) => k)
  if (missing.length) return json({ erro: 'Faltam variáveis de ambiente na Vercel', faltando: missing }, 500)

  const today = todayBR()
  const tomorrow = new Date(Date.parse(today + 'T12:00:00Z') + 86400000).toISOString().slice(0, 10)
  const res = await fetch(
    `${supaUrl}/rest/v1/tasks?select=id,title,description,due_date,due_time,assignee,priority,category,done&done=eq.false&due_date=lte.${tomorrow}`,
    { headers: { apikey: serviceKey!, authorization: `Bearer ${serviceKey}` } },
  )
  if (!res.ok) return json({ erro: 'Falha ao ler as tarefas no Supabase', status: res.status, detalhe: await res.text() }, 502)
  const tasks = (await res.json()) as TaskRow[]

  const digests = buildDigests(tasks, today)
  const siteUrl = process.env.SITE_URL || `https://${url.host}`
  const dryRun = url.searchParams.has('simular')

  const transport = nodemailer.createTransport({ service: 'gmail', auth: { user: gmailUser, pass: gmailPass } })
  const enviados: { para: string; assunto: string }[] = []
  for (const d of digests) {
    const { subject, html, text } = renderEmail(d, siteUrl)
    if (!dryRun) {
      await transport.sendMail({ from: `3Sure · Agenda <${gmailUser}>`, to: d.partner.email, subject, html, text })
    }
    enviados.push({ para: d.partner.short, assunto: subject })
  }

  return json({ ok: true, data: today, simulacao: dryRun, tarefas_analisadas: tasks.length, emails: enviados })
}
