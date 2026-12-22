import { DEFAULT_VOZ, VOICE_EVENTOS, speak } from './voice'

export { isSpeechSupported, getSpanishVoices, onVoicesChanged, textoVoz, stopSpeaking, speak, VOICE_EVENTOS } from './voice'

export const EVENTOS = [
  'bienvenida',
  'venta_completada',
  'exito',
  'felicitacion_hito',
  'caja_abierta',
  'venta_pendiente',
  'advertencia',
  'alerta_critica',
  'error',
  'quitar_item',
]

export const EVENTO_LABEL = {
  bienvenida: 'Bienvenida',
  venta_completada: 'Venta completada',
  exito: 'Confirmación',
  felicitacion_hito: 'Hito alcanzado',
  caja_abierta: 'Caja abierta',
  venta_pendiente: 'Venta pendiente',
  advertencia: 'Advertencia',
  alerta_critica: 'Alerta crítica',
  error: 'Error',
  quitar_item: 'Quitar producto',
}

const PRIORIDAD = {
  alerta_critica: 4,
  error: 4,
  advertencia: 3,
  venta_pendiente: 2,
  bienvenida: 1,
  venta_completada: 1,
  exito: 1,
  felicitacion_hito: 1,
  caja_abierta: 1,
  quitar_item: 1,
}

const VIBRACION = {
  venta_pendiente: [80],
  alerta_critica: [80, 60, 80],
}

const TODOS_LOS_EVENTOS = Object.fromEntries(EVENTOS.map((evento) => [evento, true]))

export const DEFAULT_PREFS = {
  sonido: { activado: true, volumen: 0.4, eventos: TODOS_LOS_EVENTOS },
  voz: { ...DEFAULT_VOZ, eventos: { ...DEFAULT_VOZ.eventos } },
  vibracion: { activada: false },
  mensajes: { felicitaciones: true, estilo: 'cercano' },
  recordatorio: { activado: true, minutos: 2, visual: true },
}

const isObject = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value)
const asBoolean = (value, fallback) => (typeof value === 'boolean' ? value : fallback)
const asNumber = (value, fallback) => {
  const number = Number(value)
  return Number.isFinite(number) ? number : fallback
}
const clamp = (value, min, max) => Math.min(max, Math.max(min, value))

export function normalizePrefs(raw, fallback = DEFAULT_PREFS) {
  const base = isObject(fallback) ? fallback : DEFAULT_PREFS
  const p = isObject(raw) ? raw : {}
  const sonido = isObject(p.sonido) ? p.sonido : {}
  const eventosRaw = isObject(sonido.eventos) ? sonido.eventos : {}
  const eventosBase = isObject(base.sonido?.eventos) ? base.sonido.eventos : TODOS_LOS_EVENTOS
  const vibracion = isObject(p.vibracion) ? p.vibracion : {}
  const mensajes = isObject(p.mensajes) ? p.mensajes : {}
  const recordatorio = isObject(p.recordatorio) ? p.recordatorio : {}
  const recordatorioBase = isObject(base.recordatorio) ? base.recordatorio : DEFAULT_PREFS.recordatorio
  const voz = isObject(p.voz) ? p.voz : {}
  const vozBase = isObject(base.voz) ? base.voz : DEFAULT_VOZ
  const vozEventosRaw = isObject(voz.eventos) ? voz.eventos : {}
  const vozEventosBase = isObject(vozBase.eventos) ? vozBase.eventos : DEFAULT_VOZ.eventos

  return {
    sonido: {
      activado: asBoolean(sonido.activado, base.sonido?.activado ?? true),
      volumen: clamp(asNumber(sonido.volumen, base.sonido?.volumen ?? 0.4), 0, 1),
      eventos: Object.fromEntries(EVENTOS.map((evento) => [
        evento,
        asBoolean(eventosRaw[evento], eventosBase[evento] ?? true),
      ])),
    },
    voz: {
      activada: asBoolean(voz.activada, vozBase.activada ?? DEFAULT_VOZ.activada),
      volumen: clamp(asNumber(voz.volumen, vozBase.volumen ?? DEFAULT_VOZ.volumen), 0, 100),
      velocidad: clamp(asNumber(voz.velocidad, vozBase.velocidad ?? DEFAULT_VOZ.velocidad), 0.8, 1.2),
      voiceURI: typeof voz.voiceURI === 'string'
        ? voz.voiceURI
        : (typeof vozBase.voiceURI === 'string' ? vozBase.voiceURI : ''),
      eventos: Object.fromEntries(VOICE_EVENTOS.map((evento) => [
        evento,
        asBoolean(vozEventosRaw[evento], vozEventosBase[evento] ?? DEFAULT_VOZ.eventos[evento] ?? false),
      ])),
    },
    vibracion: {
      activada: asBoolean(vibracion.activada, base.vibracion?.activada ?? false),
    },
    mensajes: {
      felicitaciones: asBoolean(mensajes.felicitaciones, base.mensajes?.felicitaciones ?? true),
      estilo: mensajes.estilo === 'sobrio' || mensajes.estilo === 'cercano'
        ? mensajes.estilo
        : (base.mensajes?.estilo === 'sobrio' ? 'sobrio' : 'cercano'),
    },
    recordatorio: {
      activado: asBoolean(recordatorio.activado, recordatorioBase.activado ?? true),
      minutos: Math.max(1, asNumber(recordatorio.minutos, recordatorioBase.minutos ?? 2)),
      visual: asBoolean(recordatorio.visual, recordatorioBase.visual ?? true),
    },
  }
}

export const crearPrefs = (base = DEFAULT_PREFS) => normalizePrefs(base, DEFAULT_PREFS)

let audioCtx = null
let activos = []
let ultimoInicio = 0
let ultimoFin = 0
let ultimaPrioridad = 0
let ultimoEvento = null

function getContext() {
  if (typeof window === 'undefined') return null
  const AudioContextClass = window.AudioContext || window.webkitAudioContext
  if (!AudioContextClass) return null
  if (!audioCtx) {
    try {
      audioCtx = new AudioContextClass()
    } catch {
      return null
    }
  }
  return audioCtx
}

export function unlockAudio() {
  const ctx = getContext()
  if (ctx?.state === 'suspended') {
    ctx.resume().catch(() => {})
  }
}

function detenerActivos() {
  const ctx = audioCtx
  if (!ctx) return
  const ahora = ctx.currentTime
  activos.forEach(({ osc, gain }) => {
    try {
      gain.gain.cancelScheduledValues(ahora)
      gain.gain.setValueAtTime(Math.max(0.0001, gain.gain.value), ahora)
      gain.gain.exponentialRampToValueAtTime(0.0001, ahora + 0.03)
      osc.stop(ahora + 0.04)
    } catch { /* nodo ya detenido */ }
  })
  activos = []
}

function tono(ctx, { freq, inicio = 0, dur = 0.12, tipo = 'sine', vol = 0.05, freqFin }) {
  const t0 = ctx.currentTime + inicio
  const ataque = clamp(dur * 0.14, 0.01, 0.018)
  const osc = ctx.createOscillator()
  const gain = ctx.createGain()

  osc.type = tipo
  osc.frequency.setValueAtTime(freq, t0)
  if (freqFin) osc.frequency.exponentialRampToValueAtTime(freqFin, t0 + dur)

  gain.gain.setValueAtTime(0.0001, t0)
  gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), t0 + ataque)
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur)

  osc.connect(gain)
  gain.connect(ctx.destination)

  const nodo = { osc, gain }
  activos.push(nodo)

  osc.onended = () => {
    activos = activos.filter((item) => item !== nodo)
    try {
      gain.disconnect()
      osc.disconnect()
    } catch { /* nodos ya desconectados */ }
  }

  osc.start(t0)
  osc.stop(t0 + dur + 0.03)
}

const PRESETS = {
  bienvenida: (ctx, base) => {
    tono(ctx, { freq: 523.25, dur: 0.18, vol: base * 0.8 })
    tono(ctx, { freq: 659.25, inicio: 0.16, dur: 0.2, vol: base * 0.75 })
    return 0.36
  },
  venta_completada: (ctx, base) => {
    ;[523.25, 659.25, 783.99].forEach((freq, i) => {
      tono(ctx, { freq, inicio: i * 0.09, dur: 0.2, vol: base * 0.68 })
    })
    return 0.38
  },
  caja_abierta: (ctx, base) => {
    tono(ctx, { freq: 440, dur: 0.14, vol: base * 0.62 })
    tono(ctx, { freq: 554.37, inicio: 0.12, dur: 0.18, vol: base * 0.58 })
    return 0.3
  },
  exito: (ctx, base) => {
    tono(ctx, { freq: 783.99, dur: 0.12, vol: base * 0.8 })
    return 0.12
  },
  felicitacion_hito: (ctx, base) => {
    ;[523.25, 659.25, 783.99, 1046.5].forEach((freq, i) => {
      tono(ctx, { freq, inicio: i * 0.16, dur: 0.22, tipo: 'triangle', vol: base * 0.52 })
    })
    tono(ctx, { freq: 1318.51, inicio: 0.64, dur: 0.2, tipo: 'sine', vol: base * 0.28 })
    return 0.84
  },
  venta_pendiente: (ctx, base) => {
    tono(ctx, { freq: 880, dur: 0.28, tipo: 'triangle', vol: base * 0.72 })
    tono(ctx, { freq: 1320, inicio: 0.01, dur: 0.18, tipo: 'sine', vol: base * 0.18 })
    return 0.3
  },
  advertencia: (ctx, base) => {
    tono(ctx, { freq: 392, dur: 0.15, tipo: 'triangle', vol: base * 0.7 })
    tono(ctx, { freq: 329.63, inicio: 0.16, dur: 0.17, tipo: 'triangle', vol: base * 0.62 })
    return 0.33
  },
  alerta_critica: (ctx, base) => {
    tono(ctx, { freq: 220, dur: 0.12, tipo: 'triangle', vol: base * 0.9 })
    tono(ctx, { freq: 220, inicio: 0.22, dur: 0.12, tipo: 'triangle', vol: base * 0.82 })
    return 0.34
  },
  error: (ctx, base) => {
    tono(ctx, { freq: 246.94, dur: 0.28, tipo: 'triangle', vol: base * 0.78, freqFin: 164.81 })
    return 0.28
  },
  quitar_item: (ctx, base) => {
    tono(ctx, { freq: 659.25, dur: 0.08, tipo: 'sine', vol: base * 0.52, freqFin: 440 })
    return 0.08
  },
}

export function play(evento, prefs, opciones = {}) {
  if (!evento || !PRESETS[evento]) return

  const sonido = prefs?.sonido || DEFAULT_PREFS.sonido
  if (sonido.activado === false) return
  if (sonido.eventos?.[evento] === false && !opciones.forzarEvento) return

  const volumen = clamp(asNumber(sonido.volumen, DEFAULT_PREFS.sonido.volumen), 0, 1)
  if (!(volumen > 0)) return

  const ctx = getContext()
  if (!ctx) return

  const ahora = performance.now()
  const prioridad = PRIORIDAD[evento] ?? 1
  const mismaRafaga = ahora < ultimoFin
  const enCooldown = ahora - ultimoInicio < 1500

  if (mismaRafaga) {
    if (prioridad <= ultimaPrioridad || evento === ultimoEvento) return
    detenerActivos()
  } else if (enCooldown) {
    if (prioridad <= ultimaPrioridad || evento === ultimoEvento) return
  }

  const ejecutar = () => {
    try {
      const base = 0.12 * volumen
      const duracion = PRESETS[evento](ctx, base)
      ultimoInicio = performance.now()
      ultimoFin = ultimoInicio + duracion * 1000
      ultimaPrioridad = prioridad
      ultimoEvento = evento
    } catch { /* audio no disponible */ }
  }

  if (ctx.state === 'suspended') {
    ctx.resume().then(ejecutar).catch(() => {})
  } else {
    ejecutar()
  }
}

const RETARDO_VOZ = 250

export function emitirAviso(evento, prefs, opciones = {}) {
  if (!evento) return () => {}
  const prefsActuales = () => (typeof opciones.getPrefs === 'function' ? opciones.getPrefs() : prefs)
  play(evento, prefsActuales(), opciones)
  vibrate(evento, prefsActuales())
  const timer = setTimeout(() => {
    speak(evento, prefsActuales(), {
      forzar: opciones.forzarVoz === true,
      datos: opciones.datos,
    })
  }, RETARDO_VOZ)
  return () => clearTimeout(timer)
}

export function vibrate(evento, prefs) {
  if (prefs?.vibracion?.activada !== true) return
  if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') return
  const patron = VIBRACION[evento]
  if (!patron) return
  try {
    navigator.vibrate(patron)
  } catch { /* vibración no disponible */ }
}

export function isVibrationSupported() {
  return typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function'
}
