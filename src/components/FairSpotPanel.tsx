import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, Bike, Car, ChevronDown, Coffee, Footprints, Loader2, MapPin, RefreshCw, Sparkles, Trees, Users, UtensilsCrossed, X } from 'lucide-react'
import type { FairOrigin, FairOutcome, FairPreset } from '../appTypes'
import type { LatLng, Place, POI } from '../services/types'
import type { TravelMode } from '../services/osrm'
import LocationSearch from './LocationSearch'

export const fairPresets: FairPreset[] = [
  { id: 'blr-friends', city: 'Bengaluru', title: 'Bengaluru Family / Group Commute', mode: 'drive', origins: [
    { id: 'blr-koramangala', label: 'Koramangala · 5th Block', lat: 12.9352, lng: 77.6245 },
    { id: 'blr-whitefield', label: 'Whitefield', lat: 12.9698, lng: 77.7500 },
    { id: 'blr-indiranagar', label: 'Indiranagar', lat: 12.9784, lng: 77.6408 }
  ] },
  { id: 'sf-couple', city: 'San Francisco', title: 'San Francisco Couple Commute', mode: 'drive', origins: [
    { id: 'sf-fi-di', label: 'Financial District', lat: 37.7946, lng: -122.3999 },
    { id: 'sf-mission', label: 'Mission Dolores', lat: 37.7599, lng: -122.4268 }
  ] },
  { id: 'lon-dinner', city: 'London', title: 'London 3-Anchor Commute', mode: 'cycle', origins: [
    { id: 'lon-soho', label: 'Soho', lat: 51.5130, lng: -0.1360 },
    { id: 'lon-canary', label: 'Canary Wharf', lat: 51.5054, lng: -0.0235 },
    { id: 'lon-shoreditch', label: 'Shoreditch', lat: 51.5240, lng: -0.0770 }
  ] }
]
const transport: { key: TravelMode; label: string; icon: typeof Footprints }[] = [{ key: 'walk', label: 'Walk', icon: Footprints }, { key: 'drive', label: 'Drive', icon: Car }, { key: 'cycle', label: 'Cycle', icon: Bike }]
const venueIcon: Record<string, typeof Coffee> = { cafe: Coffee, restaurant: UtensilsCrossed, park: Trees }
const venueLabel: Record<string, string> = { cafe: 'Café', restaurant: 'Restaurant', park: 'Park / garden' }

type Props = {
  origins: FairOrigin[]; onAddOrigin: (place: Place) => void; onRemoveOrigin: (id: string) => void; onLoadPreset: (preset: FairPreset) => void; onClear: () => void
  mode: TravelMode; setMode: (mode: TravelMode) => void; outcome: FairOutcome | null; loading: boolean; error: string | null; onRetry: () => void
  selectedVenueId: string | null; onSelectVenue: (poi: POI) => void; onScoutFairZone: (candidate: LatLng) => void; onHome: () => void
}

export default function FairSpotPanel({ origins, onAddOrigin, onRemoveOrigin, onLoadPreset, onClear, mode, setMode, outcome, loading, error, onRetry, selectedVenueId, onSelectVenue, onScoutFairZone, onHome }: Props) {
  const [presetsOpen, setPresetsOpen] = useState(true)
  const panelRef = useRef<HTMLElement>(null)
  const resultRef = useRef<HTMLDivElement>(null)
  const hasOutcome = !!outcome && !loading
  useEffect(() => {
    if (!hasOutcome) { setPresetsOpen(true); return }
    setPresetsOpen(false)
    const timer = window.setTimeout(() => {
      const panel = panelRef.current, result = resultRef.current
      if (!panel || !result) return
      const panelRect = panel.getBoundingClientRect(), resultRect = result.getBoundingClientRect()
      panel.scrollTo({ top: Math.max(0, panel.scrollTop + resultRect.top - panelRect.top - 14), behavior: 'smooth' })
    }, 100)
    return () => window.clearTimeout(timer)
  }, [hasOutcome, outcome?.result.candidate.lat, outcome?.result.candidate.lng, outcome?.mode])
  const etas = outcome ? outcome.routes.map(item => item.etaSeconds).filter(Number.isFinite) : []
  const minEta = etas.length ? Math.min(...etas) : 0
  const maxEta = etas.length ? Math.max(...etas) : 0
  const minMin = etas.length ? Math.round(minEta / 60) : 0, maxMin = etas.length ? Math.round(maxEta / 60) : 0
  // Derive the visible gap from the same rounded ETAs shown to the user so the arithmetic always adds up.
  const gap = maxMin - minMin
  return <section ref={panelRef} aria-label="Fair Spot" className="ceramic pointer-events-auto max-h-[calc(100vh-11rem)] w-[370px] max-w-[calc(100vw-2rem)] overflow-y-auto rounded-[22px] border border-white/60 bg-white/75 p-5 shadow-[0_8px_32px_rgba(0,0,0,0.08)]">
    <button type="button" onClick={onHome} className="mb-3 inline-flex items-center gap-1.5 rounded-full bg-black/[0.045] px-2.5 py-1.5 text-[11px] font-bold text-slate-600 transition-colors duration-200 hover:bg-black/[0.075] hover:text-ink"><ArrowLeft size={13}/>Home</button>
    <div className="flex items-center gap-2 text-[10px] font-extrabold uppercase tracking-[0.16em] text-emerald-700"><span className="h-1.5 w-1.5 rounded-full bg-emerald-500"/>Fair Spot</div>
    <h1 className="mt-1.5 text-[22px] font-extrabold leading-tight tracking-[-0.025em] text-ink">Meet where nobody<br/>gets the short straw.</h1>
    <p className="mt-2 text-xs leading-relaxed text-slate-500">Real OSRM travel times from every start. Minimises the worst trip <em>and</em> the unfairness gap — never a straight-line midpoint.</p>

    <div className="mt-4">
      <button type="button" onClick={() => setPresetsOpen(open => !open)} aria-expanded={presetsOpen} className={`flex w-full items-center gap-2.5 rounded-xl text-left transition ${presetsOpen ? 'px-0.5 py-0.5 text-slate-400 hover:text-slate-600' : 'border border-slate-200/80 bg-slate-50/80 px-3 py-2.5 text-slate-700 shadow-sm hover:border-emerald-200 hover:bg-emerald-50/50'}`}>
        <span className={presetsOpen ? 'text-emerald-700' : 'grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-white text-emerald-700 shadow-sm ring-1 ring-slate-900/5'}><Users size={14}/></span>
        <span className="min-w-0 flex-1 text-[11px] font-extrabold uppercase tracking-[0.12em]">{presetsOpen ? 'Try a real crew' : 'Change preset'}</span>
        <ChevronDown size={14} className={`shrink-0 transition-transform duration-200 ${presetsOpen ? 'rotate-180' : ''}`}/>
      </button>
      {presetsOpen && <div className="mt-2 space-y-1.5">{fairPresets.map(preset => <button type="button" key={preset.id} onClick={() => onLoadPreset(preset)} className="group flex w-full items-center gap-2.5 rounded-xl border border-slate-100 bg-slate-50/70 px-3 py-2.5 text-left transition hover:border-emerald-200 hover:bg-emerald-50/50">
        <span className="grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-white text-emerald-700 shadow-sm ring-1 ring-slate-900/5"><Users size={14}/></span>
        <span className="min-w-0 flex-1"><span className="block truncate text-[11.5px] font-bold text-ink">{preset.title}</span><span className="mt-0.5 block truncate text-[10px] text-slate-400">{preset.origins.map(o => o.label.split(' · ')[0]).join(' + ')}</span></span>
        <ArrowRight size={14} className="text-slate-300 transition group-hover:translate-x-0.5 group-hover:text-emerald-600"/>
      </button>)}</div>}
    </div>

    <div className="mt-4"><div className="flex items-center justify-between"><span className="text-[10px] font-extrabold uppercase tracking-[0.13em] text-slate-400">How everyone travels</span></div>
      <div className="mt-2 grid grid-cols-3 gap-1 rounded-xl bg-slate-100/90 p-1">{transport.map(item => { const Icon = item.icon; return <button type="button" key={item.key} onClick={() => setMode(item.key)} aria-pressed={mode === item.key} className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-[11px] font-bold transition ${mode === item.key ? 'bg-white text-emerald-800 shadow-sm ring-1 ring-slate-900/5' : 'text-slate-500 hover:text-slate-800'}`}><Icon size={14}/>{item.label}</button> })}</div>
      {mode !== 'drive' && <div className="mt-1.5 text-[9.5px] leading-snug text-slate-400">{mode === 'walk' ? 'Walking times come from the FOSSGIS OSRM foot profile — not car times relabelled.' : 'Cycling times come from the FOSSGIS OSRM bike profile — not car times relabelled.'}</div>}
    </div>

    <div className="mt-4"><div className="flex items-center justify-between"><span className="text-[10px] font-extrabold uppercase tracking-[0.13em] text-slate-400">Starting pins <span className="tabular-nums">{origins.length}/5</span></span>{origins.length > 0 && <button type="button" onClick={onClear} className="text-[10px] font-bold text-slate-400 transition hover:text-rose-600">Clear all</button>}</div>
      <div className="mt-2 space-y-1.5">{origins.map((origin, index) => <div key={origin.id} className="flex items-center gap-2.5 rounded-xl border border-slate-100 bg-white px-2.5 py-2 shadow-sm">
        <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full text-[11px] font-extrabold text-white shadow-sm" style={{ backgroundColor: origin.color }}>{origin.letter}</span>
        <span className="min-w-0 flex-1 truncate text-[11.5px] font-semibold text-slate-700" title={origin.label}>{origin.label}</span>
        <button type="button" onClick={() => onRemoveOrigin(origin.id)} aria-label={`Remove starting pin ${origin.letter}: ${origin.label}`} className="grid h-6 w-6 shrink-0 place-items-center rounded-full text-slate-300 transition hover:bg-rose-50 hover:text-rose-600"><X size={13}/></button>
        {index === 0 && <span className="sr-only">First starting pin</span>}
      </div>)}</div>
      {origins.length < 5 ? <div className="mt-2"><LocationSearch placeholder={origins.length === 0 ? 'Add a start: address, station, café…' : `Add start ${String.fromCharCode(65 + origins.length)}…`} onPick={onAddOrigin} ariaLabel="Search a starting location"/><div className="mt-1.5 flex items-center gap-1 text-[9.5px] text-slate-400"><MapPin size={10}/>or click anywhere on the map to drop a pin</div></div> : <div className="mt-2 rounded-xl bg-slate-50 px-3 py-2 text-[10px] text-slate-500">5 pins is the maximum — remove one to add another.</div>}
    </div>

    {origins.length > 0 && origins.length < 2 && <div className="mt-4 rounded-xl border border-dashed border-emerald-200 bg-emerald-50/40 px-3.5 py-3 text-[11px] leading-snug text-emerald-900"><b>One more start needed.</b> Add at least 2 pins (up to 5) and the solver will run automatically.</div>}
    {loading && <div className="mt-4 flex items-center gap-2.5 rounded-xl bg-emerald-50 px-3.5 py-3 text-xs font-semibold text-emerald-800"><Loader2 size={15} className="animate-spin"/>Solving the minimax sweet spot with live OSRM…</div>}
    {error && !loading && <div className="mt-4 rounded-xl bg-amber-50 p-3.5 ring-1 ring-inset ring-amber-200"><div className="text-[11px] font-bold text-amber-900">OSRM could not finish this solve</div><div className="mt-1 text-[10px] leading-snug text-amber-800">{error}</div><button type="button" onClick={onRetry} className="mt-2 inline-flex items-center gap-1.5 rounded-lg bg-white px-2.5 py-1.5 text-[10px] font-bold text-amber-900 ring-1 ring-amber-200"><RefreshCw size={11}/>Retry live solve</button></div>}

    {outcome && !loading && <div ref={resultRef} className="animate-fade-up mt-4 scroll-mt-4">
      <div className="rounded-[18px] border border-emerald-200/70 bg-gradient-to-br from-emerald-50 via-white/80 to-teal-50 p-4 shadow-sm">
        <div className="flex items-center justify-between"><div className="flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-[0.13em] text-emerald-800"><Sparkles size={13}/>True Fair Travel-Time Sweet Spot</div><span className="rounded-full bg-white/70 px-2 py-0.5 text-[9px] font-bold text-emerald-700 ring-1 ring-emerald-200">{mode === 'drive' ? 'Drive' : mode === 'walk' ? 'Walk' : 'Cycle'}</span></div>
        <div className="mt-2 text-[17px] font-extrabold leading-tight tracking-[-0.02em] text-emerald-950">Max spread: {gap} min <span className="font-semibold text-emerald-800/80">— everyone arrives in {minMin}–{maxMin} min</span></div>
        <div className="mt-3 space-y-2.5">{outcome.routes.map(item => <div key={item.origin.id}>
          <div className="flex items-center gap-2 text-[11.5px] font-bold text-slate-700"><span className="grid h-5 w-5 place-items-center rounded-full text-[9px] text-white" style={{ backgroundColor: item.origin.color }}>{item.origin.letter}</span><span className="min-w-0 flex-1 truncate" title={item.origin.label}>{item.origin.label}</span><span className="tabular-nums text-emerald-900">{Math.round(item.etaSeconds / 60)} min</span></div>
          <div className="mt-1 ml-7 h-1.5 overflow-hidden rounded-full bg-emerald-100/80"><div className="h-full rounded-full bg-emerald-500" style={{ width: `${maxEta > 0 ? Math.max(8, (item.etaSeconds / maxEta) * 100) : 0}%` }}/></div>
        </div>)}</div>
        <div className="mt-3 text-[9.5px] leading-snug text-emerald-800/70">Minimax objective: worst travel time + 25% of the spread. {outcome.result.evaluated} real road-routed candidates over {outcome.result.iterations} refinement stages.</div>
        {outcome.partial.map(p => <div key={p} className="mt-2 rounded-lg bg-amber-50 px-2.5 py-1.5 text-[10px] font-semibold text-amber-800 ring-1 ring-inset ring-amber-200">{p}</div>)}
        <button type="button" onClick={() => onScoutFairZone(outcome.result.candidate)} className="mt-3 flex w-full items-center justify-center gap-1.5 rounded-xl bg-emerald-700 py-2.5 text-xs font-bold text-white shadow-sm transition hover:bg-emerald-800">Scout This Fair Zone <ArrowRight size={14}/></button>
      </div>

      <div className="mt-4"><div className="flex items-end justify-between"><h3 className="text-xs font-extrabold text-ink">Real places inside the Fair Zone</h3><span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[9px] font-bold text-emerald-700 tabular-nums">{outcome.venues.length} · {outcome.result.radiusM}m halo</span></div>
        <div className="mt-1.5 text-[10px] leading-snug text-slate-400">Emerald halo is a {outcome.result.radiusM}m walk-around of the solver&apos;s pick. Tap a place to fly to its map pin.</div>
        <div className="mt-2 space-y-1.5">{outcome.venues.map(venue => { const Icon = venueIcon[venue.category] ?? Coffee; const active = selectedVenueId === venue.id; return <button type="button" key={venue.id} onClick={() => onSelectVenue(venue)} className={`flex w-full items-center gap-2.5 rounded-xl border px-2.5 py-2 text-left transition ${active ? 'border-emerald-300 bg-emerald-50 ring-2 ring-emerald-100' : 'border-slate-100 bg-white hover:border-emerald-200 hover:bg-emerald-50/40'}`}>
          <span className={`grid h-7 w-7 shrink-0 place-items-center rounded-lg ${venue.category === 'cafe' ? 'bg-violet-50 text-violet-700' : venue.category === 'restaurant' ? 'bg-orange-50 text-orange-600' : 'bg-emerald-50 text-emerald-700'}`}><Icon size={13}/></span>
          <span className="min-w-0 flex-1"><span className="block truncate text-[11.5px] font-bold text-slate-700">{venue.name}</span><span className="block text-[9.5px] text-slate-400">{venueLabel[venue.category] ?? venue.category} · {venue.distanceM ?? 0}m from centre</span></span>
          <ArrowRight size={12} className="shrink-0 text-slate-300"/>
        </button> })}</div>
        {outcome.venues.length === 0 && <div className="mt-2 rounded-xl border border-dashed border-slate-200 p-3 text-[10px] leading-snug text-slate-500">No named cafés, restaurants or parks were mapped inside this halo by OSM right now. The travel-time result above is still live; try expanding to Scout Street for the wider block.</div>}
      </div>
    </div>}
  </section>
}
