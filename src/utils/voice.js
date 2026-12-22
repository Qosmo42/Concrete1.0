const DEFAULT_VOZ_EVENTOS = {
  bienvenida: false,
  venta_completada: true,
  exito: false,
  felicitacion_hito: false,
  caja_abierta: false,
  venta_pendiente: true,
  advertencia: false,
  alerta_critica: true,
  error: true,
  quitar_item: false,
}

export const VOICE_EVENTOS = Object.keys(DEFAULT_VOZ_EVENTOS)

export const DEFAULT_VOZ = {
  activada: true,
  volumen: 80,
  velocidad: 1,
  voiceURI: '',
  eventos: { ...DEFAULT_VOZ_EVENTOS },
}

const FRASES = {
  bienvenida: { cercano: 'Bienvenido de nuevo.', sobrio: 'Sesión iniciada.' },
  venta_completada: { cercano: 'Venta realizada con éxito.', sobrio: 'Venta registrada.' },
  exito: 'Guardado correctamente.',
  venta_pendiente: 'Tienes una venta sin finalizar.',
  advertencia: {
    stock: 'Atención: hay productos con stock bajo.',
    vencimiento: 'Hay un producto próximo a vencer.',
  },
  alerta_critica: 'Atención: stock crítico.',
  error: {
    general: 'No se pudo completar la acción.',
    caja_cerrada: 'La caja está cerrada.',
    sin_stock: 'No hay stock suficiente.',
  },
  felicitacion_hito: {
    cercano: '¡Excelente trabajo! La caja cuadró perfecto.',
    sobrio: 'Caja cuadrada sin diferencia.',
  },
  caja_abierta: 'Caja abierta. Buen turno.',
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

const ESPERA_MISMO_EVENTO = 2000
const clamp = (value, min, max) => Math.min(max, Math.max(min, value))
const asNumber = (value, fallback) => {
  const number = Number(value)
  return Number.isFinite(number) ? number : fallback
}
const isObject = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value)

let utterActual = null
let prioridadActual = 0
let ultimoEvento = null
let ultimoInicio = 0
let generacionVoz = 0

function getRoot() {
  if (typeof window !== 'undefined') return window
  if (typeof globalThis !== 'undefined') return globalThis
  return null
}

function getSynth() {
  const root = getRoot()
  const synth = root?.speechSynthesis
  return synth && typeof synth === 'object' ? synth : null
}

function getUtteranceClass() {
  const root = getRoot()
  if (typeof root?.SpeechSynthesisUtterance === 'function') return root.SpeechSynthesisUtterance
  if (typeof SpeechSynthesisUtterance !== 'undefined') return SpeechSynthesisUtterance
  return null
}

export function isSpeechSupported() {
  return Boolean(getSynth())
}

function leerVoces(synth) {
  if (!synth || typeof synth.getVoices !== 'function') return []
  try {
    const voces = synth.getVoices()
    return Array.isArray(voces) ? voces : []
  } catch {
    return []
  }
}

function normalizarLang(lang) {
  return String(lang || '').trim().toLowerCase().replace(/_/g, '-')
}

function rangoEspanol(voz) {
  const lang = normalizarLang(voz?.lang)
  if (!lang) return 99
  if (lang === 'es-pe') return 0
  if (lang === 'es-419') return 1
  if (lang === 'es-mx') return 2
  if (lang === 'es-us') return 3
  if (lang === 'es' || lang.startsWith('es-')) return 4
  return 99
}

function ordenarEspanolas(voces) {
  return voces
    .map((voz, index) => ({ voz, index, rango: rangoEspanol(voz) }))
    .filter((item) => item.rango < 99)
    .sort((a, b) => a.rango - b.rango || a.index - b.index)
    .map((item) => item.voz)
}

export function getSpanishVoices() {
  return ordenarEspanolas(leerVoces(getSynth()))
}

export function onVoicesChanged(callback) {
  if (typeof callback !== 'function') return () => {}
  const synth = getSynth()
  if (!synth) return () => {}

  const handler = () => {
    try {
      callback()
    } catch { /* voces no disponibles */ }
  }

  if (typeof synth.addEventListener === 'function') {
    synth.addEventListener('voiceschanged', handler)
    return () => {
      try {
        synth.removeEventListener?.('voiceschanged', handler)
      } catch { /* listener ya retirado */ }
    }
  }

  const previo = synth.onvoiceschanged
  const listener = function (...args) {
    try {
      if (typeof previo === 'function') previo.apply(this, args)
    } catch { /* handler previo */ }
    handler()
  }
  synth.onvoiceschanged = listener
  return () => {
    if (synth.onvoiceschanged === listener) synth.onvoiceschanged = previo
  }
}

function cuandoHayaVoces(callback) {
  const synth = getSynth()
  if (!synth || typeof synth.getVoices !== 'function' || typeof synth.speak !== 'function' || typeof synth.cancel !== 'function') return

  const iniciales = leerVoces(synth)
  if (iniciales.length) {
    callback(iniciales, synth)
    return
  }

  let terminado = false
  let timer = null
  let quitarListener = () => {}

  const limpiar = () => {
    if (timer) {
      clearTimeout(timer)
      timer = null
    }
    quitarListener()
  }

  const onChanged = () => {
    if (terminado) return
    const voces = leerVoces(synth)
    if (!voces.length) return
    terminado = true
    limpiar()
    callback(voces, synth)
  }

  const previo = synth.onvoiceschanged
  const listener = function (...args) {
    try {
      if (typeof previo === 'function') previo.apply(this, args)
    } catch { /* handler previo */ }
    onChanged()
  }
  synth.onvoiceschanged = listener
  const tieneEventos = typeof synth.addEventListener === 'function'
  if (tieneEventos) {
    synth.addEventListener('voiceschanged', onChanged)
  }
  quitarListener = () => {
    if (tieneEventos) {
      try {
        synth.removeEventListener?.('voiceschanged', onChanged)
      } catch { /* listener ya retirado */ }
    }
    if (synth.onvoiceschanged === listener) synth.onvoiceschanged = previo
  }

  timer = setTimeout(() => {
    if (terminado) return
    terminado = true
    limpiar()
    const voces = leerVoces(synth)
    if (voces.length) callback(voces, synth)
  }, 2000)
}

function elegirVoz(voces, prefs) {
  const espanolas = ordenarEspanolas(voces)
  if (!espanolas.length) return null
  const uri = typeof prefs?.voz?.voiceURI === 'string' ? prefs.voz.voiceURI : ''
  if (uri) {
    const guardada = voces.find((voz) => voz?.voiceURI === uri)
    if (guardada) return guardada
  }
  return espanolas[0] || null
}

const esCercano = (prefs) => prefs?.mensajes?.estilo !== 'sobrio' && prefs?.mensajes?.felicitaciones !== false

export function textoVoz(evento, prefs, datos = {}) {
  const frase = FRASES[evento]
  if (!frase || evento === 'quitar_item') return ''
  if (typeof frase === 'string') return frase

  if (evento === 'advertencia') {
    const pista = [datos?.voz, datos?.motivo, datos?.variante, datos?.titulo, datos?.texto]
      .filter(Boolean)
      .join(' ')
      .toLowerCase()
    if (/venc|expir/.test(pista)) return frase.vencimiento
    if (!pista.trim() || /stock|inventario|reposici|unidad|producto/.test(pista)) return frase.stock
    return ''
  }

  if (evento === 'error') {
    const pista = [datos?.voz, datos?.motivo, datos?.variante, datos?.titulo, datos?.texto]
      .filter(Boolean)
      .join(' ')
      .toLowerCase()
    if (/caja/.test(pista) && /cerrad/.test(pista)) return frase.caja_cerrada
    if (/stock/.test(pista)) return frase.sin_stock
    return frase.general
  }

  return esCercano(prefs) ? frase.cercano : frase.sobrio
}

function emitir(evento, prefs, datos, opciones, voces, synth) {
  const forzar = opciones.forzar === true
  const texto = textoVoz(evento, prefs, datos)
  if (!texto) return false

  const voz = elegirVoz(voces, prefs)
  if (!voz) return false

  const ahora = Date.now()
  const prioridad = PRIORIDAD[evento] ?? 1
  const mismoEvento = ultimoEvento === evento && ahora - ultimoInicio < ESPERA_MISMO_EVENTO

  if (!forzar) {
    if (mismoEvento) return false
    const hablando = Boolean(utterActual) && synth.speaking !== false
    if (hablando && prioridad <= prioridadActual) return false
  }

  const Utterance = getUtteranceClass()
  if (!Utterance) return false

  let utter
  try {
    utter = new Utterance(texto)
  } catch {
    return false
  }

  const volumen = clamp(asNumber(prefs?.voz?.volumen, DEFAULT_VOZ.volumen), 0, 100)
  const velocidad = clamp(asNumber(prefs?.voz?.velocidad, DEFAULT_VOZ.velocidad), 0.8, 1.2)
  const limpiarActual = () => {
    if (utterActual === utter) {
      utterActual = null
      prioridadActual = 0
    }
  }

  try {
    utter.voice = voz
    utter.lang = voz.lang || 'es-PE'
    utter.volume = volumen / 100
    utter.rate = velocidad
    utter.onend = limpiarActual
    utter.onerror = limpiarActual
    synth.cancel()
    utterActual = utter
    prioridadActual = prioridad
    ultimoEvento = evento
    ultimoInicio = ahora
    synth.speak(utter)
    return true
  } catch {
    limpiarActual()
    return false
  }
}

export function speak(evento, prefs, opciones = {}) {
  try {
    const frase = FRASES[evento]
    if (!frase || evento === 'quitar_item') return false

    const vozPrefs = isObject(prefs?.voz) ? prefs.voz : null
    if (vozPrefs?.activada === false) return false

    const eventos = isObject(vozPrefs?.eventos) ? vozPrefs.eventos : null
    const eventoActivo = typeof eventos?.[evento] === 'boolean'
      ? eventos[evento]
      : DEFAULT_VOZ.eventos[evento] === true
    if (!eventoActivo && opciones.forzar !== true) return false

    const volumen = clamp(asNumber(vozPrefs?.volumen, DEFAULT_VOZ.volumen), 0, 100)
    if (!(volumen > 0)) return false

    if (!getSynth() || !getUtteranceClass()) return false

    const datos = isObject(opciones.datos) ? opciones.datos : {}
    const generacion = generacionVoz
    cuandoHayaVoces((voces, synth) => {
      if (generacion !== generacionVoz) return
      emitir(evento, prefs, datos, opciones, voces, synth)
    })
    return true
  } catch {
    return false
  }
}

export function stopSpeaking() {
  const synth = getSynth()
  generacionVoz += 1
  utterActual = null
  prioridadActual = 0
  ultimoEvento = null
  ultimoInicio = 0
  if (!synth) return
  try {
    synth.cancel()
  } catch { /* síntesis no disponible */ }
}
