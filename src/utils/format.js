export const r2 = (n) => Math.round(n * 100) / 100
export const money = (n) => 'S/ ' + Number(n).toFixed(2)
export const moneyC = (n) =>
  'S/ ' + Number(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
export const pad = (n) => String(n).padStart(2, '0')
export const nowHM = () => {
  const d = new Date()
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`
}
export const fmtDate = (iso) => (iso ? iso.split('-').reverse().join('/') : '—')
export const uid = () => Date.now() + Math.random()
export const dayIndex = () => (new Date().getDay() + 6) % 7 // Lun = 0
export const hoyISO = () => {
  const d = new Date()
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}
export const normalizar = (value = '') => String(value ?? '')
  .normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '')
  .toLowerCase()
  .trim()

export const LEVELS = { normal: 'Normal', aviso: 'Aviso', critico: 'Crítico' }
export function stockLevel(p) {
  if (p.stock <= p.min / 2) return 'critico'
  if (p.stock <= p.min) return 'aviso'
  return 'normal'
}

export function diasParaVencer(iso, ahora = new Date()) {
  if (!iso) return null
  const fecha = new Date(`${iso}T00:00:00`)
  if (Number.isNaN(fecha.getTime())) return null
  const hoy = new Date(ahora.getFullYear(), ahora.getMonth(), ahora.getDate())
  return Math.round((fecha - hoy) / 86400000)
}

export function buildAlertasVencimiento(products = [], ahora = new Date(), limiteDias = 15) {
  const lista = []
  ;(Array.isArray(products) ? products : []).forEach((p) => {
    const dias = diasParaVencer(p.venc, ahora)
    if (dias == null || dias > limiteDias) return
    const vencido = dias < 0
    const detalle = vencido
      ? (dias === -1 ? 'Venció ayer' : `Venció hace ${Math.abs(dias)} días`)
      : dias === 0 ? 'Vence hoy' : `Vence en ${dias} día${dias === 1 ? '' : 's'}`
    lista.push({
      id: `venc-${p.id}-${p.venc}`,
      tipo: 'vencimiento',
      productoId: p.id,
      producto: p.nombre,
      detalle,
      vence: p.venc,
      dias,
      vencido,
    })
  })
  return lista.sort((a, b) => a.dias - b.dias)
}

export function nivelAlerta(alerta, products = []) {
  if (!alerta) return 'normal'
  if (alerta.tipo === 'critico') return 'critico'
  if (alerta.tipo === 'vencimiento' && alerta.vencido) return 'critico'
  if (alerta.tipo === 'bajo') return 'aviso'
  const producto = products.find((p) => String(p.id) === String(alerta.productoId))
  if (producto) return stockLevel(producto)
  return 'normal'
}

export const greeting = () => {
  const h = new Date().getHours()
  return h < 12 ? 'Buenos días' : h < 19 ? 'Buenas tardes' : 'Buenas noches'
}

export function vencimientoProximo(iso, dias = 15) {
  if (!iso) return false
  const fecha = new Date(`${iso}T00:00:00`)
  if (Number.isNaN(fecha.getTime())) return false
  const hoy = new Date()
  const desde = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate())
  const limite = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate() + dias)
  return fecha >= desde && fecha <= limite
}

export const initials = (name = '') =>
  name.split(' ').filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('')

export function download(filename, text, type = 'text/plain') {
  const blob = new Blob(['\ufeff' + text], { type: `${type};charset=utf-8` })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  URL.revokeObjectURL(url)
}

export const toCSV = (rows) =>
  rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n')

export function tiempoRelativo(fecha, ahora = Date.now()) {
  const timestamp = typeof fecha === 'number' ? fecha : Date.parse(fecha)
  if (!Number.isFinite(timestamp)) return 'hace un momento'
  const segundos = Math.max(0, Math.floor((ahora - timestamp) / 1000))
  if (segundos < 60) return 'hace un momento'
  const minutos = Math.floor(segundos / 60)
  if (minutos < 60) return `hace ${minutos} min`
  const horas = Math.floor(minutos / 60)
  if (horas < 24) return `hace ${horas} h`
  const dias = Math.floor(horas / 24)
  if (dias < 30) return `hace ${dias} día${dias === 1 ? '' : 's'}`
  const meses = Math.floor(dias / 30)
  if (meses < 12) return `hace ${meses} mes${meses === 1 ? '' : 'es'}`
  const anios = Math.floor(meses / 12)
  return `hace ${anios} año${anios === 1 ? '' : 's'}`
}