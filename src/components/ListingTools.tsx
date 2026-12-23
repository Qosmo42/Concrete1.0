import { useEffect, useState } from 'react'
import { AlertTriangle, Bath, BedDouble, Building2, Check, ExternalLink, Footprints, Loader2, MapPin, Save, Shield, Trash2, Wind, X } from 'lucide-react'
import type { Currency, SavedListing } from '../appTypes'
import type { Listing } from '../services/listings'
import { pricePillLabel, sortListingsByTrueCost, trueMonthlyCost } from '../services/listings'
import type { AirQualityHourly, ScoutData } from '../services/types'
import type { LivabilityResult } from '../engine/livability'
import { fetchAirHourly } from '../services/openMeteo'
import { fetchCitySafety, type CitySafetyReport, type SafetyBar } from '../services/safety'
import { formatMoney, toneClass } from '../format'
import { listingLinks } from '../services/listingLinks'
import { mapThumbnail } from '../services/photos'
import { HUD_FMR_CITATION, HUD_FMR_URL, type HUDStateRent } from '../data/hudStateRents'
import { buildFitVerdict } from '../engine/fitVerdict'
import type { Weights } from '../engine/livability'

const sourceTone: Record<Listing['source'], string> = {
  'RentCast Live': 'bg-emerald-50 text-emerald-800 ring-emerald-200',
  'Public Dataset': 'bg-slate-50 text-slate-700 ring-slate-200'
}

function Photo({ src, lat, lng, className }: { src: string; lat: number; lng: number; className?: string }) {
  const fallback = mapThumbnail(lat, lng, 16).url
  const [url, setUrl] = useState(src || fallback)
  useEffect(() => setUrl(src || fallback), [src, fallback])
  return <img src={url} onError={() => setUrl(fallback)} loading="lazy" alt="" aria-hidden className={className} />
}

export function ListingControls({ listings, coverageAvailable, selectedListing, currency, maxMonthlyRent, onMaxMonthlyRent, onSelect, savedCount, onOpenCompare, listingNote }: {
  listings: Listing[]; coverageAvailable: boolean; selectedListing: Listing | null; currency: Currency; maxMonthlyRent: number | null; onMaxMonthlyRent: (value: number | null) => void; onSelect: (listing: Listing) => void; savedCount: number; onOpenCompare: () => void; listingNote: string
}) {
  // Non-featured US states intentionally skip the empty pin box and go straight to the HUD benchmark + Street Truth.
  if (listings.length === 0 && !coverageAvailable) return null
  const inCurrency = listings.filter(item => item.currency === currency)
  const prices = inCurrency.map(item => item.monthlyPrice)
  const min = prices.length ? Math.min(...prices) : 0
  const max = prices.length ? Math.max(...prices) : 0
  const value = maxMonthlyRent ?? max
  return <section aria-label="US apartment price pins" className="ceramic-card rounded-[18px] p-3.5">
    <div className="flex items-start justify-between gap-2"><div><div className="flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-[0.1em] text-slate-500"><Building2 size={13} className="text-emerald-700"/>US apartment price pins</div><h3 className="mt-1 text-[15px] font-extrabold tracking-[-0.025em] text-ink">What listings hide</h3></div><span className="rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-bold text-emerald-700 tabular-nums">{listings.length}</span></div>
    <p className="mt-1 text-[11px] leading-snug text-slate-500">Click a 3D price pill or row to inspect live noise, air, walkability, crime and true monthly cost.</p>
    <div className="mt-2.5">
      <div className="flex items-center justify-between text-[11px] font-bold text-slate-700"><label htmlFor="listing-budget">Max monthly rent</label><span className="tabular-nums">{formatMoney(value, currency)}</span></div>
      {inCurrency.length ? <input id="listing-budget" type="range" min={min} max={max} step={1} value={value} onChange={event => onMaxMonthlyRent(Number(event.target.value))} className="mt-1.5 h-2 w-full accent-emerald-600" aria-valuetext={formatMoney(value, currency)} /> : <div className="mt-1.5 text-[11px] text-slate-500">No pins priced in {currency} here yet.</div>}
      {maxMonthlyRent != null && <button type="button" onClick={() => onMaxMonthlyRent(null)} className="mt-1 text-[11px] font-bold text-emerald-700 hover:text-emerald-900">Show all budgets</button>}
    </div>
    <div className="mt-2.5 space-y-1.5">
      {sortListingsByTrueCost(inCurrency).slice(0, 5).map(listing => (
        <button type="button" key={listing.id} onClick={() => onSelect(listing)} className={`flex w-full items-center gap-2 rounded-[13px] border p-2 text-left transition duration-200 hover:-translate-y-0.5 ${selectedListing?.id === listing.id ? 'border-emerald-300 bg-emerald-50' : 'border-slate-200 bg-white hover:bg-slate-50'}`}>
          {listing.imageUrl && <Photo src={listing.imageUrl} lat={listing.lat} lng={listing.lng} className="h-9 w-12 shrink-0 rounded-[8px] object-cover ring-1 ring-black/[0.06]" />}
          <span className="rounded-lg bg-ink px-2 py-1 text-[11px] font-extrabold text-white tabular-nums">{pricePillLabel(listing)}</span>
          <span className="min-w-0 flex-1"><span className="block truncate text-[12px] font-extrabold text-ink">{listing.title}</span><span className="block truncate text-[10.5px] text-slate-500">{listing.beds} bd · {listing.baths} ba · {listing.address}</span></span>
        </button>
      ))}
      {coverageAvailable && listingNote && !/Inside Airbnb/i.test(listingNote) && <div className="px-1 text-[10px] leading-snug text-slate-500">{listingNote}</div>}
    </div>
    <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-black/[0.05] pt-2">
      <span className="text-[10px] leading-snug text-slate-500">Cited public snapshot · Inside Airbnb CC BY 4.0 (nightly × 28)</span>
      {savedCount >= 2 && <button type="button" onClick={onOpenCompare} className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-50 px-3 py-2 text-[11px] font-bold text-emerald-800 ring-1 ring-emerald-200 hover:bg-emerald-100">Compare listings ({savedCount})</button>}
    </div>
  </section>
}

function SafetyBarRow({ item, max, tone = '#475569' }: { item: SafetyBar; max: number; tone?: string }) {
  const width = Math.max(2, Math.round((item.count / Math.max(1, max)) * 100))
  return <div className="grid grid-cols-[1fr_64px] items-center gap-2">
    <div className="min-w-0">
      <div className="flex justify-between gap-2 text-[10.5px] font-bold text-slate-700"><span className="truncate" title={item.label}>{item.label}</span><span className="tabular-nums">{item.count}</span></div>
      <svg viewBox="0 0 100 5" preserveAspectRatio="none" aria-hidden className="mt-1 h-[5px] w-full"><rect x="0" y="0" width="100" height="5" rx="2.5" fill="#E2E8F0"/><rect x="0" y="0" width={width} height="5" rx="2.5" fill={tone}/></svg>
    </div>
  </div>
}

function AirSparkline({ hourly }: { hourly: AirQualityHourly }) {
  const points = (values: number[], max: number) => values.map((value, index) => `${(index / Math.max(1, values.length - 1)) * 100},${40 - (Math.max(0, value) / max) * 36}`).join(' ')
  const aqiMax = Math.max(...hourly.usAqi, 1), pmMax = Math.max(...hourly.pm25, 1)
  return <svg viewBox="0 0 100 40" className="h-24 w-full overflow-visible" role="img" aria-label="24 hour AQI and PM2.5 sparkline">
    <line x1="0" y1="39" x2="100" y2="39" stroke="#E2E8F0" strokeWidth=".4"/><polyline points={points(hourly.usAqi, aqiMax)} fill="none" stroke="#059669" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round"/><polyline points={points(hourly.pm25, pmMax)} fill="none" stroke="#64748B" strokeWidth=".8" strokeDasharray="2 1.5" strokeLinecap="round"/><line x1="0" y1="0" x2="100" y2="0" stroke="#F1F5F9" strokeWidth=".4"/>
  </svg>
}


export function HUDMarketRentCard({ rent, areaName, lat, lng }: { rent: HUDStateRent; areaName: string; lat: number; lng: number }) {
  const rows: [string, number][] = [['Studio', rent.studio], ['1BR', rent.oneBed], ['2BR', rent.twoBed], ['3BR', rent.threeBed]]
  const max = Math.max(...rows.map(([, value]) => value), 1)
  const shortArea = areaName.split(/[·,/]/)[0].trim() || rent.stateName
  const areaSlug = shortArea.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
  const zillow = `https://www.zillow.com/homes/renting/${lat},${lng}_zm/`
  const apartments = `https://www.apartments.com/${areaSlug || rent.stateCode.toLowerCase()}/`
  return <section aria-label="HUD Market Rent Benchmark" className="ceramic-card rounded-[18px] p-3.5">
    <div className="flex items-start justify-between gap-2"><div><div className="text-[10px] font-extrabold uppercase tracking-[0.12em] text-emerald-700">HUD Market Rent Benchmark</div><h3 className="mt-0.5 text-[15px] font-extrabold tracking-[-0.02em] text-ink">{rent.stateName} · {rent.year}</h3></div><span className="rounded-full bg-emerald-50 px-2 py-1 text-[10px] font-bold text-emerald-800 ring-1 ring-inset ring-emerald-200">Official HUD</span></div>
    <p className="mt-1 text-[10.5px] leading-snug text-slate-500">Statewide simple average of HUD county Fair Market Rent areas. A planning benchmark — not an individual listing.</p>
    <div className="mt-2.5 space-y-2">{rows.map(([label, value]) => <div key={label}><div className="flex items-center justify-between text-[11px] font-bold text-slate-700"><span>{label}</span><span className="tabular-nums">{formatMoney(value, '$')}/mo</span></div><svg viewBox="0 0 100 6" preserveAspectRatio="none" aria-hidden className="mt-1 h-[6px] w-full"><rect width="100" height="6" rx="3" fill="#E2E8F0"/><rect width={Math.max(3, Math.round((value / max) * 100))} height="6" rx="3" fill={label === '2BR' ? '#059669' : '#64748B'}/></svg></div>)}</div>
    <div className="mt-3 rounded-[12px] bg-white/80 p-2.5 ring-1 ring-black/[0.05]">
      <div className="text-[10.5px] font-extrabold text-ink">View Live Rentals in {shortArea} <span className="font-semibold text-slate-500">(Zillow / Apartments.com) →</span></div>
      <div className="mt-2 flex flex-wrap gap-1.5"><a href={zillow} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 rounded-lg bg-ink px-2.5 py-1.5 text-[10px] font-bold text-white hover:bg-slate-800">Zillow<ExternalLink size={9}/></a><a href={apartments} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 px-2.5 py-1.5 text-[10px] font-bold text-emerald-800 ring-1 ring-emerald-200 hover:bg-emerald-100">Apartments.com<ExternalLink size={9}/></a><a href={HUD_FMR_URL} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 rounded-lg bg-white px-2.5 py-1.5 text-[10px] font-bold text-slate-600 ring-1 ring-black/[0.06] hover:bg-slate-50">HUD source<ExternalLink size={9}/></a></div>
      <div className="mt-1.5 text-[9px] leading-snug text-slate-500">{HUD_FMR_CITATION} · huduser.gov</div>
    </div>
  </section>
}

export function StreetInspector({ listing, data, loading, result, weights, salary = 85000, budgetInput = '', hudOneBed = null, currency, commuteMinutes, roundTripFare, saved, onSave, onCalmWalk, compact = false }: {
  listing: Listing | null; data: ScoutData | null; loading: boolean; result: LivabilityResult | null; weights?: Weights; salary?: number; budgetInput?: string; hudOneBed?: number | null; currency: Currency; commuteMinutes: string; roundTripFare: string; saved: boolean; onSave: () => void; onCalmWalk: () => void; compact?: boolean
}) {
  const [tab, setTab] = useState<'overview' | 'safety' | 'air'>('overview')
  useEffect(() => { if (compact) setTab('overview') }, [compact])
  const [safety, setSafety] = useState<CitySafetyReport | null>(null)
  const [safetyLoading, setSafetyLoading] = useState(false)
  const [airHourly, setAirHourly] = useState<AirQualityHourly | null>(null)
  const [airLoading, setAirLoading] = useState(false)
  const center = listing ?? data?.place ?? null
  const place = data?.place ?? null
  const trueCost = listing ? trueMonthlyCost(listing, roundTripFare === '' ? null : +roundTripFare) : null
  const shownTrueCost = listing ? trueCost?.total ?? null : result?.trueMonthlyCost ?? null
  const shownRent = listing ? listing.monthlyPrice : result?.monthlyRent ?? null
  const photoUrl = listing?.imageUrl || (place ? mapThumbnail(place.lat, place.lng, 16).url : '')
  const safetyMax = Math.max(1, ...(safety?.categories.map(item => item.count) ?? [1]))
  const biasMax = Math.max(1, ...(safety?.bias.map(item => item.count) ?? [1]))
  const trendMax = Math.max(1, ...(safety?.trend.map(item => item.count) ?? [1]))

  useEffect(() => {
    if (!center) return
    const controller = new AbortController(); setSafetyLoading(true); setSafety(null)
    fetchCitySafety(center, { stateCode: place?.stateCode ?? listing?.stateCode, label: place?.label ?? listing?.address ?? '' }, controller.signal)
      .then(report => { if (!controller.signal.aborted) setSafety(report) })
      .catch(() => { if (!controller.signal.aborted) setSafety(null) })
      .finally(() => { if (!controller.signal.aborted) setSafetyLoading(false) })
    return () => controller.abort()
  }, [center?.lat, center?.lng, place?.stateCode, place?.label, listing?.stateCode, listing?.address]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!center) return
    const controller = new AbortController(); setAirLoading(true); setAirHourly(null)
    fetchAirHourly(center, controller.signal).then(hourly => { if (!controller.signal.aborted) setAirHourly(hourly) }).catch(() => { if (!controller.signal.aborted) setAirHourly(null) }).finally(() => { if (!controller.signal.aborted) setAirLoading(false) })
    return () => controller.abort()
  }, [center?.lat, center?.lng]) // eslint-disable-line react-hooks/exhaustive-deps

  const aqi = data?.air
  const aqiTone = aqi == null ? 'slate' : aqi.aqi <= 50 ? 'emerald' : aqi.aqi <= 100 ? 'amber' : 'crimson'
  const safetyGlance = safety?.live ? `${safety.totalNearby ?? safety.categories.reduce((sum, item) => sum + item.count, 0)} nearby reports` : safety?.baseline ? `${safety.baseline.code} FBI baseline` : 'Loading'
  const verdict = weights ? buildFitVerdict({
    areaName: listing?.title ?? place?.areaLabel ?? place?.label ?? 'This area',
    result,
    weights,
    air: aqi ?? null,
    noiseCount: data?.noise.length ?? 0,
    monthlyRent: listing?.monthlyPrice ?? hudOneBed ?? null,
    salary,
    budgetInput
  }) : null

  return <section aria-label={listing ? 'Listing truth inspector' : 'Street truth inspector'} className="ceramic-card overflow-hidden rounded-[18px]">
    <div className="relative h-28 shrink-0 bg-slate-100">{place && <Photo src={photoUrl} lat={place.lat} lng={place.lng} className="h-full w-full object-cover"/>}
      {listing && <span className="absolute right-3 bottom-3 rounded-full bg-white/95 px-2.5 py-1 text-[13px] font-black text-ink shadow-sm tabular-nums ring-1 ring-black/[0.06]">{pricePillLabel(listing)}<span className="text-[10px] font-bold text-slate-500">/mo</span></span>}
    </div>
    <div className="p-3.5">
      <div className="flex items-start justify-between gap-2"><div className="min-w-0"><div className="text-[10px] font-extrabold uppercase tracking-[0.1em] text-emerald-700">{listing ? 'Listing truth' : 'Street truth'}</div><h3 className="mt-1 line-clamp-2 text-[16px] font-extrabold leading-tight tracking-[-0.03em] text-ink" title={listing?.title ?? place?.label}>{listing?.title ?? place?.label}</h3><div className="mt-0.5 truncate text-[11px] text-slate-500">{listing?.address ?? place?.areaLabel}</div></div>{listing && <span className={`shrink-0 rounded-full px-2 py-1 text-[10px] font-bold ring-1 ring-inset ${sourceTone[listing.source]}`}>{listing.source}</span>}</div>
      {listing && <div className="mt-2 flex flex-wrap gap-1.5 text-[10px] font-bold"><span className="inline-flex items-center gap-1 rounded-full bg-slate-50 px-2 py-1 text-slate-700"><BedDouble size={10}/>{listing.beds} bd</span><span className="inline-flex items-center gap-1 rounded-full bg-slate-50 px-2 py-1 text-slate-700"><Bath size={10}/>{listing.baths} ba</span>{listing.asOf && <span className="rounded-full bg-white px-2 py-1 text-slate-500 ring-1 ring-black/[0.06]">{listing.asOf}</span>}</div>}
      <div className="mt-3 grid grid-cols-3 gap-1.5">
        <div className="rounded-[13px] bg-white/85 p-2 text-center ring-1 ring-black/[0.05]"><div className="text-[8.5px] font-extrabold uppercase tracking-wide text-slate-500">Livability</div><div className="mt-0.5 text-[17px] font-black text-ink tabular-nums">{loading && !result ? '…' : result?.score ?? '—'}</div></div>
        <div className={`rounded-[13px] p-2 text-center ring-1 ring-inset ${toneClass[aqiTone].bg} ${toneClass[aqiTone].border}`}><div className="text-[8.5px] font-extrabold uppercase tracking-wide text-slate-500">Live AQI</div><div className={`mt-0.5 text-[17px] font-black tabular-nums ${toneClass[aqiTone].text}`}>{aqi?.aqi ?? '…'}</div></div>
        <div className="rounded-[13px] bg-white/85 p-2 text-center ring-1 ring-black/[0.05]"><div className="text-[8.5px] font-extrabold uppercase tracking-wide text-slate-500">Safety</div><div className="mt-0.5 text-[12px] font-black text-ink">{safetyGlance}</div></div>
      </div>
      {!compact && <div className="mt-3 grid grid-cols-3 gap-1 rounded-[13px] bg-slate-100/80 p-1">
        {([['overview','Overview'],['safety','Safety & Crime'],['air','Air & Noise']] as const).map(([key,label]) => <button key={key} type="button" onClick={() => setTab(key)} aria-pressed={tab===key} className={`rounded-[10px] py-1.5 text-[10.5px] font-bold transition ${tab===key ? 'bg-white text-ink shadow-sm' : 'text-slate-500 hover:text-ink'}`}>{label}</button>)}
      </div>}
      <div className="mt-3">
        {tab === 'overview' && <div className="space-y-2.5">
          {verdict && <div className={`animate-fade-up rounded-[14px] p-3 ring-1 ring-inset ${toneClass[verdict.tone].bg} ${toneClass[verdict.tone].border}`}>
            <div className="flex items-center justify-between gap-2">
              <span className={`text-[10px] font-extrabold uppercase tracking-[0.12em] ${toneClass[verdict.tone].text}`}>Personalized Fit Verdict</span>
              <span className={`rounded-full bg-white/80 px-2 py-0.5 text-[10px] font-extrabold ${toneClass[verdict.tone].text}`}>{verdict.badge}</span>
            </div>
            <div className="mt-1 text-[13px] font-extrabold leading-snug text-ink">{verdict.headline}</div>
            <p className="mt-1 text-[11.5px] leading-relaxed text-slate-600">{verdict.summary}</p>
            {verdict.reasons.length > 0 && <ul className="mt-2 space-y-1 border-t border-black/[0.06] pt-2 text-[11px] leading-snug text-slate-700">
              {verdict.reasons.map((item, i) => <li key={i} className="flex items-start gap-1.5"><span className={`mt-0.5 font-black ${item.kind === 'pro' ? 'text-emerald-600' : 'text-rose-600'}`}>{item.kind === 'pro' ? '✓' : '×'}</span><span>{item.text}</span></li>)}
            </ul>}
          </div>}
          <div className="space-y-2">{(result?.components ?? []).map(component => <div key={component.label}><div className="flex justify-between text-[10.5px] font-bold text-slate-700"><span>{component.label}</span><span className="tabular-nums">{component.score}</span></div><svg viewBox="0 0 100 5" preserveAspectRatio="none" aria-hidden className="mt-1 h-[5px] w-full"><rect width="100" height="5" rx="2.5" fill="#E2E8F0"/><rect width={component.score} height="5" rx="2.5" fill={component.score>=70?'#059669':component.score>=50?'#F59E0B':'#E11D48'}/></svg><div className="mt-0.5 text-[9px] leading-snug text-slate-500">{component.citation}</div></div>)}</div>
          {result && <div className="grid gap-1.5">{result.pros.slice(0,1).map(pro => <div key={pro.text} className="rounded-[12px] bg-emerald-50/85 p-2 text-[10px] leading-snug text-emerald-900 ring-1 ring-inset ring-emerald-100"><b>Pro · {pro.text}</b><div>{pro.citation}</div></div>)}{result.cons.slice(0,1).map(con => <div key={con.text} className="rounded-[12px] bg-rose-50/85 p-2 text-[10px] leading-snug text-rose-900 ring-1 ring-inset ring-rose-100"><b>Con · {con.text}</b><div>{con.citation}</div></div>)}</div>}
          {shownTrueCost != null && <div className="rounded-[13px] bg-white/85 p-2.5 text-[10px] leading-snug text-slate-600 ring-1 ring-black/[0.05]"><div className="flex items-center justify-between"><b>True all-in / month</b><span className="text-[14px] font-black text-ink tabular-nums">{formatMoney(shownTrueCost, listing?.currency ?? currency)}</span></div><div>{formatMoney(shownRent ?? 0, listing?.currency ?? currency)} rent{roundTripFare ? ` + ${formatMoney((shownTrueCost ?? 0)-(shownRent ?? 0), listing?.currency ?? currency)} commute fare` : ' — commute fare not entered'}{commuteMinutes ? ` · ${commuteMinutes} min each way` : ''}</div></div>}
          <div className="grid grid-cols-2 gap-1.5"><button type="button" onClick={onSave} className={`inline-flex items-center justify-center gap-1.5 rounded-[12px] px-3 py-2 text-[11px] font-bold text-white transition ${saved ? 'bg-emerald-600 hover:bg-emerald-700' : 'bg-ink hover:bg-slate-800'}`}>{saved ? <Check size={12}/> : <Save size={12}/>}{saved ? 'Saved' : listing ? 'Save to Compare' : 'Save Location'}</button><button type="button" onClick={onCalmWalk} className="inline-flex items-center justify-center gap-1.5 rounded-[12px] bg-emerald-50 px-3 py-2 text-[11px] font-bold text-emerald-800 ring-1 ring-emerald-200 hover:bg-emerald-100"><Footprints size={12}/>Daily Walk</button></div>
          {place && <div className="flex flex-wrap gap-1.5">{listing?.listingUrl && <a href={listing.listingUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 rounded-lg bg-white px-2 py-1 text-[10px] font-bold text-slate-700 ring-1 ring-black/[0.06] hover:bg-emerald-50">Public source<ExternalLink size={9}/></a>}{listingLinks(place).slice(0,3).map(item => <a key={item.label} href={item.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 rounded-lg bg-white px-2 py-1 text-[10px] font-bold text-slate-700 ring-1 ring-black/[0.06] hover:bg-emerald-50">{item.short}<ExternalLink size={9}/></a>)}</div>}
        </div>}
        {tab === 'safety' && <div className="space-y-2.5">
          {safetyLoading && <div className="flex items-center gap-2 text-[11px] font-semibold text-emerald-800"><Loader2 size={13} className="animate-spin"/>Checking official police open data…</div>}
          {safety?.notice && <div className="rounded-[13px] border border-amber-200 bg-amber-50/80 p-2.5 text-[10.5px] leading-snug text-amber-900"><b>{safety.sourceLabel}</b> · {safety.notice} <a href="https://cde.ucr.cjis.gov/" target="_blank" rel="noreferrer" className="font-bold underline">FBI CDE</a></div>}
          {safety?.live && <div className="rounded-[13px] bg-white/85 p-2.5 ring-1 ring-black/[0.05]">
            <div className="flex items-center justify-between"><div className="flex items-center gap-1.5 text-[11px] font-extrabold text-ink"><Shield size={12} className="text-emerald-700"/>Nearby incidents</div><a href={safety.sourceUrl} target="_blank" rel="noreferrer" className="text-[9.5px] font-bold text-emerald-700 underline">{safety.sourceLabel}</a></div>
            <div className="mt-1 text-[9.5px] leading-snug text-slate-500">{safety.summary}</div>
            {safety.categories.length > 0 && <div className="mt-2 space-y-1.5">{safety.categories.map(item => <SafetyBarRow key={item.label} item={item} max={safetyMax}/>)}</div>}
            {safety.bias.length > 0 && <div className="mt-2"><div className="text-[10px] font-extrabold text-slate-700">Reported bias motivations{safety.borough ? ` · ${safety.borough}` : ''}</div><div className="mt-1 space-y-1.5">{safety.bias.map(item => <SafetyBarRow key={item.label} item={item} max={biasMax} tone="#E11D48"/>)}</div></div>}
            {safety.trend.length > 0 && <div className="mt-2"><div className="text-[10px] font-extrabold text-slate-700">Monthly trend</div><div className="mt-1 space-y-1.5">{safety.trend.map(item => <SafetyBarRow key={item.label} item={item} max={trendMax}/>)}</div></div>}
          </div>}
          {safety?.baseline && <div className="rounded-[13px] bg-white/85 p-2.5 ring-1 ring-black/[0.05]">
            <div className="flex items-center justify-between"><div className="text-[10.5px] font-extrabold text-ink">Statewide FBI UCR / Hate Crime baseline</div><span className="text-[9.5px] font-bold text-slate-500">{safety.baseline.code} · 2024</span></div>
            <div className="mt-1.5 grid grid-cols-3 gap-1.5 text-center"><div className="rounded-lg bg-slate-50 p-1.5"><div className="text-[8.5px] font-bold text-slate-500">Violent /100k</div><div className="text-[12px] font-black text-ink tabular-nums">{safety.baseline.violentPer100k}</div></div><div className="rounded-lg bg-slate-50 p-1.5"><div className="text-[8.5px] font-bold text-slate-500">Property /100k</div><div className="text-[12px] font-black text-ink tabular-nums">{safety.baseline.propertyPer100k}</div></div><div className="rounded-lg bg-slate-50 p-1.5"><div className="text-[8.5px] font-bold text-slate-500">Hate incidents</div><div className="text-[12px] font-black text-ink tabular-nums">{safety.baseline.reportedHateIncidents}</div></div></div>
            <div className="mt-2 space-y-1.5">{Object.entries(safety.baseline.biasCategories).filter(([,count]) => count > 0).sort(([,a],[,b]) => b-a).slice(0,3).map(([label,count]) => <SafetyBarRow key={label} item={{label,count}} max={Math.max(...Object.values(safety.baseline!.biasCategories), 1)}/>)}</div>
          </div>}
          <p className="text-[9px] leading-snug text-slate-500">Official reported incidents only. Participation varies by agency; city feeds are not a complete neighborhood count and FBI rows are statewide context, not a prediction.</p>
        </div>}
        {tab === 'air' && <div className="space-y-2.5">
          <div className="rounded-[13px] bg-white/85 p-2.5 ring-1 ring-black/[0.05]">
            <div className="flex items-center justify-between"><div className="flex items-center gap-1.5 text-[10.5px] font-extrabold text-ink"><Wind size={12} className="text-emerald-700"/>24-hour air</div><span className="text-[9.5px] font-bold text-slate-500">Open-Meteo</span></div>
            {airLoading && <div className="mt-2 text-[10.5px] font-semibold text-emerald-800">Loading hourly AQI & PM2.5…</div>}
            {!airLoading && airHourly && <><AirSparkline hourly={airHourly}/><div className="mt-1 grid grid-cols-2 gap-1.5 text-[10px]"><span className="inline-flex items-center gap-1"><i className="h-1.5 w-3 rounded bg-emerald-600"/>US AQI</span><span className="inline-flex items-center gap-1"><i className="h-1.5 w-3 rounded bg-slate-500"/>PM2.5 µg/m³</span></div><div className="text-[9px] text-slate-500">Now AQI {aqi?.aqi ?? '—'} · PM2.5 {aqi?.pm25 ?? '—'} · up to 24 forecast hours</div></>}
            {!airLoading && !airHourly && <div className="mt-2 text-[10.5px] font-semibold text-amber-700">Hourly air feed unavailable — current AQI remains shown without a fake trend.</div>}
          </div>
          <div className="rounded-[13px] bg-white/85 p-2.5 ring-1 ring-black/[0.05]">
            <div className="flex items-center gap-1.5 text-[10.5px] font-extrabold text-ink"><AlertTriangle size={12} className="text-rose-600"/>250m noise & friction</div>
            <div className="mt-1 text-[10px] font-bold text-slate-600">{loading && !data ? 'Checking OSM…' : data ? `${data.noise.length} mapped source${data.noise.length === 1 ? '' : 's'} within 250m` : 'No live OSM noise result'}</div>
            {data?.noise.slice(0,5).map(item => <div key={item.id} className="mt-1.5 flex items-start gap-2 text-[10px] leading-snug text-slate-600"><MapPin size={10} className="mt-0.5 shrink-0 text-rose-500"/><span className="min-w-0 flex-1"><b>{item.name}</b> · {item.type}</span><span className="font-bold tabular-nums">{item.distanceM}m</span></div>)}
          </div>
        </div>}
      </div>
    </div>
  </section>
}

export function ListingCompareDrawer({ listings, onClose, onRemove, roundTripFare }: { listings: SavedListing[]; onClose: () => void; onRemove: (id: string) => void; roundTripFare?: number | null }) {
  if (!listings.length) return null
  return <section aria-label="Listing compare" className="ceramic animate-fade-up pointer-events-auto absolute right-4 bottom-16 z-30 max-h-[calc(100vh-11rem)] overflow-y-auto rounded-[22px] border border-white/60 bg-white/75 shadow-[0_8px_32px_rgba(0,0,0,0.12)] lg:right-5 lg:bottom-20" style={{ width: 'min(900px, max(380px, calc(100vw - 410px)))' }}>
    <div className="sticky top-0 z-10 flex items-center justify-between border-b border-slate-100 bg-white px-5 py-3.5"><div><div className="flex items-center gap-2 text-[11px] font-extrabold uppercase tracking-[0.12em] text-emerald-700"><Building2 size={13}/>Listing compare</div><h2 className="mt-0.5 text-[15px] font-extrabold tracking-[-0.02em] text-ink">Rent vs. Street Truth</h2></div><button type="button" onClick={onClose} aria-label="Close listing compare" className="grid h-8 w-8 place-items-center rounded-full text-slate-400 hover:bg-slate-100 hover:text-slate-700"><X size={16}/></button></div>
    <div className="grid gap-3 p-4" style={{ gridTemplateColumns: `repeat(${listings.length}, minmax(0, 1fr))` }}>
      {listings.map(({ listing, data, result }) => { const cost = trueMonthlyCost(listing, roundTripFare); return <article key={listing.id} className="ceramic-card min-w-0 rounded-2xl p-3.5">
        <div className="flex items-start justify-between gap-2"><h3 className="line-clamp-2 min-h-[40px] text-[12px] font-extrabold leading-snug text-ink">{listing.title}</h3><button type="button" onClick={() => onRemove(listing.id)} aria-label={`Remove ${listing.title}`} className="grid h-6 w-6 shrink-0 place-items-center rounded-full text-slate-300 hover:bg-rose-50 hover:text-rose-600"><Trash2 size={13}/></button></div>
        <div className={`mt-2 inline-flex rounded-full px-2.5 py-1 text-[10px] font-bold ring-1 ring-inset ${sourceTone[listing.source]}`}>{listing.source}</div>
        <dl className="mt-3 space-y-2 text-[11px]"><div className="rounded-xl bg-white p-2.5 ring-1 ring-slate-100"><dt className="font-bold text-slate-500">Listed rent</dt><dd className="mt-0.5 text-[16px] font-black text-ink tabular-nums">{formatMoney(listing.monthlyPrice, listing.currency)}</dd></div><div className="rounded-xl bg-white p-2.5 ring-1 ring-slate-100"><dt className="font-bold text-slate-500">True monthly</dt><dd className="mt-0.5 text-[16px] font-black text-ink tabular-nums">{formatMoney(cost.total, listing.currency)}</dd><dd className="text-slate-500">{cost.commute ? `+ ${formatMoney(cost.commute, listing.currency)} commute` : 'commute fare not entered'}</dd></div><div className="rounded-xl bg-white p-2.5 ring-1 ring-slate-100"><dt className="font-bold text-slate-500">Quiet</dt><dd className="mt-0.5 font-bold text-ink">{data.noise.length} sources / 250m</dd><dd className="text-slate-500">{data.noise[0] ? `closest ${data.noise[0].distanceM}m` : 'none mapped'}</dd></div><div className={`rounded-xl p-2.5 ring-1 ring-inset ${data.air ? toneClass[data.air.aqi <= 50 ? 'emerald' : data.air.aqi <= 100 ? 'amber' : 'crimson'].bg : 'bg-slate-50'}`}><dt className="font-bold text-slate-500">Live AQI</dt><dd className="mt-0.5 font-black text-ink tabular-nums">{data.air?.aqi ?? '—'}</dd><dd className="text-slate-500">PM2.5 {data.air?.pm25 ?? '—'}</dd></div><div className="rounded-xl bg-white p-2.5 ring-1 ring-slate-100"><dt className="font-bold text-slate-500">Livability</dt><dd className="mt-0.5 text-[16px] font-black text-ink tabular-nums">{result.score}</dd></div></dl>
      </article> })}
    </div>
  </section>
}

