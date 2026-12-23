import { useEffect, useState } from 'react'
import { ArrowLeft, ArrowRight, Check, Crosshair, Home, Lock, Mail, MapPin, ShieldCheck, Sparkles, UserRound, X } from 'lucide-react'
import { createGuestSession, loadAccounts, logInAccount, setSessionHome, signUpAccount, type HomeLocation, type HomePrecision, type Session } from '../services/accounts'
import type { Place } from '../services/types'
import LocationSearch from './LocationSearch'
import Wordmark from './Wordmark'

const GUEST_HOME: HomeLocation = { id: 'guest-mission', label: 'Mission Dolores, San Francisco', areaLabel: 'Mission Dolores', lat: 37.7599, lng: -122.4268, precision: 'area' }
const HOME_CHIPS: Place[] = [
  { id: 'chip-sf', label: 'San Francisco · Mission', areaLabel: 'Mission Dolores', lat: 37.7599, lng: -122.4268 },
  { id: 'chip-lon', label: 'London · Shoreditch', areaLabel: 'Shoreditch', lat: 51.5237, lng: -0.0757 },
  { id: 'chip-blr', label: 'Bengaluru · Indiranagar', areaLabel: 'Indiranagar', lat: 12.9719, lng: 77.6412 }
]

type Props = { mode?: 'onboarding' | 'edit'; initialAuth?: 'signup' | 'login'; existingSession?: Session | null; onComplete: (session: Session) => void; onCancel?: () => void }
export default function Onboarding({ mode = 'onboarding', initialAuth = 'signup', existingSession = null, onComplete, onCancel }: Props) {
  const [step, setStep] = useState<'account' | 'home'>(mode === 'edit' ? 'home' : 'account')
  const [auth, setAuth] = useState<'signup' | 'login'>(initialAuth)
  const [firstName, setFirstName] = useState('')
  const [email, setEmail] = useState('')
  const [error, setError] = useState('')
  const [workingSession, setWorkingSession] = useState<Session | null>(existingSession)
  const [precision, setPrecision] = useState<HomePrecision>(existingSession?.home?.precision ?? 'area')
  const [selected, setSelected] = useState<Place | null>(existingSession?.home ? { id: existingSession.home.id, label: existingSession.home.label, lat: existingSession.home.lat, lng: existingSession.home.lng, areaLabel: existingSession.home.areaLabel } : null)
  const [geoError, setGeoError] = useState('')
  const [locating, setLocating] = useState(false)

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape' && mode === 'edit' && onCancel) onCancel() }
    window.addEventListener('keydown', onKey); return () => window.removeEventListener('keydown', onKey)
  }, [mode, onCancel])
  const switchAuth = (next: 'signup' | 'login') => { setAuth(next); setError('') }
  const submitAccount = (event: React.FormEvent) => {
    event.preventDefault(); setError('')
    if (auth === 'signup') {
      const result = signUpAccount(firstName, email)
      if (!result.ok) { setError(result.error); return }
      setWorkingSession(result.session); setStep('home'); return
    }
    const result = logInAccount(email)
    if (!result.ok) { setError(result.error); return }
    if (result.session.home) { onComplete(result.session); return }
    setWorkingSession(result.session); setStep('home')
  }
  const continueAsGuest = () => { onComplete(createGuestSession(GUEST_HOME)) }
  const locate = () => {
    setGeoError('')
    if (!navigator.geolocation) { setGeoError('Geolocation is not available in this browser. Search an area instead.'); return }
    setLocating(true)
    navigator.geolocation.getCurrentPosition(position => {
      const lat = +position.coords.latitude.toFixed(5), lng = +position.coords.longitude.toFixed(5)
      setLocating(false); setSelected({ id: `geo-${lat}-${lng}`, label: `Current location · ${lat.toFixed(4)}, ${lng.toFixed(4)}`, areaLabel: 'Current area', lat, lng })
    }, () => { setLocating(false); setGeoError('Location permission unavailable. Search an area instead.') }, { timeout: 8000, maximumAge: 300000 })
  }
  const finishHome = () => {
    if (!selected || !workingSession) return
    const areaLabel = selected.areaLabel || selected.label.split(',')[0].trim()
    const home: HomeLocation = { id: selected.id, label: precision === 'exact' ? selected.label : areaLabel, areaLabel, lat: selected.lat, lng: selected.lng, precision }
    onComplete(setSessionHome(workingSession, home))
  }
  const returningAccounts = loadAccounts().length

  return <div className="animate-fade-in absolute inset-0 z-[70] flex items-center justify-center bg-black/10 p-4 backdrop-blur-md" role="dialog" aria-modal="true" aria-label={mode === 'edit' ? 'Change home area' : 'Welcome to stoop'}>
    <div className="liquid-glass liquid-glass-modal animate-fade-up relative w-full max-w-[440px] rounded-[28px] border border-white/70 bg-white/80 p-6 shadow-[0_24px_80px_rgba(0,0,0,0.18)] backdrop-blur-2xl sm:p-7">
      {mode === 'edit' && <button type="button" onClick={onCancel} aria-label="Close change home area" className="absolute top-5 right-5 grid h-8 w-8 place-items-center rounded-full bg-black/[0.045] text-slate-500 transition-colors duration-200 hover:bg-black/[0.08] hover:text-ink"><X size={15}/></button>}
      <div className="flex items-center justify-between"><Wordmark className="text-[27px]"/>{mode === 'onboarding' && <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-[10px] font-bold text-emerald-700 ring-1 ring-inset ring-emerald-200/70">{step === 'account' ? 'Step 1 of 2' : 'Step 2 of 2'}</span>}{mode === 'edit' && <span className="mr-9 rounded-full bg-emerald-50 px-2.5 py-1 text-[10px] font-bold text-emerald-700 ring-1 ring-inset ring-emerald-200/70">Home area</span>}</div>

      {step === 'account' && <div className="mt-5">
        <h2 className="text-[25px] font-extrabold leading-tight tracking-[-0.035em] text-ink">Know the street before<br/>you sign the lease.</h2>
        <p className="mt-2 text-[13px] leading-relaxed text-slate-500">Live noise, air quality, true rent and daily walks for any block on Earth.</p>
        <div className="mt-5 grid grid-cols-2 gap-1 rounded-2xl bg-black/[0.045] p-1">
          {(['signup', 'login'] as const).map(item => <button type="button" key={item} onClick={() => switchAuth(item)} aria-pressed={auth === item} className={`rounded-xl py-2.5 text-xs font-bold transition-colors duration-200 ${auth === item ? 'bg-white text-ink shadow-sm ring-1 ring-black/[0.04]' : 'text-slate-500 hover:text-ink'}`}>{item === 'signup' ? 'Sign Up' : 'Log In'}</button>)}
        </div>
        <form onSubmit={submitAccount} className="mt-4 space-y-3">
          {auth === 'signup' && <label className="block"><span className="mb-1.5 block text-[11px] font-bold text-slate-600">First Name</span><div className="flex h-11 items-center gap-2.5 rounded-xl border border-black/[0.06] bg-white/70 px-3.5 transition-colors duration-200 focus-within:border-emerald-400 focus-within:ring-2 focus-within:ring-emerald-100"><UserRound size={15} className="shrink-0 text-slate-400"/><input aria-label="First Name" autoComplete="given-name" value={firstName} onChange={event => setFirstName(event.target.value)} placeholder="e.g. Garv" className="min-w-0 flex-1 bg-transparent text-[13px] outline-none placeholder:text-slate-400"/></div></label>}
          <label className="block"><span className="mb-1.5 block text-[11px] font-bold text-slate-600">Email</span><div className="flex h-11 items-center gap-2.5 rounded-xl border border-black/[0.06] bg-white/70 px-3.5 transition-colors duration-200 focus-within:border-emerald-400 focus-within:ring-2 focus-within:ring-emerald-100"><Mail size={15} className="shrink-0 text-slate-400"/><input aria-label="Email" type="email" autoComplete="email" value={email} onChange={event => setEmail(event.target.value)} placeholder="you@example.com" className="min-w-0 flex-1 bg-transparent text-[13px] outline-none placeholder:text-slate-400"/></div></label>
          {error && <div role="alert" className="rounded-xl bg-rose-50 px-3 py-2.5 text-[11px] font-semibold leading-snug text-rose-700 ring-1 ring-inset ring-rose-200/70">{error}</div>}
          <button type="submit" className="flex h-11 w-full items-center justify-center gap-1.5 rounded-xl bg-ink text-[13px] font-bold text-white shadow-sm transition duration-200 hover:bg-slate-800 active:scale-[.99]">{auth === 'signup' ? 'Continue' : 'Log In'}<ArrowRight size={15}/></button>
        </form>
        {auth === 'login' && <p className="mt-2 text-center text-[10px] text-slate-400">{returningAccounts > 0 ? `${returningAccounts} local account${returningAccounts === 1 ? '' : 's'} saved in this browser.` : 'No local accounts yet — sign up takes 10 seconds.'}</p>}
        <div className="mt-5 flex items-center gap-3"><span className="h-px flex-1 bg-black/[0.06]"/><span className="text-[10px] font-semibold uppercase tracking-[0.12em] text-slate-400">or</span><span className="h-px flex-1 bg-black/[0.06]"/></div>
        <button type="button" onClick={continueAsGuest} className="mt-4 w-full py-1.5 text-center text-xs font-bold text-emerald-700 transition-colors duration-200 hover:text-emerald-800">Continue as guest (instant demo) <ArrowRight size={12} className="inline -mt-0.5"/></button>
        <div className="mt-5 flex items-start justify-center gap-1.5 text-[10px] leading-snug text-slate-400"><Lock size={11} className="mt-0.5 shrink-0"/><span>Local-only demo · saved in this browser<br/>No password, no backend, no tracking.</span></div>
      </div>}

      {step === 'home' && <div className="mt-5">
        <div className="flex items-center gap-2 text-[10px] font-extrabold uppercase tracking-[0.15em] text-emerald-700"><Sparkles size={12}/>{mode === 'edit' ? 'Change home area' : `Nice to meet you${workingSession?.firstName && workingSession.kind === 'account' ? `, ${workingSession.firstName}` : ''}`}</div>
        <h2 className="mt-1.5 text-[25px] font-extrabold leading-tight tracking-[-0.035em] text-ink">Where do you live?</h2>
        <p className="mt-1.5 text-[12px] leading-relaxed text-slate-500">We&apos;ll fly straight there and map real daily-life places, noise, air and walks around your next home.</p>
        <div className="mt-4 grid grid-cols-2 gap-2">
          <button type="button" onClick={() => setPrecision('area')} aria-pressed={precision === 'area'} className={`rounded-2xl border p-3 text-left transition duration-200 ${precision === 'area' ? 'border-emerald-300 bg-emerald-50/70 ring-2 ring-emerald-100' : 'border-black/[0.06] bg-white/50 hover:bg-black/[0.02]'}`}><div className="flex items-center justify-between"><span className="grid h-7 w-7 place-items-center rounded-lg bg-emerald-600 text-white"><ShieldCheck size={14}/></span>{precision === 'area' && <span className="grid h-4 w-4 place-items-center rounded-full bg-emerald-600 text-white"><Check size={10}/></span>}</div><div className="mt-2 text-[11px] font-bold leading-tight text-ink">Neighborhood / Area only</div><div className="mt-1 text-[9.5px] leading-snug text-emerald-700">Recommended · private</div></button>
          <button type="button" onClick={() => setPrecision('exact')} aria-pressed={precision === 'exact'} className={`rounded-2xl border p-3 text-left transition duration-200 ${precision === 'exact' ? 'border-slate-400 bg-slate-100/80 ring-2 ring-slate-200' : 'border-black/[0.06] bg-white/50 hover:bg-black/[0.02]'}`}><div className="flex items-center justify-between"><span className="grid h-7 w-7 place-items-center rounded-lg bg-ink text-white"><Home size={14}/></span>{precision === 'exact' && <span className="grid h-4 w-4 place-items-center rounded-full bg-ink text-white"><Check size={10}/></span>}</div><div className="mt-2 text-[11px] font-bold leading-tight text-ink">Exact address</div><div className="mt-1 text-[9.5px] leading-snug text-slate-400">Precise block-level brief</div></button>
        </div>
        <div className="mt-3"><LocationSearch placeholder="Search neighborhood, city or address…" onPick={place => { setSelected(place); setGeoError('') }} ariaLabel="Search home neighborhood or address"/></div>
        <div className="mt-2.5 flex flex-wrap gap-1.5">{HOME_CHIPS.map(chip => <button type="button" key={chip.id} onClick={() => { setSelected(chip); setGeoError('') }} className={`rounded-full px-2.5 py-1.5 text-[10px] font-bold transition duration-200 ${selected?.id === chip.id ? 'bg-emerald-600 text-white shadow-sm' : 'bg-black/[0.045] text-slate-600 hover:bg-black/[0.075] hover:text-ink'}`}>{chip.label}</button>)}</div>
        <button type="button" onClick={locate} disabled={locating} className="mt-2.5 flex w-full items-center justify-center gap-1.5 rounded-xl border border-black/[0.06] bg-white/55 py-2 text-[11px] font-bold text-slate-600 transition duration-200 hover:bg-white disabled:opacity-60"><Crosshair size={13} className={locating ? 'animate-spin' : ''}/>{locating ? 'Finding your area…' : 'Use my current location'}</button>
        {geoError && <div className="mt-2 rounded-xl bg-amber-50 px-3 py-2 text-[10px] font-semibold text-amber-800 ring-1 ring-inset ring-amber-200/70">{geoError}</div>}
        {selected && <div className="mt-3 flex items-start gap-2.5 rounded-2xl bg-emerald-50/80 p-3 ring-1 ring-inset ring-emerald-200/70"><span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-white text-emerald-700 shadow-sm"><MapPin size={14}/></span><div className="min-w-0"><div className="text-[10px] font-extrabold uppercase tracking-[0.1em] text-emerald-700">{precision === 'area' ? 'Your area' : 'Your exact address'}</div><div className="mt-0.5 line-clamp-2 text-[11.5px] font-bold leading-snug text-ink">{precision === 'area' ? (selected.areaLabel || selected.label.split(',')[0]) : selected.label}</div></div></div>}
        <button type="button" onClick={finishHome} disabled={!selected} className="mt-4 flex h-11 w-full items-center justify-center gap-1.5 rounded-xl bg-emerald-700 text-[13px] font-bold text-white shadow-sm transition duration-200 hover:bg-emerald-800 active:scale-[.99] disabled:cursor-not-allowed disabled:opacity-40">{mode === 'edit' ? 'Update Home Area' : 'Enter stoop'}<ArrowRight size={15}/></button>
        {mode === 'onboarding' && <button type="button" onClick={() => { setStep('account'); setError('') }} className="mt-3 flex w-full items-center justify-center gap-1 text-[11px] font-bold text-slate-400 transition-colors duration-200 hover:text-slate-700"><ArrowLeft size={12}/>Back to account</button>}
        <div className="mt-4 flex items-center justify-center gap-1.5 text-[10px] text-slate-400"><Lock size={10}/>Stored only on this device. Change it anytime from your profile.</div>
      </div>}
    </div>
  </div>
}
