import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Plus, ShieldCheck, ChevronRight, Eye, EyeOff } from 'lucide-react'
import { useStore } from '../store/StoreContext'
import { DEMO_USERS } from '../data/seed'
import { mensaje } from '../utils/messages'

const inputCls = 'h-10 min-h-[44px] min-w-[44px] w-full rounded-lg border border-line bg-white px-4 text-[13px] transition placeholder:text-placeholder focus:border-primary md:min-h-0 md:min-w-0'
const btnPrimaryFull = 'inline-flex h-12 min-h-[44px] min-w-[44px] w-full items-center justify-center gap-2 rounded-lg border border-transparent bg-primary px-6 text-[13px] font-bold text-white shadow-[0_6px_14px_rgba(37,99,255,0.28)] transition hover:bg-primary-dark active:translate-y-px disabled:opacity-50'

export default function Login() {
  const { login, notify, state } = useStore()
  const nav = useNavigate()
  const [email, setEmail] = useState(DEMO_USERS[0].email)
  const [pass, setPass] = useState(DEMO_USERS[0].pass)
  const [show, setShow] = useState(false)
  const [remember, setRemember] = useState(true)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  const submit = (e) => {
    e.preventDefault()
    setError('')
    setLoading(true)
    setTimeout(() => {
      const account = state.users.find(
        (user) => user.email.toLowerCase() === email.trim().toLowerCase()
          && user.pass === pass
          && user.estado !== 'Inactivo'
      )
      if (account) {
        login(account.id, remember)
        nav('/')
      } else {
        setError('Correo o contraseña incorrectos.')
        setLoading(false)
        notify({
          tipo: 'error',
          evento: 'error',
          ...mensaje('error', {
            titulo: 'No pudimos iniciar sesión',
            texto: 'Correo o contraseña incorrectos.',
          }, state.user?.prefs),
        })
      }
    }, 450)
  }

  return (
    <div className="grid min-h-screen bg-white lg:grid-cols-2">
      <section className="relative hidden flex-col justify-between bg-[radial-gradient(circle_at_20%_85%,rgba(59,103,230,0.55),transparent_55%),linear-gradient(160deg,#0f2358,#0c1d4d)] p-8 text-white lg:flex lg:p-12 xl:p-16">
        <div className="flex items-center gap-2 text-base">
          <span className="grid h-8 w-8 place-items-center rounded-lg bg-white text-primary"><Plus size={18} /></span>
          <strong>Botica Salud</strong>
        </div>
        <div>
          <small className="text-[10px] font-bold tracking-[0.08em] text-[#7fa6ff]">GESTIÓN FARMACÉUTICA</small>
          <h1 className="my-4 text-[46px] leading-[1.08] font-medium tracking-[-0.03em]">Todo tu negocio,<br />en un solo lugar.</h1>
          <p className="max-w-[340px] text-sm leading-relaxed text-[#c3d2ff]">Administra ventas, inventario y reportes con una experiencia simple y segura.</p>
          <div className="mt-8 flex items-center gap-4">
            <span className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-white/10 text-white"><ShieldCheck size={18} /></span>
            <div>
              <strong>Información protegida</strong>
              <small className="text-white/70">Acceso seguro para todo tu equipo</small>
            </div>
          </div>
        </div>
        <small className="text-white/60">© {new Date().getFullYear()} Botica Salud</small>
      </section>

      <section className="grid place-items-center p-4 md:p-8">
        <form className="flex w-full max-w-[380px] flex-col gap-4" onSubmit={submit}>
          <small className="text-[10px] font-bold tracking-[0.08em] text-primary">BIENVENIDO DE NUEVO</small>
          <h2 className="-mt-2 text-3xl font-medium tracking-[-0.02em]">Inicia sesión</h2>
          <p className="-mt-2 text-xs text-muted">Ingresa tus credenciales para continuar.</p>

          <label className="flex flex-col gap-2">
            <span className="text-[11px] font-bold text-[#334155]">Correo electrónico</span>
            <input className={inputCls} type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
          </label>

          <label className="flex flex-col gap-2">
            <span className="text-[11px] font-bold text-[#334155]">Contraseña</span>
            <div className="relative">
              <input className={`${inputCls} pr-12`} type={show ? 'text' : 'password'} value={pass} onChange={(e) => setPass(e.target.value)} required />
              <button type="button" className="absolute top-1/2 right-1 grid min-h-[44px] min-w-[44px] -translate-y-1/2 place-items-center border-0 bg-transparent p-2 text-muted md:min-h-0 md:min-w-0" onClick={() => setShow((s) => !s)} aria-label={show ? 'Ocultar contraseña' : 'Mostrar contraseña'} aria-pressed={show}>
                {show ? <EyeOff size={15} aria-hidden="true" /> : <Eye size={15} aria-hidden="true" />}
              </button>
            </div>
          </label>

          <div className="flex flex-wrap items-center justify-between gap-4">
            <label className="inline-flex min-h-[44px] items-center gap-2 text-xs font-semibold text-primary">
              <input className="h-4 w-4 accent-primary" type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} /> Recordarme
            </label>
            <button
              type="button"
              className="min-h-[44px] min-w-[44px] text-[10px] font-bold text-primary md:min-h-0 md:min-w-0"
              onClick={() => notify({
                tipo: 'warn',
                evento: 'advertencia',
                ...mensaje('advertencia', {
                  titulo: 'Recuperar contraseña',
                  texto: 'Pide a tu administrador que restablezca tu acceso.',
                }, state.user?.prefs),
              })}
            >
              ¿Olvidaste tu contraseña?
            </button>
          </div>

          {error && <p className="text-[11px] font-normal not-italic text-red-600">{error}</p>}

          <button className={btnPrimaryFull} disabled={loading}>
            {loading ? 'Ingresando…' : <>Ingresar <ChevronRight size={15} /></>}
          </button>
          <p className="flex items-center justify-center gap-2 text-[10px] text-muted"><ShieldCheck size={12} /> Conexión segura y cifrada</p>
          <p className="text-center text-[11px] text-muted">
            Demo: {DEMO_USERS[0].email} / {DEMO_USERS[0].pass}
            <br />
            Vendedor: {DEMO_USERS[1].email} / {DEMO_USERS[1].pass}
          </p>
        </form>
      </section>
    </div>
  )
}
