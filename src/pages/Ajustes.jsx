import { useEffect, useState } from 'react'
import { Navigate, NavLink, useMatch } from 'react-router-dom'
import { Minus, Plus, AlertTriangle, Check, UserPlus } from 'lucide-react'
import { useStore } from '../store/StoreContext'
import { initialState } from '../data/seed'
import {
  EVENTO_LABEL,
  getSpanishVoices,
  isSpeechSupported,
  isVibrationSupported,
  onVoicesChanged,
  play,
  speak,
  stopSpeaking,
  textoVoz,
} from '../utils/sound'
import { mensaje } from '../utils/messages'
import PageHead from '../components/PageHead'
import Field from '../components/Field'
import Modal from '../components/Modal'

const inputCls = 'h-10 min-h-[44px] min-w-[44px] w-full rounded-lg border border-line bg-white px-4 text-[13px] transition placeholder:text-placeholder focus:border-primary md:min-h-0 md:min-w-0'
const btnPrimary = 'inline-flex h-10 min-h-[44px] min-w-[44px] items-center justify-center gap-2 whitespace-nowrap rounded-lg border border-transparent bg-primary px-4 text-xs font-bold text-white shadow-[0_6px_14px_rgba(37,99,255,0.28)] transition hover:bg-primary-dark active:translate-y-px disabled:opacity-50 md:min-h-0 md:min-w-0'
const btnGhost = 'inline-flex h-10 min-h-[44px] min-w-[44px] items-center justify-center gap-2 whitespace-nowrap rounded-lg border border-line bg-white px-4 text-xs font-bold text-ink transition hover:bg-[#f6f8fd] active:translate-y-px disabled:opacity-50 md:min-h-0 md:min-w-0'
const btnSmall = 'inline-flex h-8 min-h-[44px] min-w-[44px] items-center justify-center rounded-lg border border-line bg-white px-3 text-[10px] font-bold text-ink transition hover:bg-[#f6f8fd] active:translate-y-px disabled:opacity-50 md:min-h-0 md:min-w-0'
const formActionsCls = 'mt-4 flex flex-col gap-4 border-t border-line pt-4 sm:flex-row sm:justify-end md:col-span-2 md:mt-6 md:pt-6 [&>*]:w-full sm:[&>*]:w-auto'

const GRUPOS = [
  {
    titulo: 'Felicitaciones y confirmaciones',
    eventos: ['bienvenida', 'venta_completada', 'exito', 'felicitacion_hito', 'caja_abierta', 'quitar_item'],
  },
  {
    titulo: 'Advertencias',
    eventos: ['advertencia', 'alerta_critica', 'error'],
  },
  {
    titulo: 'Recordatorios',
    eventos: ['venta_pendiente'],
  },
]

const DESCRIPCIONES = {
  bienvenida: 'Al iniciar sesión.',
  venta_completada: 'Cuando se registra una venta.',
  exito: 'Al guardar o editar algo.',
  felicitacion_hito: 'Primera venta, meta diaria o cierre perfecto.',
  caja_abierta: 'Al abrir la caja.',
  quitar_item: 'Al quitar un producto del carrito.',
  advertencia: 'Stock bajo o vencimiento próximo.',
  alerta_critica: 'Cuando un producto queda en estado crítico.',
  error: 'Caja cerrada, stock insuficiente o validación fallida.',
  venta_pendiente: 'Campanilla suave por inactividad.',
}

function Toggle({ checked, onChange, label }) {
  return (
    <button
      type="button"
      className="inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center border-0 bg-transparent md:min-h-0 md:min-w-0"
      onClick={() => onChange(!checked)}
      role="switch"
      aria-checked={checked}
      aria-label={label}
    >
      <span className={`relative block h-6 w-12 rounded-full transition-colors ${checked ? 'bg-primary' : 'bg-slate-300'}`}>
        <i aria-hidden="true" className={`absolute top-1 left-1 h-4 w-4 rounded-full bg-white shadow-sm transition-transform ${checked ? 'translate-x-6' : ''}`} />
      </span>
    </button>
  )
}

function PanelAvisos({ prefs, onChange, onProbar, onVistaPrevia }) {
  const vibracionSoportada = isVibrationSupported()
  const soportaVoz = isSpeechSupported()
  const [vocesVoz, setVocesVoz] = useState([])
  const [pruebaVoz, setPruebaVoz] = useState(null)
  const activo = prefs.sonido.activado

  useEffect(() => {
    if (!soportaVoz) return undefined
    const actualizar = () => setVocesVoz(getSpanishVoices())
    actualizar()
    return onVoicesChanged(actualizar)
  }, [soportaVoz])

  const vozActiva = prefs.voz?.activada !== false
  const hayVoces = vocesVoz.length > 0
  const vozSeleccionada = prefs.voz?.voiceURI && vocesVoz.some((voz) => voz.voiceURI === prefs.voz.voiceURI)
    ? prefs.voz.voiceURI
    : ''
  const textoPrueba = pruebaVoz ? textoVoz(pruebaVoz.evento, prefs) : ''

  const cambiarVoz = (valor) => {
    if (!valor) stopSpeaking()
    onChange((p) => ({ ...p, voz: { ...(p.voz || {}), activada: valor } }))
  }

  const probarVoz = (evento, origen = 'evento') => {
    setPruebaVoz({ evento, origen })
    speak(evento, prefs, { forzar: true })
  }

  return (
    <>
      <div className="mb-6 rounded-xl border border-line p-4 md:p-6">
        <div className="flex items-center justify-between gap-4">
          <div>
            <strong className="block text-[15px] font-semibold">Sonidos del sistema</strong>
            <small className="text-muted">Activa o silencia todos los avisos sonoros.</small>
          </div>
          <Toggle
            checked={activo}
            onChange={(valor) => onChange((p) => ({ ...p, sonido: { ...p.sonido, activado: valor } }))}
            label="Sonidos del sistema"
          />
        </div>

        <div className={`mt-4 ${activo ? '' : 'pointer-events-none opacity-45'}`}>
          <div className="flex items-center justify-between gap-4 text-[11px] font-bold text-primary">
            <label htmlFor="volumen-general">Volumen general</label>
            <span>{Math.round(prefs.sonido.volumen * 100)}%</span>
          </div>
          <input
            id="volumen-general"
            className="mt-2 w-full accent-primary"
            type="range"
            min="0"
            max="100"
            step="5"
            value={Math.round(prefs.sonido.volumen * 100)}
            onChange={(e) => onChange((p) => ({
              ...p,
              sonido: { ...p.sonido, volumen: Number(e.target.value) / 100 },
            }))}
            onPointerUp={() => onProbar('exito')}
            onKeyUp={() => onProbar('exito')}
            aria-label="Volumen general"
          />
          <small className="text-muted">Se escucha una prueba al soltar el control.</small>
        </div>
      </div>

      {GRUPOS.map((grupo) => (
        <div className="mb-6" key={grupo.titulo}>
          <h3 className="mb-2 text-[11px] font-bold tracking-[0.08em] text-primary">{grupo.titulo.toUpperCase()}</h3>
          <div className="overflow-hidden rounded-xl border border-line">
            {grupo.eventos.map((evento) => (
              <div className="flex flex-wrap items-center justify-between gap-4 border-b border-line-soft px-4 py-3 last:border-b-0" key={evento}>
                <div className="min-w-0 flex-1">
                  <strong className="block text-xs">{EVENTO_LABEL[evento]}</strong>
                  <small className="text-muted">{DESCRIPCIONES[evento]}</small>
                </div>
                <div className="flex shrink-0 items-center gap-3">
                  <button
                    type="button"
                    className={btnSmall}
                    onClick={() => onProbar(evento)}
                    disabled={!activo}
                    aria-label={`Probar sonido de ${EVENTO_LABEL[evento]}`}
                  >
                    Probar
                  </button>
                  <Toggle
                    checked={prefs.sonido.eventos[evento] !== false}
                    onChange={(valor) => onChange((p) => ({
                      ...p,
                      sonido: {
                        ...p.sonido,
                        eventos: { ...p.sonido.eventos, [evento]: valor },
                      },
                    }))}
                    label={`Sonido de ${EVENTO_LABEL[evento]}`}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      ))}

      {soportaVoz && (
        <>
          <div className="mb-6 rounded-xl border border-line p-4 md:p-6">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <strong className="block text-[15px] font-semibold">Voz</strong>
                <small className="text-muted">Lee avisos breves con la voz de tu navegador.</small>
              </div>
              <div className="flex shrink-0 items-center gap-3">
                <button
                  type="button"
                  className={btnSmall}
                  onClick={() => probarVoz('venta_completada', 'principal')}
                  disabled={!vozActiva || !hayVoces}
                >
                  Probar voz
                </button>
                <Toggle checked={vozActiva} onChange={cambiarVoz} label="Voz" />
              </div>
            </div>

            {pruebaVoz?.origen === 'principal' && (
              <p className="mt-3 rounded-lg bg-page px-4 py-3 text-[11px] text-muted" role="status" aria-live="polite">
                Prueba de voz: <span className="font-semibold text-ink">«{textoPrueba}»</span>
              </p>
            )}

            {!hayVoces && (
              <p className="mt-4 rounded-lg border border-[#fde2a7] bg-[#fff4de] px-4 py-3 text-[11px] font-semibold text-[#92400e]" role="status">
                Tu navegador no tiene una voz en español. Instálala en Windows: Configuración → Hora e idioma → Voz.
              </p>
            )}

            <div className={`mt-4 grid grid-cols-1 gap-4 md:grid-cols-2 ${vozActiva ? '' : 'pointer-events-none opacity-45'}`}>
              <div>
                <div className="flex items-center justify-between gap-4 text-[11px] font-bold text-primary">
                  <label htmlFor="volumen-voz">Volumen de voz</label>
                  <span>{Math.round(prefs.voz?.volumen ?? 80)}%</span>
                </div>
                <input
                  id="volumen-voz"
                  className="mt-2 w-full accent-primary"
                  type="range"
                  min="0"
                  max="100"
                  step="5"
                  value={Math.round(prefs.voz?.volumen ?? 80)}
                  disabled={!vozActiva}
                  onChange={(e) => onChange((p) => ({
                    ...p,
                    voz: { ...(p.voz || {}), volumen: Number(e.target.value) },
                  }))}
                  aria-label="Volumen de voz"
                />
              </div>

              <div>
                <div className="flex items-center justify-between gap-4 text-[11px] font-bold text-primary">
                  <label htmlFor="velocidad-voz">Velocidad</label>
                  <span>{Number(prefs.voz?.velocidad ?? 1).toFixed(2)}×</span>
                </div>
                <input
                  id="velocidad-voz"
                  className="mt-2 w-full accent-primary"
                  type="range"
                  min="0.8"
                  max="1.2"
                  step="0.05"
                  value={Number(prefs.voz?.velocidad ?? 1)}
                  disabled={!vozActiva}
                  onChange={(e) => onChange((p) => ({
                    ...p,
                    voz: { ...(p.voz || {}), velocidad: Number(e.target.value) },
                  }))}
                  aria-label="Velocidad de voz"
                />
              </div>

              <div className="md:col-span-2">
                <label htmlFor="voz-sistema" className="text-[11px] font-bold text-primary">Voz del sistema</label>
                <select
                  id="voz-sistema"
                  className={`${inputCls} mt-2`}
                  value={vozSeleccionada}
                  disabled={!vozActiva || !hayVoces}
                  onChange={(e) => onChange((p) => ({
                    ...p,
                    voz: { ...(p.voz || {}), voiceURI: e.target.value },
                  }))}
                >
                  <option value="">Automática (es-PE primero)</option>
                  {vocesVoz.map((voz) => (
                    <option key={voz.voiceURI || `${voz.name}-${voz.lang}`} value={voz.voiceURI}>
                      {`${voz.name} (${voz.lang})`}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <small className="mt-2 block text-muted">La voz nunca dice nombres de medicamentos, clientes ni montos.</small>
          </div>

          {GRUPOS.map((grupo) => {
            const eventosVoz = grupo.eventos.filter((evento) => evento !== 'quitar_item')
            if (!eventosVoz.length) return null
            return (
              <div className="mb-6" key={`voz-${grupo.titulo}`}>
                <h3 className="mb-2 text-[11px] font-bold tracking-[0.08em] text-primary">{grupo.titulo.toUpperCase()}</h3>
                <div className="overflow-hidden rounded-xl border border-line">
                  {eventosVoz.map((evento) => (
                    <div className="flex flex-wrap items-center justify-between gap-4 border-b border-line-soft px-4 py-3 last:border-b-0" key={evento}>
                      <div className="min-w-0 flex-1">
                        <strong className="block text-xs">{EVENTO_LABEL[evento]}</strong>
                        <small className="text-muted">{DESCRIPCIONES[evento]}</small>
                        {pruebaVoz?.origen === 'evento' && pruebaVoz.evento === evento && (
                          <small className="mt-1 block text-[10px] font-semibold text-primary" role="status" aria-live="polite">
                            Prueba de voz: «{textoPrueba}»
                          </small>
                        )}
                      </div>
                      <div className="flex shrink-0 items-center gap-3">
                        <button
                          type="button"
                          className={btnSmall}
                          onClick={() => probarVoz(evento)}
                          disabled={!vozActiva || !hayVoces}
                          aria-label={`Probar voz de ${EVENTO_LABEL[evento]}`}
                        >
                          Probar
                        </button>
                        <Toggle
                          checked={prefs.voz?.eventos?.[evento] === true}
                          onChange={(valor) => onChange((p) => ({
                            ...p,
                            voz: {
                              ...(p.voz || {}),
                              eventos: { ...(p.voz?.eventos || {}), [evento]: valor },
                            },
                          }))}
                          label={`Voz de ${EVENTO_LABEL[evento]}`}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )
          })}
        </>
      )}

      <div className="mb-6 rounded-xl border border-line p-4 md:p-6">
        <div className="flex items-center justify-between gap-4">
          <div>
            <strong className="block text-[15px] font-semibold">Aviso de venta pendiente</strong>
            <small className="text-muted">Muestra un recordatorio cuando una venta queda inactiva.</small>
          </div>
          <Toggle
            checked={prefs.recordatorio.activado}
            onChange={(valor) => onChange((p) => ({ ...p, recordatorio: { ...p.recordatorio, activado: valor } }))}
            label="Aviso de venta pendiente"
          />
        </div>

        <div className={`mt-4 flex flex-wrap items-center gap-4 text-[11px] font-semibold text-primary ${prefs.recordatorio.activado ? '' : 'pointer-events-none opacity-45'}`}>
          <span>Mostrar aviso después de</span>
          <div className="inline-flex items-center overflow-hidden rounded-lg border border-line">
            <button
              type="button"
              className="grid h-8 w-8 min-h-[44px] min-w-[44px] place-items-center border-0 bg-[#f6f8fd] md:min-h-0 md:min-w-0"
              onClick={() => onChange((p) => ({ ...p, recordatorio: { ...p.recordatorio, minutos: Math.max(1, p.recordatorio.minutos - 1) } }))}
              aria-label="Disminuir minutos de inactividad"
            >
              <Minus size={12} aria-hidden="true" />
            </button>
            <span className="min-w-[34px] text-center text-xs font-bold">{prefs.recordatorio.minutos}</span>
            <button
              type="button"
              className="grid h-8 w-8 min-h-[44px] min-w-[44px] place-items-center border-0 bg-[#f6f8fd] md:min-h-0 md:min-w-0"
              onClick={() => onChange((p) => ({ ...p, recordatorio: { ...p.recordatorio, minutos: Math.max(1, p.recordatorio.minutos + 1) } }))}
              aria-label="Aumentar minutos de inactividad"
            >
              <Plus size={12} aria-hidden="true" />
            </button>
          </div>
          <span>minutos de inactividad</span>
          <label className="inline-flex min-h-[44px] items-center gap-2 text-xs font-semibold text-primary">
            <input
              className="h-4 w-4 accent-primary"
              type="checkbox"
              checked={prefs.recordatorio.visual}
              onChange={(e) => onChange((p) => ({ ...p, recordatorio: { ...p.recordatorio, visual: e.target.checked } }))}
            />
            Aviso visual en pantalla
          </label>
        </div>
        <small className="mt-2 block text-muted">Si desactivas el aviso visual, el recordatorio no se emite.</small>

        {onVistaPrevia && (
          <div className="mt-4 flex flex-wrap items-center gap-4 rounded-lg bg-sidebar px-4 py-4 text-xs text-white">
            <AlertTriangle size={14} className="text-[#fbbf24]" aria-hidden="true" />
            <strong>{mensaje('venta_pendiente', {}, prefs).titulo}</strong>
            <button className="ml-auto min-h-[44px] min-w-[44px] text-[10px] font-bold text-[#8fb3ff] md:min-h-0 md:min-w-0" onClick={onVistaPrevia}>
              Vista previa
            </button>
          </div>
        )}
      </div>

      <div className="mb-6 rounded-xl border border-line p-4 md:p-6">
        <div className="flex items-center justify-between gap-4">
          <div>
            <strong className="block text-[15px] font-semibold">Mensajes de felicitación</strong>
            <small className="text-muted">Acompaña las buenas noticias con un mensaje breve.</small>
          </div>
          <Toggle
            checked={prefs.mensajes.felicitaciones}
            onChange={(valor) => onChange((p) => ({ ...p, mensajes: { ...p.mensajes, felicitaciones: valor } }))}
            label="Mensajes de felicitación"
          />
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-4">
          <span className="text-[11px] font-bold text-[#334155]">Tono</span>
          <div className="inline-flex overflow-hidden rounded-lg border border-line">
            {[['cercano', 'Cercano'], ['sobrio', 'Sobrio']].map(([valor, etiqueta]) => (
              <button
                key={valor}
                type="button"
                className={`min-h-[44px] min-w-[44px] px-4 py-2 text-[11px] font-bold transition md:min-h-0 md:min-w-0 ${prefs.mensajes.estilo === valor ? 'bg-sidebar text-white' : 'bg-white text-[#475569]'}`}
                onClick={() => onChange((p) => ({ ...p, mensajes: { ...p.mensajes, estilo: valor } }))}
                aria-pressed={prefs.mensajes.estilo === valor}
              >
                {etiqueta}
              </button>
            ))}
          </div>
        </div>
        <p className="mt-3 rounded-lg bg-page px-4 py-3 text-[11px] text-muted">
          {prefs.mensajes.estilo === 'sobrio' || !prefs.mensajes.felicitaciones
            ? 'Venta registrada. El inventario se actualizó.'
            : '¡Buen trabajo! La venta quedó registrada y el inventario se actualizó.'}
        </p>
      </div>

      {vibracionSoportada && (
        <div className="mb-6 rounded-xl border border-line p-4 md:p-6">
          <div className="flex items-center justify-between gap-4">
            <div>
              <strong className="block text-[15px] font-semibold">Vibración</strong>
              <small className="text-muted">Disponible en Android con Chrome</small>
            </div>
            <Toggle
              checked={prefs.vibracion.activada}
              onChange={(valor) => onChange((p) => ({ ...p, vibracion: { ...p.vibracion, activada: valor } }))}
              label="Vibración"
            />
          </div>
        </div>
      )}
    </>
  )
}

function NuevoUsuarioModal({ onClose }) {
  const { state, addUser, notify } = useStore()
  const prefs = state.user?.prefs
  const [f, setF] = useState({ nombre: '', email: '', pass: '', rol: 'Vendedor', verReportes: false })
  const [err, setErr] = useState({})
  const set = (k) => (e) => setF((prev) => ({ ...prev, [k]: e.target.value }))

  const cambiarRol = (e) => {
    const rol = e.target.value
    setF((prev) => ({ ...prev, rol, verReportes: rol === 'Administrador' }))
  }

  const guardar = (e) => {
    e.preventDefault()
    const er = {}
    const email = f.email.trim().toLowerCase()
    if (!f.nombre.trim()) er.nombre = 'Ingresa el nombre.'
    if (!email) er.email = 'Ingresa el correo.'
    else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) er.email = 'Correo inválido.'
    else if (state.users.some((u) => u.email.toLowerCase() === email)) er.email = 'Ese correo ya está registrado.'
    if (f.pass.trim().length < 4) er.pass = 'Usa al menos 4 caracteres.'
    setErr(er)
    if (Object.keys(er).length) {
      notify({
        tipo: 'error',
        evento: 'error',
        inmediato: true,
        ...mensaje('error', { titulo: 'Revisa el formulario', texto: 'Completa los datos del nuevo usuario.' }, prefs),
      })
      return
    }
    addUser({
      nombre: f.nombre.trim(),
      email,
      pass: f.pass.trim(),
      rol: f.rol,
      verReportes: f.verReportes,
    })
    notify({
      tipo: 'ok',
      evento: 'exito',
      inmediato: true,
      ...mensaje('exito', { titulo: 'Usuario creado', texto: `${f.nombre.trim()} ya puede iniciar sesión.` }, prefs),
    })
    onClose()
  }

  return (
    <Modal title="Nuevo usuario" subtitle="Crea un acceso para un miembro del equipo." onClose={onClose} width={460}>
      <form onSubmit={guardar} className="grid grid-cols-1 gap-4 md:grid-cols-2 md:gap-6">
        <div className="md:col-span-2"><Field label="Nombre completo" error={err.nombre}><input className={inputCls} placeholder="Ej. Ana Torres" value={f.nombre} onChange={set('nombre')} /></Field></div>
        <Field label="Correo electrónico" error={err.email}><input className={inputCls} type="email" placeholder="correo@botica.pe" value={f.email} onChange={set('email')} /></Field>
        <Field label="Contraseña" error={err.pass}><input className={inputCls} type="password" placeholder="Mínimo 4 caracteres" value={f.pass} onChange={set('pass')} /></Field>
        <Field label="Rol">
          <select className={inputCls} value={f.rol} onChange={cambiarRol}>
            <option>Vendedor</option>
            <option>Administrador</option>
          </select>
        </Field>
        <label className="flex min-h-[44px] items-center gap-2 self-end text-xs font-semibold text-[#334155]">
          <input className="h-4 w-4 accent-primary" type="checkbox" checked={f.verReportes} onChange={(e) => setF((prev) => ({ ...prev, verReportes: e.target.checked }))} />
          ¿Ve reportes y ganancias?
        </label>
        <div className={formActionsCls}>
          <button type="button" className={btnGhost} onClick={onClose}>Cancelar</button>
          <button className={btnPrimary}>Crear usuario</button>
        </div>
      </form>
    </Modal>
  )
}

export default function Ajustes() {
  const { state, saveSettings, notify, resetDemo, setPrefs } = useStore()
  const esAdmin = state.user?.rol === 'Administrador'
  const seccionMatch = useMatch('/ajustes/:seccion')
  const [s, setS] = useState(state.settings)
  const [draft, setDraft] = useState(null)
  const [guardado, setGuardado] = useState(false)
  const [nuevoUsuario, setNuevoUsuario] = useState(false)

  const tabs = esAdmin
    ? [['avisos', 'Mis avisos'], ['usuarios', 'Usuarios y roles'], ['negocio', 'Negocio']]
    : [['avisos', 'Mis avisos']]
  const seccion = seccionMatch?.params?.seccion
  const tabActual = tabs.some(([k]) => k === seccion) ? seccion : null
  const dirty = Boolean(draft && draft.userId === state.user.id)
  const prefs = dirty ? draft.prefs : state.user.prefs

  if (!tabActual) return <Navigate to="/ajustes/avisos" replace />

  const setNeg = (k) => (e) => setS((p) => ({ ...p, negocio: { ...p.negocio, [k]: e.target.value } }))

  const actualizarPrefs = (actualizador) => {
    setDraft((prev) => {
      const base = prev && prev.userId === state.user.id ? prev.prefs : state.user.prefs
      return { userId: state.user.id, prefs: actualizador(base) }
    })
  }

  const probar = (evento, prefsParaProbar = prefs) => {
    play(evento, prefsParaProbar, { forzarEvento: true })
  }

  const mostrarGuardado = () => {
    setGuardado(true)
    window.setTimeout(() => setGuardado(false), 2500)
  }

  const guardar = () => {
    if (tabActual === 'avisos') {
      setPrefs(prefs)
      setDraft(null)
      mostrarGuardado()
      notify({
        tipo: 'ok',
        evento: 'exito',
        ...mensaje('exito', {
          titulo: 'Preferencias guardadas',
          texto: 'Tus avisos quedaron actualizados.',
        }, prefs),
      })
      return
    }

    if (tabActual === 'negocio') {
      saveSettings({
        ...s,
        negocio: {
          ...s.negocio,
          igv: Number(s.negocio.igv) || 18,
          metaDiaria: Math.max(0, Number(s.negocio.metaDiaria) || 0),
        },
      })
      mostrarGuardado()
      notify({
        tipo: 'ok',
        evento: 'exito',
        ...mensaje('exito', {
          titulo: 'Cambios guardados',
          texto: 'Los ajustes del negocio quedaron actualizados.',
        }, state.user.prefs),
      })
    }
  }

  const vista = () => {
    notify({
      tipo: 'warn',
      evento: 'venta_pendiente',
      ...mensaje('venta_pendiente', {}, prefs),
    })
  }

  const restablecer = () => {
    resetDemo()
    setS(initialState.settings)
    setDraft(null)
    notify({
      tipo: 'ok',
      evento: 'exito',
      ...mensaje('exito', {
        titulo: 'Datos restablecidos',
        texto: 'Volviste a los datos de demostración.',
      }, state.user.prefs),
    })
  }

  return (
    <>
      <PageHead
        eyebrow="ADMINISTRACIÓN"
        title="Ajustes"
        sub={esAdmin ? 'Configura tus avisos y el funcionamiento general de la botica.' : 'Configura tus avisos del sistema.'}
      />

      <div className="mb-6 flex w-full gap-2 overflow-x-auto rounded-xl border border-line bg-white p-2 sm:inline-flex sm:w-auto">
        {tabs.map(([k, l]) => (
          <NavLink
            key={k}
            to={`/ajustes/${k}`}
            className={({ isActive }) => `inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center gap-2 rounded-lg px-4 py-2 text-[11px] font-bold md:min-h-0 md:min-w-0 ${isActive ? 'bg-sidebar text-white' : 'text-[#475569] hover:bg-[#f6f8fd]'}`}
          >
            {l}
          </NavLink>
        ))}
      </div>

      <section className="rounded-2xl border border-line bg-white p-4 shadow-card md:p-6">
        {tabActual === 'avisos' && (
          <PanelAvisos
            prefs={prefs}
            onChange={actualizarPrefs}
            onProbar={probar}
            onVistaPrevia={vista}
          />
        )}

        {tabActual === 'usuarios' && esAdmin && (
          <>
            <div className="mb-4 flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
              <div>
                <h3 className="text-base font-semibold">Usuarios y roles</h3>
                <small className="text-muted">Gestiona accesos y permisos del equipo.</small>
              </div>
              <button className={btnPrimary} onClick={() => setNuevoUsuario(true)}><UserPlus size={14} aria-hidden="true" /> Nuevo usuario</button>
            </div>
            <div className="table-scroll">
              <table className="w-full border-collapse text-xs [&_tbody_tr:last-child_td]:border-b-0">
                <thead>
                  <tr>
                    <th className="whitespace-nowrap bg-[#f7f9fc] px-4 py-2 text-left text-[9px] font-bold tracking-[0.08em] text-muted">USUARIO</th>
                    <th className="whitespace-nowrap bg-[#f7f9fc] px-4 py-2 text-left text-[9px] font-bold tracking-[0.08em] text-muted">ROL</th>
                    <th className="whitespace-nowrap bg-[#f7f9fc] px-4 py-2 text-left text-[9px] font-bold tracking-[0.08em] text-muted">ESTADO</th>
                    <th className="whitespace-nowrap bg-[#f7f9fc] px-4 py-2 text-left text-[9px] font-bold tracking-[0.08em] text-muted">¿VE REPORTES Y GANANCIAS?</th>
                  </tr>
                </thead>
                <tbody>
                  {state.users.map((u) => (
                    <tr key={u.id}>
                      <td className="border-b border-line-soft px-4 py-4"><strong>{u.nombre}</strong></td>
                      <td className="border-b border-line-soft px-4 py-4">{u.rol}</td>
                      <td className="border-b border-line-soft px-4 py-4"><span className="inline-flex h-6 w-fit items-center gap-2 rounded-full bg-[#e5f7ec] px-2 text-[10px] font-bold text-success"><i aria-hidden="true" className="h-2 w-2 rounded-full bg-current" /> {u.estado}</span></td>
                      <td className="border-b border-line-soft px-4 py-4">
                        <span className={`inline-flex h-6 w-fit items-center rounded-full px-2 text-[10px] font-bold ${u.verReportes ? 'bg-[#e5f7ec] text-success' : 'bg-[#f1f4f9] text-[#475569]'}`}>{u.verReportes ? 'Sí' : 'No'}</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}

        {tabActual === 'negocio' && esAdmin && (
          <>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 md:gap-6">
              <Field label="Nombre comercial"><input className={inputCls} value={s.negocio.nombre} onChange={setNeg('nombre')} /></Field>
              <Field label="RUC"><input className={inputCls} value={s.negocio.ruc} onChange={setNeg('ruc')} /></Field>
              <div className="md:col-span-2"><Field label="Dirección"><input className={inputCls} value={s.negocio.direccion} onChange={setNeg('direccion')} /></Field></div>
              <Field label="IGV (%)"><input className={inputCls} type="number" min="0" value={s.negocio.igv} onChange={setNeg('igv')} /></Field>
              <Field label="Meta diaria (S/)"><input className={inputCls} type="number" min="0" step="10" value={s.negocio.metaDiaria ?? 0} onChange={setNeg('metaDiaria')} /></Field>
            </div>

            <div className="mt-6 rounded-2xl border border-line p-4 md:p-6">
              <h3 className="text-base font-semibold">Valores por defecto para usuarios nuevos</h3>
              <small className="text-muted">Estas preferencias se aplicarán a cada usuario nuevo.</small>
              <div className="mt-4">
                <PanelAvisos
                  prefs={s.negocio.prefsNuevos || state.settings.negocio.prefsNuevos}
                  onChange={(actualizador) => setS((p) => ({
                    ...p,
                    negocio: {
                      ...p.negocio,
                      prefsNuevos: actualizador(p.negocio.prefsNuevos),
                    },
                  }))}
                  onProbar={(evento) => probar(evento, s.negocio.prefsNuevos)}
                />
              </div>
            </div>

            <div className="mt-6">
              <button className={`${btnGhost} w-full md:w-auto`} onClick={restablecer}>
                Restablecer datos de demostración
              </button>
            </div>
          </>
        )}

        {tabActual !== 'usuarios' && (
          <div className="mt-6 flex flex-wrap items-center justify-end gap-4 border-t border-line pt-6">
            {guardado && (
              <span className="inline-flex items-center gap-2 text-xs font-bold text-success" role="status">
                <Check size={14} aria-hidden="true" /> Guardado
              </span>
            )}
            <button className={btnPrimary} onClick={guardar}>Guardar cambios</button>
          </div>
        )}
      </section>

      {nuevoUsuario && <NuevoUsuarioModal onClose={() => setNuevoUsuario(false)} />}
    </>
  )
}
