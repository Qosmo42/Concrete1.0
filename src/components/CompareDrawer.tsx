import { Building2, ExternalLink, Footprints, MoonStar, Volume2, Wind, X } from 'lucide-react'
import type { SavedPlace } from '../appTypes'
import { listingLinks } from '../services/listingLinks'
import { formatMoney, toneClass } from '../format'

type Props = { places: SavedPlace[]; onClose: () => void; onRemove: (id: string) => void }
function aqiWord(aqi: number) { return aqi <= 50 ? 'Good' : aqi <= 100 ? 'Moderate' : aqi <= 150 ? 'Sensitive groups' : aqi <= 200 ? 'Unhealthy' : 'Very unhealthy' }

export default function CompareDrawer({ places, onClose, onRemove }: Props) {
  if (!places.length) return null
  return <section aria-label="Shortlist compare" className="ceramic animate-fade-up pointer-events-auto absolute right-4 bottom-16 z-30 max-h-[calc(100vh-11rem)] overflow-y-auto rounded-[22px] border border-white/60 bg-white/75 shadow-[0_8px_32px_rgba(0,0,0,0.12)] lg:right-5 lg:bottom-20" style={{ width: 'min(900px, max(380px, calc(100vw - 410px)))' }}>
    <div className="sticky top-0 z-10 flex items-center justify-between border-b border-black/[0.055] bg-white/60 px-5 py-3.5">
      <div><div className="flex items-center gap-2 text-[10px] font-extrabold uppercase tracking-[0.15em] text-emerald-700"><span className="h-1.5 w-1.5 rounded-full bg-emerald-500"/>Shortlist compare</div><h2 className="mt-0.5 text-[15px] font-extrabold tracking-[-0.02em] text-ink">The same decision, side by side</h2></div>
      <button type="button" onClick={onClose} aria-label="Close shortlist compare" className="grid h-8 w-8 place-items-center rounded-full text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"><X size={16}/></button>
    </div>
    <div className="grid gap-3 p-4" style={{ gridTemplateColumns: `repeat(${places.length}, minmax(0, 1fr))` }}>
      {places.map(({ data, result, currency }, index) => {
        const tone = toneClass[data.air ? (data.air.aqi <= 50 ? 'emerald' : data.air.aqi <= 100 ? 'amber' : 'crimson') : 'slate']
        const closest = data.noise[0]
        return <article key={data.place.id} className="ceramic-card min-w-0 rounded-2xl border border-black/[0.055] bg-white/60 p-3.5 shadow-sm">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0"><span className="inline-grid h-6 w-6 place-items-center rounded-lg bg-ink text-[10px] font-extrabold text-white">{String.fromCharCode(65 + index)}</span><h3 className="mt-2 line-clamp-2 min-h-[34px] text-[12.5px] font-extrabold leading-snug text-ink" title={data.place.label}>{data.place.label}</h3></div>
            <button type="button" onClick={() => onRemove(data.place.id)} aria-label={`Remove ${data.place.label}`} className="grid h-6 w-6 shrink-0 place-items-center rounded-full text-slate-300 transition hover:bg-rose-50 hover:text-rose-600"><X size={13}/></button>
          </div>

          <div className="mt-3 rounded-xl bg-white p-3 ring-1 ring-slate-100">
            <div className="text-[9px] font-extrabold uppercase tracking-[0.12em] text-slate-400">Livability Score</div>
            <div className="mt-0.5 flex items-baseline gap-1"><span className="text-[34px] font-black leading-none tracking-[-0.05em] text-ink tabular-nums">{result.score}</span><span className="text-[11px] font-semibold text-slate-400">/100</span></div>
            <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-emerald-500" style={{ width: `${result.score}%` }}/></div>
          </div>

          <div className="mt-2 rounded-xl bg-white p-3 ring-1 ring-slate-100">
            <div className="text-[9px] font-extrabold uppercase tracking-[0.12em] text-slate-400">True All-In Monthly Cost</div>
            {result.trueMonthlyCost != null ? <><div className="mt-0.5 text-[20px] font-black leading-tight tracking-[-0.03em] text-ink tabular-nums">{formatMoney(result.trueMonthlyCost, currency)}<span className="text-[10px] font-semibold text-slate-400"> /mo</span></div>
              <div className="mt-1 text-[9.5px] leading-snug text-slate-500">{formatMoney(result.monthlyRent ?? 0, currency)} rent{result.monthlyCommuteCost != null ? ` + ${result.workdaysPerMonth} round trips × ${formatMoney((result.monthlyCommuteCost ?? 0) / result.workdaysPerMonth, currency)} fare` : ' · commute fare not entered'} {result.commuteMinutes != null ? `· ${result.commuteMinutes} min each way` : ''}</div></>
              : <div className="mt-1 text-[11px] leading-snug text-slate-400">Not priced — enter monthly rent on this street to compare.</div>}
          </div>

          <div className="mt-2 space-y-1.5">
            <div className={`rounded-xl p-2.5 ${tone.bg} ring-1 ring-inset ${tone.border}`}>
              <div className={`flex items-center gap-1.5 text-[9px] font-extrabold uppercase tracking-[0.1em] ${tone.text}`}><Wind size={12}/>Live AQI</div>
              {data.air ? <><div className={`mt-1 flex items-baseline gap-1.5 ${tone.text}`}><span className="text-[19px] font-black leading-none tabular-nums">{data.air.aqi}</span><span className="text-[10px] font-bold">{aqiWord(data.air.aqi)}</span></div><div className={`mt-1 text-[9.5px] ${tone.text} opacity-80`}>PM2.5 {data.air.pm25} µg/m³ · Open-Meteo live</div></> : <div className="mt-1 text-[10px] text-slate-500">Air feed unavailable</div>}
            </div>
            <div className="rounded-xl bg-slate-50 p-2.5 ring-1 ring-inset ring-slate-100">
              <div className="flex items-center gap-1.5 text-[9px] font-extrabold uppercase tracking-[0.1em] text-slate-500"><Footprints size={12} className="text-emerald-700"/>Walkable Amenities</div>
              <div className="mt-1 text-[11px] font-bold text-slate-800"><span className="tabular-nums">{result.amenityTotal}</span> mapped places within {data.scanRadiusM >= 1000 ? `${+(data.scanRadiusM / 1000).toFixed(1)} km` : `${data.scanRadiusM} m`}</div>
              <div className="mt-0.5 text-[9.5px] leading-snug text-slate-500">{result.counts.grocery ?? 0} grocery · {result.counts.transit ?? 0} transit · {result.counts.park ?? 0} parks · {result.counts.cafe ?? 0} cafés</div>
            </div>
            <div className="rounded-xl bg-slate-50 p-2.5 ring-1 ring-inset ring-slate-100">
              <div className="flex items-center gap-1.5 text-[9px] font-extrabold uppercase tracking-[0.1em] text-slate-500"><Volume2 size={12} className={data.noise.length ? 'text-rose-500' : 'text-emerald-700'}/>Noise Sources</div>
              <div className="mt-1 text-[11px] font-bold text-slate-800"><span className="tabular-nums">{data.noise.length}</span> within 250m</div>
              <div className="mt-0.5 text-[9.5px] leading-snug text-slate-500">{closest ? `Closest: ${closest.type} ${closest.distanceM}m away` : 'No mapped motorway, rail or late-night bar in range'}</div>
            </div>
          </div>

          <div className="mt-3 border-t border-slate-100 pt-3">
            <div className="flex items-center gap-1.5 text-[9px] font-extrabold uppercase tracking-[0.1em] text-slate-500"><Building2 size={12} className="text-emerald-700"/>View Live Listings Here</div>
            <div className="mt-2 grid grid-cols-2 gap-1.5">{listingLinks(data.place).map(item => <a key={item.label} href={item.url} target="_blank" rel="noreferrer" className="flex items-center justify-center gap-1 rounded-lg bg-slate-100 px-2 py-1.5 text-[10px] font-bold text-slate-700 transition hover:bg-emerald-50 hover:text-emerald-800">{item.short}<ExternalLink size={9}/></a>)}</div>
          </div>
          <div className="mt-2 flex items-center gap-1 text-[9px] text-slate-400"><MoonStar size={10}/>Snapshot saved with your priorities at that moment.</div>
        </article>
      })}
    </div>
  </section>
}
