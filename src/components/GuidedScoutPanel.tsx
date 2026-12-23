import { useEffect, useRef, useState } from 'react'
import { AlertTriangle, ArrowLeft, ArrowRight, Check, CheckCircle2, ChevronRight, Footprints, Loader2, MapPin, MoonStar, RefreshCw, Utensils, Wind } from 'lucide-react'
import type { Currency, SavedListing } from '../appTypes'
import type { Listing } from '../services/listings'
import { isUsLocation } from '../services/listings'
import { hudStateRentFor } from '../data/hudStateRents'
import { resolveStateCentroidToMetro } from '../data/usStateHubs'
import type { Place, ScoutData } from '../services/types'
import type { LivabilityResult, Weights } from '../engine/livability'
import { computeLivability } from '../engine/livability'
import { fetchNeighborhoodPockets } from '../services/overpass'
import { fetchPlaceData } from '../services/placeData'
import { toneClass } from '../format'
import LocationSearch from './LocationSearch'
import { HUDMarketRentCard, ListingControls, StreetInspector } from './ListingTools'

const QUICK_AREAS: (Place & { currency: Currency })[] = [
  { id: 'rent-sf', label: 'San Francisco · Mission District', areaLabel: 'Mission District', lat: 37.7599, lng: -122.4268, countryCode: 'us', stateCode: 'CA', currency: '$' },
  { id: 'rent-nyc', label: 'New York · Lower East Side / Williamsburg', areaLabel: 'Lower East Side / Williamsburg', lat: 40.7219, lng: -73.9872, countryCode: 'us', stateCode: 'NY', currency: '$' }
]
const EXPLORE_NEW_YORK: Place = QUICK_AREAS[1]
const EXPLORE_SF: Place = QUICK_AREAS[0]
const PRIORITIES: { key: keyof Weights; label: string; hint: string; Icon: typeof MoonStar }[] = [
  { key: 'quietSleep', label: 'Quiet Sleep', hint: 'Fewer roads & night noise', Icon: MoonStar },
  { key: 'walkability', label: 'Walkability', hint: 'Groceries, transit & parks', Icon: Footprints },
  { key: 'cleanAir', label: 'Clean Air', hint: 'Live AQI & PM2.5', Icon: Wind },
  { key: 'dining', label: 'Cafés & Dining', hint: 'Coffee & restaurants', Icon: Utensils }
]
type PocketResult = { place: Place; data: ScoutData; result: LivabilityResult }
export type ListingUiProps = {
  listings: Listing[]; coverageAvailable: boolean; listingNote: string; selectedListing: Listing | null; savedListings: SavedListing[]; maxMonthlyRent: number | null
  onMaxMonthlyRent: (value: number | null) => void; onSelectListing: (listing: Listing) => void; onSaveListing: () => void; onOpenListingCompare: () => void; onListingCalmWalk: () => void
}
type Props = {
  data: ScoutData | null; loading: boolean; result: LivabilityResult | null; weights: Weights; setWeights: (weights: Weights) => void; salary?: number
  rent: string; setRent: (value: string) => void; commute: string; setCommute: (value: string) => void; commuteCost: string; setCommuteCost: (value: string) => void; currency: Currency; setCurrency: (value: Currency) => void
  homePlace: Place | null; initialView: 'guide' | 'truth'; onHome: () => void; onConfirmArea: (place: Place) => void; onScout: (place: Place) => Promise<ScoutData | null>; onTestCalmWalk: (data: ScoutData) => void
  onSave: () => void; isSaved: boolean; savedCount: number; onOpenCompare: () => void; listingUi: ListingUiProps
}
function Steps({ step }: { step: number }) { return <div className="flex items-center gap-1.5">{[1,2,3].map(n => <span key={n} className={`h-1.5 rounded-full transition-[width,background-color] duration-200 ${n === step ? 'w-6 bg-emerald-600' : n < step ? 'w-3 bg-emerald-300' : 'w-3 bg-slate-200'}`}/>)}</div> }
export default function GuidedScoutPanel(props: Props) {
  const { data, loading, result, weights, setWeights, salary = 85000, rent, setRent, commute, setCommute, commuteCost, setCommuteCost, currency, setCurrency, homePlace, initialView, onConfirmArea, onScout, onTestCalmWalk, onSave, isSaved, savedCount, onOpenCompare, listingUi } = props
  const [view, setView] = useState<'finder' | 'report'>(initialView === 'truth' ? 'report' : 'finder')
  const [step, setStep] = useState<'area' | 'filters' | 'results'>('area')
  const [selectedArea, setSelectedArea] = useState<Place | null>(homePlace)
  const [showCommute, setShowCommute] = useState(commute !== '' || commuteCost !== '')
  const [pockets, setPockets] = useState<PocketResult[]>([])
  const [rankLoading, setRankLoading] = useState(false)
  const [rankError, setRankError] = useState<string | null>(null)
  const [noNearbyNames, setNoNearbyNames] = useState(false)
  const [selectedPocketId, setSelectedPocketId] = useState<string | null>(null)
  const abortRef = useRef<AbortController | null>(null)
  const panelRef = useRef<HTMLElement>(null)
  const [wideHud, setWideHud] = useState(() => typeof window !== 'undefined' && window.matchMedia('(min-width: 1180px)').matches)
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return
    const query = window.matchMedia('(min-width: 1180px)')
    const update = () => setWideHud(query.matches)
    query.addEventListener('change', update)
    return () => query.removeEventListener('change', update)
  }, [])
  useEffect(() => { if (initialView === 'truth') setView('report') }, [initialView])
  useEffect(() => { if (data?.place.id.startsWith('pin-')) setView('report') }, [data?.place.id])
  useEffect(() => () => abortRef.current?.abort(), [])
  const areaIsUs = !selectedArea || isUsLocation(selectedArea)
  useEffect(() => { if (selectedArea && isUsLocation(selectedArea)) setCurrency('$') }, [selectedArea]) // eslint-disable-line react-hooks/exhaustive-deps
  const continueFromArea = (target = selectedArea) => {
    if (!target || !isUsLocation(target)) return
    setSelectedArea(target); onConfirmArea(target); setStep('filters'); void onScout(target); panelRef.current?.scrollTo({ top: 0 })
  }
  const runRanking = async () => {
    if (!selectedArea || !isUsLocation(selectedArea)) return
    abortRef.current?.abort(); const controller = new AbortController(); abortRef.current = controller
    setStep('results'); setRankLoading(true); setRankError(null); setPockets([]); panelRef.current?.scrollTo({ top: 0 })
    try {
      let neighbors: Place[] = []
      try { neighbors = await fetchNeighborhoodPockets(selectedArea, 7000, controller.signal) } catch { /* searched area still ranks */ }
      if (controller.signal.aborted) return
      const areaName = (selectedArea.areaLabel || selectedArea.label.split(',')[0]).toLowerCase()
      const unique = neighbors.filter(item => item.label.toLowerCase() !== areaName)
      setNoNearbyNames(unique.length === 0)
      const candidates = [selectedArea, ...unique].slice(0, 4)
      const cost = { monthlyRent: rent === '' ? undefined : +rent, commuteAnchor: commute === '' && commuteCost === '' ? undefined : { label: 'Commute', minutes: commute === '' ? 0 : +commute, costPerTrip: commuteCost === '' ? undefined : +commuteCost } }
      const ranked: PocketResult[] = []
      for (const place of candidates) {
        if (controller.signal.aborted) return
        try {
          const { data: placeData, availability } = await fetchPlaceData(place, { signal: controller.signal })
          if (controller.signal.aborted) return
          const score = computeLivability({ poi: placeData.poi, noise: placeData.noise, air: placeData.air, weather: placeData.weather, weights, cost, availability, poiRadiusM: placeData.scanRadiusM })
          ranked.push({ place, data: placeData, result: score })
        } catch { /* one busy pocket should not discard the others */ }
      }
      ranked.sort((a,b) => b.result.score - a.result.score)
      if (!ranked.length) throw new Error('Live neighborhood feeds are busy right now. Try again in a moment.')
      setPockets(ranked)
    } catch (error) { if (!controller.signal.aborted) setRankError(error instanceof Error ? error.message : 'Could not rank nearby pockets') }
    finally { if (!controller.signal.aborted) setRankLoading(false) }
  }
  const choosePocket = (pocket: PocketResult) => { setSelectedPocketId(pocket.place.id); setView('report'); void onScout(pocket.place) }
  const areaName = selectedArea ? (selectedArea.areaLabel || selectedArea.label.split(',')[0]) : 'your area'
  const priorityOn = (key: keyof Weights) => weights[key] >= 6
  const togglePriority = (key: keyof Weights) => setWeights({ ...weights, [key]: priorityOn(key) ? 3 : 9 })
  const selectedListingSaved = !!listingUi.selectedListing && listingUi.savedListings.some(item => item.listing.id === listingUi.selectedListing!.id)
  const reportPlace = data?.place ?? selectedArea
  const reportHudRent = hudStateRentFor(reportPlace?.stateCode) ?? hudStateRentFor(selectedArea?.stateCode)

  return <section ref={panelRef} aria-label="Rent" className="pointer-events-auto w-full p-4">
    {view === 'report' ? <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">{pockets.length ? <button type="button" onClick={() => { setView('finder'); setStep('results') }} className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-3 py-2 text-[12px] font-bold text-slate-700 hover:bg-slate-200"><ArrowLeft size={14}/>Matches</button> : <button type="button" onClick={() => { setView('finder'); setStep('area') }} className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-3 py-2 text-[12px] font-bold text-slate-700 hover:bg-slate-200"><ArrowLeft size={14}/>New search</button>}</div>
        <button type="button" onClick={() => { setView('finder'); setStep(selectedPocketId ? 'filters' : 'area') }} className="text-[11px] font-bold text-emerald-700 hover:text-emerald-900">Tune filters</button>
      </div>
      <StreetInspector compact={wideHud} listing={listingUi.selectedListing} data={data} loading={loading} result={result} weights={weights} salary={salary} budgetInput={rent} hudOneBed={reportHudRent?.oneBed ?? null} currency={currency} commuteMinutes={commute} roundTripFare={commuteCost} saved={listingUi.selectedListing ? selectedListingSaved : isSaved} onSave={listingUi.selectedListing ? listingUi.onSaveListing : onSave} onCalmWalk={listingUi.selectedListing ? listingUi.onListingCalmWalk : () => { if (data) onTestCalmWalk(data) }}/>
      <ListingControls listings={listingUi.listings} coverageAvailable={listingUi.coverageAvailable} selectedListing={listingUi.selectedListing} currency={currency} maxMonthlyRent={listingUi.maxMonthlyRent} onMaxMonthlyRent={listingUi.onMaxMonthlyRent} onSelect={listingUi.onSelectListing} savedCount={listingUi.savedListings.length} onOpenCompare={listingUi.onOpenListingCompare} listingNote={listingUi.listingNote}/>
      {reportHudRent && reportPlace && <HUDMarketRentCard rent={reportHudRent} areaName={reportPlace.label} lat={reportPlace.lat} lng={reportPlace.lng}/>}
      {savedCount >= 2 && !listingUi.selectedListing && <button type="button" onClick={onOpenCompare} className="w-full rounded-[14px] bg-emerald-50 py-2.5 text-[11px] font-bold text-emerald-800 ring-1 ring-inset ring-emerald-200 hover:bg-emerald-100">Compare saved locations ({savedCount})</button>}
    </div> : <>
      <div className="flex items-center justify-between"><span className="text-[12px] font-bold text-slate-500">Guided rental finder</span><Steps step={step === 'area' ? 1 : step === 'filters' ? 2 : 3}/></div>
      {step === 'area' && <div className="mt-4">
        <div className="text-[10px] font-extrabold uppercase tracking-[0.15em] text-emerald-700">Rent · Step 1 of 3</div>
        <h1 className="mt-1.5 text-[24px] font-extrabold leading-tight tracking-[-0.035em] text-ink">Where are you looking?</h1>
        <p className="mt-1.5 text-[12px] leading-relaxed text-slate-500">Search a U.S. city or neighborhood. Rental listings are currently available in the United States.</p>
        <div className="mt-4"><LocationSearch placeholder="Search U.S. city or area…" onPick={place => setSelectedArea(resolveStateCentroidToMetro(place))} ariaLabel="Search U.S. city or area"/></div>
        <div className="mt-3 flex flex-wrap gap-1.5">
          {QUICK_AREAS.map(item => <button type="button" key={item.id} onClick={() => { setSelectedArea(item); setCurrency(item.currency) }} className={`rounded-full px-2.5 py-1.5 text-[10px] font-bold transition ${selectedArea?.id === item.id ? 'bg-emerald-600 text-white shadow-sm' : 'bg-black/[0.05] text-slate-600 hover:bg-black/[0.085]'}`}>{item.label}</button>)}
        </div>
        {selectedArea && !areaIsUs ? <div className="ceramic-card mt-3 rounded-[18px] p-4 text-center">
          <div className="mx-auto grid h-11 w-11 place-items-center rounded-2xl bg-emerald-50 text-emerald-700 ring-1 ring-emerald-100"><MapPin size={17}/></div>
          <h2 className="mt-2 text-[17px] font-extrabold tracking-[-0.03em] text-ink">Coming Soon to {areaName}</h2>
          <p className="mt-1.5 text-[11.5px] leading-relaxed text-slate-500">Live rental listings are currently available across all 50 US states. Home, Commute, and Walk still work globally here.</p>
          <div className="mt-3 grid gap-1.5"><button type="button" onClick={() => setSelectedArea(null)} className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl bg-slate-100 text-[12px] font-bold text-slate-700 hover:bg-slate-200"><ArrowLeft size={13}/>Choose a US City</button><div className="grid grid-cols-2 gap-1.5"><button type="button" onClick={() => { setCurrency('$'); continueFromArea(EXPLORE_SF) }} className="h-10 rounded-xl bg-ink text-[11.5px] font-bold text-white hover:bg-slate-800">Explore San Francisco</button><button type="button" onClick={() => { setCurrency('$'); continueFromArea(EXPLORE_NEW_YORK) }} className="h-10 rounded-xl bg-emerald-700 text-[11.5px] font-bold text-white hover:bg-emerald-800">Explore New York</button></div></div>
        </div> : <>{selectedArea && <div className="ceramic-card mt-3 flex items-start gap-2.5 rounded-[16px] p-3"><span className="grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-emerald-600 text-white"><MapPin size={15}/></span><div className="min-w-0"><div className="text-[9px] font-extrabold uppercase tracking-[0.1em] text-emerald-700">Search area</div><div className="mt-0.5 line-clamp-2 text-[11.5px] font-bold leading-snug text-ink">{selectedArea.label}</div></div></div>}
        <button type="button" disabled={!selectedArea || !areaIsUs} onClick={() => continueFromArea()} className="mt-4 flex h-11 w-full items-center justify-center gap-1.5 rounded-xl bg-ink text-[12.5px] font-bold text-white transition hover:bg-slate-800 active:scale-[.99] disabled:opacity-40">Set your filters<ArrowRight size={14}/></button></>}
      </div>}
      {step === 'filters' && <div className="mt-4">
        <div className="flex items-center justify-between"><div className="text-[10px] font-extrabold uppercase tracking-[0.15em] text-emerald-700">Step 2 of 3</div><button type="button" onClick={() => setStep('area')} className="text-[10px] font-bold text-slate-500 hover:text-ink">{areaName} · change</button></div>
        <h1 className="mt-1.5 text-[24px] font-extrabold leading-tight tracking-[-0.035em] text-ink">What matters most?</h1>
        <p className="mt-1.5 text-[12px] leading-relaxed text-slate-500">Tap the priorities that matter. Selected priorities carry more weight in your pocket ranking.</p>
        <div className="mt-4 grid grid-cols-2 gap-2">{PRIORITIES.map(({key,label,hint,Icon}) => { const active = priorityOn(key); return <button type="button" key={key} onClick={() => togglePriority(key)} aria-pressed={active} className={`relative rounded-[16px] border p-3 text-left transition ${active ? 'border-emerald-400 bg-emerald-50/90 ring-2 ring-emerald-100' : 'border-black/[0.06] bg-white/70 hover:bg-white'}`}><div className="flex items-center justify-between"><span className={`grid h-8 w-8 place-items-center rounded-xl ${active ? 'bg-emerald-600 text-white' : 'bg-black/[0.055] text-slate-500'}`}><Icon size={15}/></span>{active && <span className="grid h-4 w-4 place-items-center rounded-full bg-emerald-600 text-white"><Check size={10}/></span>}</div><div className="mt-2 text-[11.5px] font-extrabold text-ink">{label}</div><div className="mt-0.5 text-[9px] leading-snug text-slate-500">{hint}</div></button> })}</div>
        <div className="ceramic-card mt-4 rounded-[18px] p-3.5"><div className="flex items-center justify-between"><span className="text-[11px] font-extrabold text-ink">Monthly rent budget <span className="font-semibold text-slate-400">(optional)</span></span><select aria-label="Budget currency" value={currency} onChange={event => setCurrency(event.target.value as Currency)} className="rounded-lg border border-black/[0.08] bg-white/85 px-2 py-1 text-[10px] font-bold text-slate-700 outline-none"><option>$</option></select></div>
          <div className="mt-2 flex h-10 items-center rounded-xl border border-black/[0.07] bg-white/85 px-3"><span className="mr-2 text-[12px] font-bold text-slate-500">$</span><input aria-label="Monthly rent budget" inputMode="numeric" value={rent} onChange={event => setRent(event.target.value.replace(/[^\d]/g,''))} placeholder="e.g. 4500" className="min-w-0 flex-1 bg-transparent text-[12px] font-bold text-ink outline-none tabular-nums placeholder:text-slate-400"/></div>
          <button type="button" onClick={() => setShowCommute(value => !value)} aria-expanded={showCommute} className="mt-2.5 flex items-center gap-1 text-[10px] font-bold text-emerald-700 hover:text-emerald-900">{showCommute ? '− Hide commute estimate' : '+ Add commute estimate (optional)'}</button>
          {showCommute && <div className="mt-2 grid grid-cols-2 gap-2"><label className="text-[9.5px] font-bold text-slate-500">Commute (min, 1-way)<input aria-label="Commute minutes one way" inputMode="numeric" value={commute} onChange={event => setCommute(event.target.value.replace(/[^\d]/g,''))} placeholder="30" className="mt-1 h-9 w-full rounded-lg border border-black/[0.07] bg-white/85 px-2.5 text-[11px] font-semibold text-ink outline-none tabular-nums"/></label><label className="text-[9.5px] text-slate-500">Round-trip fare / day<input aria-label="Round trip commute fare per day" inputMode="numeric" value={commuteCost} onChange={event => setCommuteCost(event.target.value.replace(/[^\d]/g,''))} placeholder="10" className="mt-1 h-9 w-full rounded-lg border border-black/[0.07] bg-white/85 px-2.5 text-[11px] font-semibold text-ink outline-none tabular-nums"/></label></div>}
          <p className="mt-2 text-[9px] leading-snug text-slate-500">Budget is used only for your own all-in cost math — stoop never invents live rents.</p>
        </div>
        <button type="button" onClick={() => void runRanking()} className="mt-4 flex h-11 w-full items-center justify-center gap-1.5 rounded-xl bg-emerald-700 text-[12.5px] font-bold text-white transition hover:bg-emerald-800 active:scale-[.99]">Rank matching pockets<ArrowRight size={14}/></button>
      </div>}
      {step === 'results' && <div className="mt-4">
        <div className="flex items-center justify-between gap-2"><div className="text-[10px] font-extrabold uppercase tracking-[0.15em] text-emerald-700">Step 3 of 3</div><div className="flex items-center gap-2.5"><button type="button" onClick={() => setStep('area')} className="text-[11px] font-bold text-slate-500 hover:text-ink">Change city</button><button type="button" onClick={() => setStep('filters')} className="text-[11px] font-bold text-emerald-700 hover:text-emerald-900">Edit filters</button></div></div>
        <h1 className="mt-1.5 text-[22px] font-extrabold leading-tight tracking-[-0.035em] text-ink">Matching pockets near {areaName}</h1>
        <p className="mt-1 text-[11px] leading-relaxed text-slate-500">Ranked by your priorities using real OSM amenities/noise + live Open-Meteo air.</p>
        <div className="mt-3"><ListingControls listings={listingUi.listings} coverageAvailable={listingUi.coverageAvailable} selectedListing={listingUi.selectedListing} currency={currency} maxMonthlyRent={listingUi.maxMonthlyRent} onMaxMonthlyRent={listingUi.onMaxMonthlyRent} onSelect={listingUi.onSelectListing} savedCount={listingUi.savedListings.length} onOpenCompare={listingUi.onOpenListingCompare} listingNote={listingUi.listingNote}/></div>
        {rankLoading && <div className="mt-4 space-y-2.5"><div className="flex items-center gap-2.5 rounded-[18px] bg-emerald-50 px-3.5 py-3 text-[13px] font-semibold text-emerald-800"><Loader2 size={16} className="animate-spin"/>Sampling real nearby neighborhoods &amp; scoring live feeds…</div>{[0,1,2].map(i => <div key={i} className="animate-pulse rounded-[18px] bg-slate-100 p-4"><div className="h-4 w-1/2 rounded bg-slate-200"/><div className="mt-3 h-3 w-3/4 rounded bg-slate-200"/><div className="mt-2 h-3 w-2/3 rounded bg-slate-200"/></div>)}</div>}
        {rankError && !rankLoading && <div className="ceramic-card mt-4 rounded-[18px] p-4"><div className="text-[11px] font-bold text-amber-900">Could not rank pockets</div><div className="mt-1 text-[10px] text-slate-600">{rankError}</div><button type="button" onClick={() => void runRanking()} className="mt-2 inline-flex items-center gap-1.5 rounded-lg bg-white px-2.5 py-1.5 text-[10px] font-bold text-amber-900 ring-1 ring-amber-200"><RefreshCw size={11}/>Retry live ranking</button></div>}
        {!rankLoading && pockets.length > 0 && pockets.some(p => p.data.partial.some(part => /OSM|Overpass/.test(part))) && <div className="mt-3 flex items-center gap-2.5 rounded-[16px] border border-amber-300/70 bg-amber-50 px-3 py-2.5 text-[12px] leading-snug text-amber-900"><span className="flex-1"><b>Overpass was busy</b> for some pockets — unavailable feeds were not scored.</span><button type="button" onClick={() => void runRanking()} className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-white px-3 py-2 text-[12px] font-bold text-amber-900 ring-1 ring-amber-300"><RefreshCw size={12}/>Retry</button></div>}
        {!rankLoading && pockets.length > 0 && <div className="mt-3 space-y-2.5">{pockets.map((pocket,index) => { const topPro = pocket.result.pros[0], topCon = pocket.result.cons[0], tone = pocket.result.score >= 70 ? 'emerald' : pocket.result.score >= 50 ? 'amber' : 'crimson'; return <button type="button" key={pocket.place.id} onClick={() => choosePocket(pocket)} className="ceramic-card group block w-full rounded-[18px] p-3.5 text-left transition hover:-translate-y-0.5 hover:shadow-md">
          <div className="flex items-start gap-2.5"><span className={`grid h-7 w-7 shrink-0 place-items-center rounded-full text-[10px] font-extrabold ${index === 0 ? 'bg-emerald-600 text-white' : 'bg-black/[0.07] text-slate-600'}`}>{index+1}</span><div className="min-w-0 flex-1"><div className="truncate text-[13px] font-extrabold tracking-[-0.015em] text-ink" title={pocket.place.label}>{pocket.place.label}</div><div className="mt-0.5 text-[9.5px] text-slate-500">{pocket.data.poi.length ? `${pocket.data.poi.length} live places mapped` : 'Limited OSM coverage'} · {pocket.data.air ? `AQI ${pocket.data.air.aqi}` : 'air unavailable'}</div></div><div className="text-right"><span className={`text-[24px] font-black leading-none tracking-[-0.04em] tabular-nums ${toneClass[tone].text}`}>{pocket.result.score}</span><span className="block text-[8px] font-bold uppercase tracking-wide text-slate-400">match</span></div><ChevronRight size={15} className="mt-1 shrink-0 text-slate-300 transition group-hover:translate-x-0.5 group-hover:text-emerald-700"/></div>
          <div className="mt-2 space-y-1 border-t border-black/[0.055] pt-2">{topPro && <div className="flex items-start gap-1.5 text-[10px] leading-snug text-emerald-800"><CheckCircle2 size={12} className="mt-0.5 shrink-0"/><span><b>{topPro.text}</b> · {topPro.citation}</span></div>}{topCon && <div className="flex items-start gap-1.5 text-[10px] leading-snug text-rose-700"><AlertTriangle size={12} className="mt-0.5 shrink-0"/><span><b>{topCon.text}</b> · {topCon.citation}</span></div>}{pocket.data.partial.length > 0 && <div className="text-[9px] font-semibold text-amber-700">Partial live data — unavailable feeds were not scored.</div>}</div>
        </button> })}</div>}
        {!rankLoading && noNearbyNames && pockets.length > 0 && <div className="mt-2 text-[9px] leading-snug text-slate-500">No extra named OSM neighborhoods were found nearby, so the searched area itself is ranked.</div>}
      </div>}
    </>}
  </section>
}
