import { AlertTriangle, ArrowLeft, ArrowRight, Check, CheckCircle2, ExternalLink, Footprints, Leaf, Loader2, MapPin, MoonStar, Plus, Sparkles, Utensils, Wind } from 'lucide-react'
import type { ReactNode } from 'react'
import type { Currency } from '../appTypes'
import type { ScoutData } from '../services/types'
import type { LivabilityResult, Weights } from '../engine/livability'
import { listingLinks } from '../services/listingLinks'
import { formatMoney, toneClass } from '../format'

type Props = {
  data: ScoutData | null; loading: boolean; result: LivabilityResult | null; weights: Weights; setWeights: (w: Weights) => void
  rent: string; setRent: (v: string) => void; commute: string; setCommute: (v: string) => void; commuteCost: string; setCommuteCost: (v: string) => void
  currency: Currency; setCurrency: (c: Currency) => void
  onSave: () => void; isSaved: boolean; savedCount: number; onOpenCompare: () => void; onStarter: (place: { id: string; label: string; lat: number; lng: number }) => void; onTestCalmWalk: (data: ScoutData) => void; onHome: () => void
}
const weightRows: { key: keyof Weights; label: string; icon: ReactNode }[] = [
  { key: 'quietSleep', label: 'Quiet Sleep', icon: <MoonStar size={15} /> }, { key: 'walkability', label: 'Walkability', icon: <Footprints size={15} /> },
  { key: 'cleanAir', label: 'Clean Air', icon: <Wind size={15} /> }, { key: 'dining', label: 'Dining & Cafés', icon: <Utensils size={15} /> }
]
const starters = [
  { name: 'San Francisco', label: 'Mission Dolores', lat: 37.7599, lng: -122.4268, currency: '$' as Currency },
  { name: 'London', label: 'Shoreditch', lat: 51.5237, lng: -0.0757, currency: '£' as Currency },
  { name: 'Bengaluru', label: 'Indiranagar', lat: 12.9719, lng: 77.6412, currency: '₹' as Currency }
]

export default function ScoutPanel({ data, loading, result, weights, setWeights, rent, setRent, commute, setCommute, commuteCost, setCommuteCost, currency, setCurrency, onSave, isSaved, savedCount, onOpenCompare, onStarter, onTestCalmWalk, onHome }: Props) {
  return <section aria-label="Scout Street" className="ceramic pointer-events-auto max-h-[calc(100vh-11rem)] w-[370px] max-w-[calc(100vw-2rem)] overflow-y-auto rounded-[22px] border border-white/60 bg-white/75 p-5 shadow-[0_8px_32px_rgba(0,0,0,0.08)]">
    <button type="button" onClick={onHome} className="mb-3 inline-flex items-center gap-1.5 rounded-full bg-black/[0.045] px-2.5 py-1.5 text-[11px] font-bold text-slate-600 transition-colors duration-200 hover:bg-black/[0.075] hover:text-ink"><ArrowLeft size={13}/>Home</button>
    {loading && <div className="mb-4 flex items-center gap-2.5 rounded-xl bg-emerald-50 px-3 py-2.5 text-xs font-semibold text-emerald-800"><Loader2 className="animate-spin" size={15} />Fetching live OSM, weather, air &amp; Wikipedia…</div>}
    {!data && <div>
      <div className="flex items-center gap-2 text-[10px] font-extrabold uppercase tracking-[0.16em] text-emerald-700"><span className="h-1.5 w-1.5 rounded-full bg-emerald-500"/>Street intelligence</div>
      <h2 className="mt-2 text-[22px] font-extrabold leading-tight tracking-[-0.025em] text-ink">Know your street<br/>before you move.</h2>
      <p className="mt-2.5 text-[13px] leading-relaxed text-slate-500">Search any address, drop a pin on the map, or start with a real block. Every metric is live.</p>
      <div className="mt-5 text-[10px] font-extrabold uppercase tracking-[0.14em] text-slate-400">Instant real-world starters</div>
      <div className="mt-2 space-y-2">{starters.map(s => <button type="button" key={s.name} onClick={() => { setCurrency(s.currency); onStarter({ id: `starter-${s.name}`, label: `${s.name} · ${s.label}`, lat: s.lat, lng: s.lng }) }} className="group flex w-full items-center gap-3 rounded-xl border border-slate-100 bg-slate-50/70 p-3 text-left transition hover:border-emerald-200 hover:bg-emerald-50/50">
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-white text-emerald-700 shadow-sm ring-1 ring-slate-900/5"><MapPin size={16}/></span>
        <span className="min-w-0 flex-1"><span className="block text-[13px] font-bold text-ink">{s.name}</span><span className="block text-[11px] text-slate-500">{s.label}</span></span>
        <ArrowRight size={15} className="text-slate-300 transition group-hover:translate-x-0.5 group-hover:text-emerald-600"/>
      </button>)}</div>
    </div>}
    {data && <>
      <div className="flex items-center gap-2 text-[10px] font-extrabold uppercase tracking-[0.16em] text-emerald-700"><span className="h-1.5 w-1.5 rounded-full bg-emerald-500"/>Scout Street</div>
      <h1 className="mt-1.5 line-clamp-2 text-xl font-extrabold leading-tight tracking-[-0.025em] text-ink" title={data.place.label}>{data.place.label}</h1>
      {!loading && <div className="mt-2.5 flex flex-wrap gap-1.5 text-[10px] font-bold">
        {data.partial.length === 0 ? <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-emerald-800 ring-1 ring-inset ring-emerald-200/70">All live feeds connected</span> : data.partial.map(p => <span key={p} className="rounded-full bg-amber-50 px-2.5 py-1 text-amber-800 ring-1 ring-inset ring-amber-200/80">{p}</span>)}
      </div>}
      <button type="button" onClick={() => onTestCalmWalk(data)} className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50/60 py-2 text-xs font-bold text-emerald-800 transition hover:bg-emerald-100/70"><Footprints size={15}/>Test Calm Walk from Here<ArrowRight size={14}/></button>

      {result && <div className="ceramic-card mt-4 rounded-[18px] border border-black/[0.055] bg-white/55 p-4 shadow-sm">
        <div className="flex items-end justify-between gap-3">
          <div><div className="text-[10px] font-bold uppercase tracking-[0.12em] text-slate-400">Livability score</div><div className="mt-0.5 flex items-baseline gap-1"><span className="text-[42px] font-black leading-none tracking-[-0.05em] text-ink tabular-nums">{result.score}</span><span className="text-sm font-semibold text-slate-400">/100</span></div></div>
          <div className="text-right">
            {result.trueMonthlyCost != null ? <><div className="text-[10px] font-bold uppercase tracking-[0.1em] text-slate-400">True all-in / mo</div><div className="mt-0.5 text-[17px] font-extrabold text-ink tabular-nums">{formatMoney(result.trueMonthlyCost, currency)}</div><div className="mt-0.5 text-[9px] text-slate-400">rent + commute fare</div></> : <div className="max-w-[125px] text-right text-[10px] leading-snug text-slate-400">Add rent below for true monthly cost</div>}
          </div>
        </div>
        <div className="mt-4 space-y-3">{result.components.map(c => <div key={c.label}>
          <div className="flex justify-between text-xs font-bold text-slate-700"><span>{c.label}</span><span className="tabular-nums">{c.score}</span></div>
          <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-slate-100"><div className={`h-full rounded-full transition-[width] duration-500 ${c.score >= 70 ? 'bg-emerald-500' : c.score >= 50 ? 'bg-amber-400' : 'bg-rose-500'}`} style={{ width: `${c.score}%` }} /></div>
          <div className="mt-1 text-[10.5px] leading-snug text-slate-500">{c.citation}</div>
        </div>)}</div>
      </div>}

      <div className="mt-5"><div className="flex items-center justify-between"><h3 className="text-xs font-extrabold text-ink">Your priorities</h3><span className="text-[10px] text-slate-400">Drag to personalise</span></div>
        {weightRows.map(row => <label key={row.key} className="mt-3 block text-[11px] font-semibold text-slate-600"><span className="flex items-center gap-2"><span className="text-emerald-700">{row.icon}</span>{row.label}<span className="ml-auto rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-600 tabular-nums">{weights[row.key]}</span></span><input aria-label={`${row.label} priority`} type="range" min={0} max={10} value={weights[row.key]} onChange={e => setWeights({ ...weights, [row.key]: +e.target.value })} className="mt-1.5 h-1.5 w-full cursor-pointer accent-emerald-700" /></label>)}
      </div>

      <div className="mt-5 ceramic-card rounded-[18px] bg-black/[0.035] p-3.5 ring-1 ring-inset ring-black/[0.045]">
        <div className="flex items-center justify-between"><h3 className="text-xs font-extrabold text-ink">True all-in monthly cost</h3><select aria-label="Currency" value={currency} onChange={e => setCurrency(e.target.value as Currency)} className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-bold text-slate-600 outline-none">{['₹', '$', '£', '€'].map(c => <option key={c} value={c}>{c}</option>)}</select></div>
        <div className="mt-2.5 grid grid-cols-3 gap-2">
          <label className="col-span-1 text-[10px] font-semibold text-slate-500">Monthly rent<input aria-label="Monthly rent" inputMode="numeric" value={rent} onChange={e => setRent(e.target.value.replace(/[^\d]/g, ''))} className="mt-1 h-9 w-full rounded-lg border border-slate-200 bg-white px-2 text-xs font-semibold text-ink outline-none focus:border-emerald-400 tabular-nums" placeholder="45000" /></label>
          <label className="col-span-1 text-[10px] font-semibold text-slate-500">Commute (min, 1-way)<input aria-label="Commute minutes one way" inputMode="numeric" value={commute} onChange={e => setCommute(e.target.value.replace(/[^\d]/g, ''))} className="mt-1 h-9 w-full rounded-lg border border-slate-200 bg-white px-2 text-xs font-semibold text-ink outline-none focus:border-emerald-400 tabular-nums" placeholder="30" /></label>
          <label className="col-span-1 text-[10px] font-semibold text-slate-500">Round-trip fare / day<input aria-label="Round trip commute fare per day" inputMode="numeric" value={commuteCost} onChange={e => setCommuteCost(e.target.value.replace(/[^\d]/g, ''))} className="mt-1 h-9 w-full rounded-lg border border-slate-200 bg-white px-2 text-xs font-semibold text-ink outline-none focus:border-emerald-400 tabular-nums" placeholder="120" /></label>
        </div>
        {result?.monthlyRent != null && <div className="mt-2.5 rounded-lg bg-white px-2.5 py-2 text-[10px] leading-relaxed text-slate-500 ring-1 ring-slate-100"><span className="font-semibold text-slate-700">Formula:</span> rent{result.monthlyCommuteCost != null ? ` + ${result.workdaysPerMonth} round trips × fare` : ''} = <span className="font-extrabold text-emerald-700 tabular-nums">{formatMoney(result.trueMonthlyCost ?? result.monthlyRent, currency)}</span>{result.monthlyCommuteCost == null ? ' (rent only — add fare to include commuting)' : ''}. Time is shown, never priced with invented wages.</div>}
      </div>

      <div className="mt-3 grid grid-cols-2 gap-2">
        <button type="button" onClick={onSave} className={`flex items-center justify-center gap-1.5 rounded-xl py-2.5 text-xs font-bold text-white transition ${isSaved ? 'bg-emerald-600 hover:bg-emerald-700' : 'bg-ink hover:bg-slate-800'}`}>{isSaved ? <Check size={15}/> : <Plus size={15}/>}{isSaved ? 'Saved · update snapshot' : 'Save to shortlist'}</button>
        {savedCount >= 2 ? <button type="button" onClick={onOpenCompare} className="flex items-center justify-center gap-1.5 rounded-xl bg-emerald-50 py-2.5 text-xs font-bold text-emerald-800 ring-1 ring-inset ring-emerald-200 transition hover:bg-emerald-100">Compare shortlist ({savedCount})</button> : <div className="flex items-center justify-center rounded-xl bg-slate-50 px-2 text-center text-[10px] leading-snug text-slate-400">Save {savedCount === 1 ? 'one more street' : '2–3 streets'} to compare side by side</div>}
      </div>

      <div className="mt-5"><h3 className="text-xs font-extrabold text-ink">Honest street truth</h3><div className="mt-2 grid gap-1.5">
        {result?.pros.map(p => <div key={p.text} className="rounded-xl bg-emerald-50/80 p-2.5 ring-1 ring-inset ring-emerald-100"><div className="flex items-start gap-1.5 text-[11px] font-bold leading-snug text-emerald-900"><CheckCircle2 size={14} className="mt-0.5 shrink-0 text-emerald-600"/><span><b>Pro</b> · {p.text}</span></div><div className="mt-1 pl-[19px] text-[10px] leading-snug text-emerald-700/80">{p.citation}</div></div>)}
        {result?.cons.map(c => <div key={c.text} className="rounded-xl bg-rose-50/80 p-2.5 ring-1 ring-inset ring-rose-100"><div className="flex items-start gap-1.5 text-[11px] font-bold leading-snug text-rose-900"><AlertTriangle size={14} className="mt-0.5 shrink-0 text-rose-600"/><span><b>Con</b> · {c.text}</span></div><div className="mt-1 pl-[19px] text-[10px] leading-snug text-rose-700/80">{c.citation}</div></div>)}
        {result && result.pros.length === 0 && result.cons.length === 0 && <div className="rounded-xl bg-amber-50 p-2.5 text-[11px] text-amber-800">Every measured dimension is mixed. Adjust your priorities above to see what matters most.</div>}
      </div></div>

      <div className="mt-4 grid grid-cols-2 gap-2 text-[11px]">
        {data.air && <div className="rounded-xl bg-slate-50 p-3"><div className="flex items-center gap-1.5 font-bold text-slate-700"><Wind size={13} className="text-emerald-700"/>Live air</div><div className="mt-1 text-slate-500 tabular-nums">US AQI {data.air.aqi} · PM2.5 {data.air.pm25} µg/m³</div></div>}
        {data.weather && <div className="rounded-xl bg-slate-50 p-3"><div className="flex items-center gap-1.5 font-bold text-slate-700"><Sparkles size={13} className="text-amber-600"/>Weather &amp; daylight</div><div className="mt-1 text-slate-500 tabular-nums">{data.weather.temperatureC}°C · UV max {data.weather.uvIndex} · {data.weather.daylightHours}h</div></div>}
        <div className="rounded-xl bg-slate-50 p-3"><div className="flex items-center gap-1.5 font-bold text-slate-700"><Footprints size={13} className="text-emerald-700"/>Amenities in {data.scanRadiusM >= 1000 ? `${+(data.scanRadiusM / 1000).toFixed(1)} km` : `${data.scanRadiusM} m`}</div><div className="mt-1 text-slate-500">{result?.amenityTotal ?? data.poi.length} mapped places</div></div>
        <div className="rounded-xl bg-slate-50 p-3"><div className="flex items-center gap-1.5 font-bold text-slate-700"><Leaf size={13} className="text-emerald-700"/>Noise radar</div><div className="mt-1 text-slate-500">{data.noise.length ? `${data.noise.length} friction sources within 250m` : 'No mapped major friction within 250m'}</div></div>
      </div>

      <div className="mt-4"><h3 className="text-xs font-extrabold text-ink">Open live listings here</h3><p className="mt-1 text-[10px] leading-snug text-slate-400">Exact-block deep-links open the live rental site. Stoop never scrapes listings.</p><div className="mt-2 flex flex-wrap gap-1.5">{listingLinks(data.place).map(item => <a key={item.label} href={item.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1.5 text-[10.5px] font-bold text-slate-700 transition hover:bg-emerald-50 hover:text-emerald-800">{item.short}<ExternalLink size={10}/></a>)}</div></div>

      {data.wiki && <a href={data.wiki.url} target="_blank" rel="noreferrer" className="mt-4 block rounded-xl bg-slate-50 p-3 text-[11px] transition hover:bg-slate-100"><div className="font-bold text-slate-800">{data.wiki.title}</div><div className="mt-1 line-clamp-3 leading-relaxed text-slate-500">{data.wiki.summary}</div><span className="mt-2 inline-flex items-center gap-1 text-[10px] font-bold text-emerald-700">Read on Wikipedia <ExternalLink size={10}/></span></a>}
    </>}
  </section>
}
