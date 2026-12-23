import { useEffect, useRef, useState } from 'react'
import { AlertTriangle, ArrowLeft, ArrowRight, CheckCircle, ChevronDown, Footprints, Gauge, Info, Loader2, MapPin, RefreshCw, ShieldAlert, Sun, Trees, Wind, X } from 'lucide-react'
import type { CalmOutcome, CalmPreset } from '../appTypes'
import type { Place } from '../services/types'
import type { CalmRoute } from '../engine/calmWalk'
import { toneClass } from '../format'
import { resolveStateCentroidToMetro } from '../data/usStateHubs'
import LocationSearch from './LocationSearch'

export const calmPresets: CalmPreset[] = [
  { id: 'calm-sf', city: 'San Francisco', title: 'Haight-Ashbury → Chase Center', start: { id: 'calm-sf-start', label: 'Haight-Ashbury', lat: 37.7692, lng: -122.4481 }, dest: { id: 'calm-sf-dest', label: 'Chase Center', lat: 37.7680, lng: -122.3875 } },
  { id: 'calm-lon', city: 'London', title: 'Marble Arch → Bank', start: { id: 'calm-lon-start', label: 'Marble Arch', lat: 51.5136, lng: -0.1586 }, dest: { id: 'calm-lon-dest', label: 'Bank · City of London', lat: 51.5133, lng: -0.0886 } },
  { id: 'calm-blr', city: 'Bengaluru', title: 'Cubbon Park → Bangalore Palace', start: { id: 'calm-blr-start', label: 'Cubbon Park', lat: 12.9763, lng: 77.5946 }, dest: { id: 'calm-blr-dest', label: 'Bangalore Palace', lat: 12.9980, lng: 77.5920 } }
]
type Props = {
  start: Place | null; dest: Place | null; pickTarget: 'start' | 'dest'; setPickTarget: (target: 'start' | 'dest') => void
  onPickStart: (place: Place) => void; onPickDest: (place: Place) => void; onClearStart: () => void; onClearDest: () => void; onLoadPreset: (preset: CalmPreset) => void
  outcome: CalmOutcome | null; loading: boolean; error: string | null; onRetry: () => void; highlight: 'fastest' | 'calmest' | null; setHighlight: (route: 'fastest' | 'calmest' | null) => void; onHome: () => void
}

const pct = (value: number | null) => value == null ? 'Not scored' : `${Math.round(value * 100)}%`
const formatDurationMin = (min: number) => {
  const m = Math.round(min)
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)}h ${m % 60}m`
}
function MetricRows({ item }: { item: CalmRoute }) {
  return <div className="mt-3 space-y-2.5">
    <div><div className="flex items-center justify-between text-[10.5px] font-bold text-slate-600"><span className="flex items-center gap-1"><Gauge size={11}/>Highway exposure</span><span className="tabular-nums text-ink">{pct(item.highwayExposure)}</span></div><div className="mt-1 h-1.5 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-rose-500 transition-[width]" style={{ width: `${item.highwayExposure == null ? 0 : Math.max(2, item.highwayExposure * 100)}%` }}/></div><div className="mt-0.5 text-[9.5px] text-slate-400">Share within 60m of OSM motorway / trunk / primary / secondary</div></div>
    <div><div className="flex items-center justify-between text-[10.5px] font-bold text-slate-600"><span className="flex items-center gap-1"><Trees size={11}/>Park / greenway proximity</span><span className="tabular-nums text-ink">{pct(item.greenProximity)}</span></div><div className="mt-1 h-1.5 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-emerald-500 transition-[width]" style={{ width: `${item.greenProximity == null ? 0 : Math.max(2, item.greenProximity * 100)}%` }}/></div><div className="mt-0.5 text-[9.5px] text-slate-400">Parks within 120m: {pct(item.parkProximity)} · quiet footpaths within 35m: {pct(item.quietPathShare)}</div></div>
  </div>
}
function RouteCard({ item, kind, active, onHighlight }: { item: CalmRoute; kind: 'fastest' | 'calmest'; active: boolean; onHighlight: (kind: 'fastest' | 'calmest') => void }) {
  const calm = kind === 'calmest'
  return <button type="button" onMouseEnter={() => onHighlight(kind)} onClick={() => onHighlight(kind)} className={`group block w-full rounded-2xl border p-3.5 text-left transition duration-200 ${calm ? 'border-emerald-200 bg-gradient-to-br from-emerald-50 via-white to-teal-50' : 'border-slate-200 bg-gradient-to-br from-slate-50 to-white'} ${active ? calm ? 'shadow-[0_10px_28px_rgba(5,150,105,.16)] ring-2 ring-emerald-300' : 'shadow-[0_10px_28px_rgba(15,23,42,.10)] ring-2 ring-slate-300' : 'shadow-sm hover:-translate-y-0.5'}`}>
    <div className="flex items-center justify-between gap-2"><span className={`flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-[0.1em] ${calm ? 'text-emerald-800' : 'text-slate-600'}`}>{calm ? <span className="h-2 w-2 rounded-full bg-emerald-500 shadow-[0_0_0_3px_rgba(16,185,129,.18)]"/> : <span className="flex gap-0.5"><i className="block h-0.5 w-2 rounded-full bg-slate-500"/><i className="block h-0.5 w-2 rounded-full bg-slate-500"/><i className="block h-0.5 w-1 rounded-full bg-slate-500"/></span>}{calm ? 'Calmest / greenest' : 'Fastest'}</span><span className={`shrink-0 whitespace-nowrap rounded-full px-2 py-0.5 text-[10px] font-bold tabular-nums ${calm ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200 text-slate-700'}`}>{item.score}/100 calm</span></div>
    <div className="mt-2 flex items-baseline justify-between gap-2"><span className="text-[22px] font-black leading-none tracking-[-0.03em] text-ink tabular-nums">{formatDurationMin(item.durationMin)}</span><span className="text-[12.5px] font-extrabold text-slate-600 tabular-nums">{item.distanceKm} km</span></div>
    <div className={`mt-1 text-[10px] font-semibold ${calm ? 'text-emerald-700' : 'text-slate-400'}`}>{calm ? 'Emerald glow on the map' : 'Slate dashed line on the map'}</div>
    <MetricRows item={item}/>
  </button>
}

export default function CalmWalkPanel({ start, dest, pickTarget, setPickTarget, onPickStart, onPickDest, onClearStart, onClearDest, onLoadPreset, outcome, loading, error, onRetry, highlight, setHighlight, onHome }: Props) {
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
  }, [hasOutcome, start?.id, dest?.id, outcome?.routes.length, outcome?.fastest.route.durationS, outcome?.calmest.route.durationS])
  const advisory = outcome?.advisory ?? null
  const advisoryTone = advisory ? toneClass[advisory.tone] : toneClass.slate
  const same = outcome ? outcome.sameRoute : false
  const delta = outcome && !same ? { min: +(outcome.calmest.durationMin - outcome.fastest.durationMin).toFixed(1), km: +(outcome.calmest.distanceKm - outcome.fastest.distanceKm).toFixed(2), exp: outcome.calmest.highwayExposure != null && outcome.fastest.highwayExposure != null ? Math.round((outcome.calmest.highwayExposure - outcome.fastest.highwayExposure) * 100) : null, green: outcome.calmest.greenProximity != null && outcome.fastest.greenProximity != null ? Math.round((outcome.calmest.greenProximity - outcome.fastest.greenProximity) * 100) : null } : null
  return <section ref={panelRef} aria-label="Walk" className="ceramic pointer-events-auto max-h-[calc(100vh-11rem)] w-[370px] max-w-[calc(100vw-2rem)] overflow-y-auto rounded-[22px] border border-white/60 bg-white/75 p-5 shadow-[0_8px_32px_rgba(0,0,0,0.08)]">
    <div className="mb-3 text-[12px] font-bold text-slate-500">Walk to Destination · daily route check</div>
    <div className="flex items-center gap-2 text-[10px] font-extrabold uppercase tracking-[0.16em] text-emerald-700"><span className="h-1.5 w-1.5 rounded-full bg-emerald-500"/>Daily Walk</div>
    <h1 className="mt-1.5 text-[22px] font-extrabold leading-tight tracking-[-0.025em] text-ink">The shortest walk isn&apos;t<br/>always the nicest one.</h1>
    <p className="mt-2 text-xs leading-relaxed text-slate-500">Real OSRM walking alternatives scored on road exposure, green proximity, live air and UV.</p>

    <div className="mt-4">
      <button type="button" onClick={() => setPresetsOpen(open => !open)} aria-expanded={presetsOpen} className={`flex w-full items-center gap-2.5 rounded-xl text-left transition ${presetsOpen ? 'px-0.5 py-0.5 text-slate-400 hover:text-slate-600' : 'border border-slate-200/80 bg-slate-50/80 px-3 py-2.5 text-slate-700 shadow-sm hover:border-emerald-200 hover:bg-emerald-50/50'}`}>
        <span className={presetsOpen ? 'text-emerald-700' : 'grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-white text-emerald-700 shadow-sm ring-1 ring-slate-900/5'}><Footprints size={14}/></span>
        <span className="min-w-0 flex-1 text-[11px] font-extrabold uppercase tracking-[0.12em]">{presetsOpen ? 'Instant daily walks' : 'Change preset'}</span>
        <ChevronDown size={14} className={`shrink-0 transition-transform duration-200 ${presetsOpen ? 'rotate-180' : ''}`}/>
      </button>
      {presetsOpen && <div className="mt-2 space-y-1.5">{calmPresets.map(preset => <button type="button" key={preset.id} onClick={() => onLoadPreset(preset)} className="group flex w-full items-center gap-2.5 rounded-xl border border-slate-100 bg-slate-50/70 px-3 py-2.5 text-left transition hover:border-emerald-200 hover:bg-emerald-50/50">
        <span className="grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-white text-emerald-700 shadow-sm ring-1 ring-slate-900/5"><Footprints size={14}/></span>
        <span className="min-w-0 flex-1"><span className="block truncate text-[11.5px] font-bold text-ink">{preset.city}</span><span className="mt-0.5 block truncate text-[10px] text-slate-400">{preset.title}</span></span>
        <ArrowRight size={14} className="text-slate-300 transition group-hover:translate-x-0.5 group-hover:text-emerald-600"/>
      </button>)}</div>}
    </div>

    <div className="mt-4"><div className="flex items-center justify-between"><span className="text-[10px] font-extrabold uppercase tracking-[0.13em] text-slate-400">Start → Destination</span><div className="flex items-center gap-0.5 rounded-lg bg-slate-100 p-0.5 text-[9px] font-bold"><span className="pl-1.5 pr-1 text-slate-400">Map click:</span>{(['start', 'dest'] as const).map(target => <button type="button" key={target} onClick={() => setPickTarget(target)} aria-pressed={pickTarget === target} className={`rounded-md px-1.5 py-1 transition ${pickTarget === target ? 'bg-white text-emerald-800 shadow-sm' : 'text-slate-400'}`}>{target === 'start' ? 'Start' : 'Dest.'}</button>)}</div></div>
      <div className="mt-2 space-y-2">
        <div className={`rounded-xl border p-2.5 ${pickTarget === 'start' ? 'border-slate-300 bg-slate-50/70 ring-2 ring-slate-100' : 'border-slate-100 bg-white'}`}>
          <div className="flex items-center gap-2"><span className="grid h-6 w-6 shrink-0 place-items-center rounded-lg bg-slate-800 text-[9px] font-extrabold text-white">S</span><span className="text-[10px] font-bold uppercase tracking-[0.08em] text-slate-400">Start</span></div>
          {start ? <div className="mt-2 flex items-center gap-2 rounded-lg bg-slate-100/80 px-2.5 py-2"><MapPin size={12} className="shrink-0 text-slate-600"/><span className="min-w-0 flex-1 truncate text-[11px] font-semibold text-slate-700" title={start.label}>{start.label}</span><button type="button" onClick={onClearStart} aria-label="Clear start" className="rounded-full p-0.5 text-slate-400 hover:bg-white"><X size={12}/></button></div> : <div className="mt-2"><LocationSearch placeholder="Search start address or station…" onPick={place => onPickStart(resolveStateCentroidToMetro(place))} accent="slate" ariaLabel="Search Walk start"/></div>}
        </div>
        <div className="flex justify-center text-slate-300"><ArrowRight size={14} className="rotate-90"/></div>
        <div className={`rounded-xl border p-2.5 ${pickTarget === 'dest' ? 'border-emerald-300 bg-emerald-50/40 ring-2 ring-emerald-100' : 'border-slate-100 bg-white'}`}>
          <div className="flex items-center gap-2"><span className="grid h-6 w-6 shrink-0 place-items-center rounded-lg bg-emerald-600 text-[9px] font-extrabold text-white">D</span><span className="text-[10px] font-bold uppercase tracking-[0.08em] text-slate-400">Destination</span></div>
          {dest ? <div className="mt-2 flex items-center gap-2 rounded-lg bg-emerald-50 px-2.5 py-2 ring-1 ring-inset ring-emerald-100"><MapPin size={12} className="shrink-0 text-emerald-700"/><span className="min-w-0 flex-1 truncate text-[11px] font-semibold text-emerald-900" title={dest.label}>{dest.label}</span><button type="button" onClick={onClearDest} aria-label="Clear destination" className="rounded-full p-0.5 text-emerald-600/60 hover:bg-white"><X size={12}/></button></div> : <div className="mt-2"><LocationSearch placeholder="Search destination address…" onPick={place => onPickDest(resolveStateCentroidToMetro(place))} ariaLabel="Search Walk destination"/></div>}
        </div>
      </div>
      <div className="mt-1.5 flex items-center gap-1 text-[9.5px] text-slate-400"><MapPin size={10}/>Tip: click the map to fill the highlighted {pickTarget === 'start' ? 'start' : 'destination'}.</div>
    </div>

    {loading && <div className="mt-4 flex items-center gap-2.5 rounded-xl bg-emerald-50 px-3.5 py-3 text-xs font-semibold text-emerald-800"><Loader2 size={15} className="animate-spin"/>Checking OSRM walking routes, parks, roads &amp; live air…</div>}
    {error && !loading && <div className="mt-4 rounded-xl bg-amber-50 p-3.5 ring-1 ring-inset ring-amber-200"><div className="text-[11px] font-bold text-amber-900">OSRM could not find a walking route</div><div className="mt-1 text-[10px] leading-snug text-amber-800">{error}</div><button type="button" onClick={onRetry} className="mt-2 inline-flex items-center gap-1.5 rounded-lg bg-white px-2.5 py-1.5 text-[10px] font-bold text-amber-900 ring-1 ring-amber-200"><RefreshCw size={11}/>Retry live walk</button></div>}

    {outcome && !loading && <div ref={resultRef} className="animate-fade-up mt-4 scroll-mt-4">
      {!outcome.hasAlternative && <div className="mb-3 flex items-start gap-2 rounded-xl bg-slate-50 p-3 text-[10px] leading-snug text-slate-600 ring-1 ring-inset ring-slate-200"><Info size={14} className="mt-0.5 shrink-0 text-slate-500"/><span><b>OSRM returned only one walking route for this hop.</b> We show it once with its real measured trade-offs — we don&apos;t invent a second alternative.</span></div>}
      {outcome.hasAlternative && outcome.sameRoute && <div className="mb-3 flex items-start gap-2 rounded-xl bg-emerald-50 p-3 text-[10px] leading-snug text-emerald-900 ring-1 ring-inset ring-emerald-200"><CheckCircle size={14} className="mt-0.5 shrink-0 text-emerald-600"/><span><b>OSRM returned {outcome.routes.length} walking routes, and the fastest one also scores calmest here.</b> No scenic detour beats it on this data, so we show one route rather than a fake comparison.</span></div>}
      {outcome.partial.map(p => <div key={p} className="mb-2 flex items-start gap-2 rounded-xl bg-amber-50 px-3 py-2 text-[10px] font-semibold leading-snug text-amber-800 ring-1 ring-inset ring-amber-200"><AlertTriangle size={13} className="mt-0.5 shrink-0"/>{p}</div>)}

      {same ? <div><div className="mb-2 flex items-center justify-between"><h3 className="text-xs font-extrabold text-ink">{outcome.hasAlternative ? 'Fastest = calmest on this data' : 'Only route OSRM returned'}</h3><span className="text-[9px] font-semibold text-slate-400">{outcome.routes.length} OSRM {outcome.routes.length === 1 ? 'route' : 'alternatives'}</span></div>
        <RouteCard item={outcome.calmest} kind="calmest" active={highlight === 'calmest'} onHighlight={setHighlight}/>
      </div> : <div><div className="mb-2 flex items-center justify-between"><h3 className="text-xs font-extrabold text-ink">Fastest vs. Calmest</h3><span className="text-[9px] font-semibold text-slate-400">Hover or tap to highlight on map</span></div>
        <div className="space-y-2.5"><RouteCard item={outcome.calmest} kind="calmest" active={highlight === 'calmest'} onHighlight={setHighlight}/><RouteCard item={outcome.fastest} kind="fastest" active={highlight === 'fastest'} onHighlight={setHighlight}/></div>
        {delta && <div className="mt-2.5 rounded-xl bg-emerald-50/70 px-3 py-2 text-[10px] leading-snug text-emerald-900 ring-1 ring-inset ring-emerald-100"><b>The calm trade-off:</b> {delta.min === 0 ? 'same time' : `${delta.min > 0 ? '+' : ''}${delta.min} min`} · {delta.km === 0 ? 'same distance' : `${delta.km > 0 ? '+' : ''}${delta.km} km`}{delta.exp != null ? ` · ${delta.exp === 0 ? 'same highway exposure' : `${delta.exp < 0 ? delta.exp : `+${delta.exp}`} pp highway exposure`}` : ''}{delta.green != null ? ` · ${delta.green === 0 ? 'same green/quiet proximity' : `${delta.green > 0 ? '+' : ''}${delta.green} pp green/quiet proximity`}` : ''}.</div>}
      </div>}

      {advisory && <div className={`mt-3 rounded-2xl p-3.5 ring-1 ring-inset ${advisoryTone.bg} ${advisoryTone.border}`}>
        <div className={`flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-[0.12em] ${advisoryTone.text}`}>{advisory.tone === 'emerald' ? <CheckCircle size={13}/> : advisory.tone === 'amber' ? <Sun size={13}/> : advisory.tone === 'crimson' ? <ShieldAlert size={13}/> : <Wind size={13}/>}Air &amp; UV Walk Advisory</div>
        <div className={`mt-1.5 text-[12.5px] font-extrabold leading-snug ${advisoryTone.text}`}>{advisory.headline}</div>
        <div className={`mt-1 text-[10px] leading-snug ${advisoryTone.text} opacity-80`}>{advisory.detail}</div>
        <div className="mt-2.5 grid grid-cols-2 gap-2"><div className="rounded-lg bg-white/70 px-2.5 py-2 ring-1 ring-inset ring-white/80"><div className={`text-[9px] font-extrabold uppercase tracking-wide ${advisoryTone.text} opacity-70`}>US AQI</div><div className={`mt-0.5 text-[11px] font-bold ${advisoryTone.text} tabular-nums`}>{advisory.aqiLabel}</div></div><div className="rounded-lg bg-white/70 px-2.5 py-2 ring-1 ring-inset ring-white/80"><div className={`text-[9px] font-extrabold uppercase tracking-wide ${advisoryTone.text} opacity-70`}>UV index</div><div className={`mt-0.5 text-[11px] font-bold ${advisoryTone.text} tabular-nums`}>{advisory.uvLabel}</div></div></div>
      </div>}
      <div className="mt-3 flex items-center gap-1.5 text-[9px] leading-snug text-slate-400"><Info size={11} className="shrink-0"/>Scores are transparent comparisons, not safety guarantees. OSM may miss small parks or paths; live conditions can change.</div>
      <div aria-hidden className="h-40"/>
    </div>}
  </section>
}
