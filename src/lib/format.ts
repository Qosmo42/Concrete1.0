export const brl = (v: number | null | undefined) =>
  (Number(v) || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })

export const brlShort = (v: number) => {
  const n = Number(v) || 0
  if (Math.abs(n) >= 1000) return 'R$ ' + (n / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + ' mil'
  return brl(n)
}

/** Data local em YYYY-MM-DD */
export const isoDate = (d: Date = new Date()) => {
  const z = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}`
}
export const today = () => isoDate()
export const monthKey = (d: string | Date = new Date()) => (typeof d === 'string' ? d.slice(0, 7) : isoDate(d).slice(0, 7))

export const parseDate = (s: string) => {
  const [y, m, d] = s.slice(0, 10).split('-').map(Number)
  return new Date(y, (m || 1) - 1, d || 1)
}

export const fmtDate = (s?: string | null, opts: Intl.DateTimeFormatOptions = { day: '2-digit', month: 'short' }) =>
  s ? parseDate(s).toLocaleDateString('pt-BR', opts).replace('.', '') : '—'

export const fmtDateLong = (s?: string | null) =>
  fmtDate(s, { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' })

export const MONTHS = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez']
export const MONTHS_LONG = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro']

export const monthLabel = (key: string, long = true) => {
  const [y, m] = key.split('-').map(Number)
  return `${(long ? MONTHS_LONG : MONTHS)[m - 1]} ${y}`
}

export const addMonths = (key: string, n: number) => {
  const [y, m] = key.split('-').map(Number)
  const d = new Date(y, m - 1 + n, 1)
  return monthKey(d)
}

export const monthsBetween = (fromKey: string, toKey: string) => {
  const [y1, m1] = fromKey.split('-').map(Number)
  const [y2, m2] = toKey.split('-').map(Number)
  return (y2 - y1) * 12 + (m2 - m1)
}

export const daysUntil = (s: string) => {
  const a = parseDate(today()).getTime()
  const b = parseDate(s).getTime()
  return Math.round((b - a) / 86400000)
}

export const relDay = (s?: string | null) => {
  if (!s) return 'Sem data'
  const d = daysUntil(s)
  if (d === 0) return 'Hoje'
  if (d === 1) return 'Amanhã'
  if (d === -1) return 'Ontem'
  if (d < 0) return `${-d} dias atrás`
  if (d < 7) return `Em ${d} dias`
  return fmtDate(s)
}

export const timeAgo = (iso: string) => {
  const s = (Date.now() - new Date(iso).getTime()) / 1000
  if (s < 60) return 'agora'
  if (s < 3600) return `há ${Math.floor(s / 60)} min`
  if (s < 86400) return `há ${Math.floor(s / 3600)} h`
  if (s < 86400 * 30) return `há ${Math.floor(s / 86400)} d`
  return new Date(iso).toLocaleDateString('pt-BR')
}

export const onlyDigits = (s: string) => (s || '').replace(/\D/g, '')
export const waLink = (phone: string, text = '') => {
  let d = onlyDigits(phone)
  if (d && !d.startsWith('55')) d = '55' + d
  return `https://wa.me/${d}${text ? `?text=${encodeURIComponent(text)}` : ''}`
}

export const greeting = () => {
  const h = new Date().getHours()
  return h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite'
}
