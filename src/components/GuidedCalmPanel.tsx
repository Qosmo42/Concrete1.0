import { useEffect, useRef, useState } from 'react'
import { ArrowRight, CheckCircle, Clock, Gauge, Home, Info, Loader2, RefreshCw, Route, Ruler, ShieldAlert, Sun, Trees, Wind } from 'lucide-react'
import type { Place, RouteEnvironment } from '../services/types'
import { fetchRoutes, type OSRMRoute } from '../services/osrm'
import { fetchWalkDestinations, fetchRouteEnvironment, type WalkDestination } from '../services/overpass'
import { fetchAir, fetchWeather } from '../services/openMeteo'
import { scoreCalmRoute, walkAdvisory, type CalmRoute, type WalkAdvisory } from '../engine/calmWalk'
import { buildWalkOptions, formatPace, resolveWalkTarget, WALK_PACES, type PaceKey, type WalkOption, type WalkTarget } from '../engine/walkRecommender'
import { resolveStateCentroidToMetro } from '../data/usStateHubs'
import { toneClass } from '../format'
import LocationSearch from './LocationSearch'

export type WalkMapPick = {
  id: string
  index: number
  label: string
  kind: WalkDestination['kind']
  coordinates: [number, number][]
  destination: { lat: number; lng: number }
  durationS: number
  distanceM: number
  score: CalmRoute
  option: WalkOption
}

const CHIPS: Place[] = [
  { id: 'calm-area-sf', label: 'San Francisco · Mission', areaLabel: 'Mission District', lat: 37.7599, lng: -122.4268, countryCode: 'us', stateCode: 'CA' },
  { id: 'calm-area-nyc', label: 'New York · Lower East Side', areaLabel: 'Lower East Side', lat: 40.7219, lng: -73.9872, countryCode: 'us', stateCode: 'NY' },
  { id: 'calm-area-lon', label: 'London · Shoreditch', areaLabel: 'Shoreditch', lat: 51.5237, lng: -0.0757 },
  { id: 'calm-area-blr', label: 'Bengaluru · Indiranagar', areaLabel: 'Indiranagar', lat: 12.9719, lng: 77.6412 }
]
type UiWalkGoal = 'minutes' | 'kilometers'
const GOALS: { key: UiWalkGoal; label: string; Icon: typeof Clock }[] = [{ key: 'minutes', label: 'Minutes', Icon: Clock }, { key: 'kilometers', label: 'Distance', Icon: Ruler }]
const WALK_TARGETS: Record<UiWalkGoal, number[]> = { minutes: [15, 30, 45], kilometers: [1.5, 3, 5] }
const PACES: { key: PaceKey; hint: string }[] = [{ key: 'easy', hint: 'Conversational' }, { key: 'brisk', hint: 'Steady & purposeful' }, { key: 'power', hint: 'Fast & focused' }]
type Result = { picks: WalkMapPick[]; target: WalkTarget; advisory: WalkAdvisory; partial: string[]; noParks: boolean; candidateCount: number }
type Props = {
  homePlace: Place
  initialArea?: Place | null
  selectedPickId: string | null
  onSelectPick: (id: string) => void
  onHome: () => void
  onSwitchSpecific: () => void
  onPicksReady: (picks: WalkMapPick[], selectedId: string | null, center: Place | null) => void
  onStatus: (status: { loading: boolean; error: boolean; partial: string[] }) => void
}
const pct = (v: number | null) => v == null ? 'Not scored' : `${Math.round(v * 100)}%`
const duration = (s: number) => { const m = Math.round(s / 60); return m < 60 ? `${m} min` : `${Math.floor(m / 60)}h ${m % 60}m` }
const kindBadge: Record<WalkDestination['kind'], string> = { park: 'Park', water: 'Waterfront', quiet: 'Quiet street' }
function Steps({ step }: { step: number }) { return <div className="flex items-center gap-1.5">{[1, 2, 3].map(n => <span key={n} className={`h-1.5 rounded-full ${n === step ? 'w-6 bg-emerald-600' : n < step ? 'w-3 bg-emerald-300' : 'w-3 bg-slate-200'}`}/>)}</div> }

export default function GuidedCalmPanel({ homePlace, initialArea, selectedPickId, onSelectPick, onSwitchSpecific, onPicksReady, onStatus }: Props) {
  const [step, setStep] = useState<'area' | 'goal' | 'result'>('area')
  const [area, setArea] = useState<Place>(initialArea ?? homePlace)
  const [goal, setGoal] = useState<UiWalkGoal>('minutes')
  const [goalValue, setGoalValue] = useState(30)
  const [paceKey, setPaceKey] = useState<PaceKey>('brisk')
  const [result, setResult] = useState<Result | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const abortRef = useRef<AbortController | null>(null)
  const panelRef = useRef<HTMLElement>(null)

  useEffect(() => {
    if (initialArea) setArea(resolveStateCentroidToMetro(initialArea))
  }, [initialArea?.id, initialArea?.lat, initialArea?.lng]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => () => abortRef.current?.abort(), [])
  const areaName = area.areaLabel || area.label.split(',')[0]
  const chooseArea = (raw: Place) => {
    const place = resolveStateCentroidToMetro(raw)
    setArea(place)
    setResult(null)
    onPicksReady([], null, place)
  }
  const selectGoal = (next: UiWalkGoal) => { setGoal(next); setGoalValue(WALK_TARGETS[next][1]) }

  const recommend = async () => {
    abortRef.current?.abort(); const controller = new AbortController(); abortRef.current = controller
    setStep('result'); setLoading(true); setError(null); setResult(null); onPicksReady([], null, area); onStatus({ loading: true, error: false, partial: [] }); panelRef.current?.scrollTo({ top: 0 })
    try {
      const target = resolveWalkTarget(goal, goalValue, paceKey)
      const radius = Math.min(9000, Math.max(1200, Math.max(target.distanceM * 0.65, target.distanceM * 0.85)))
      const destinations = await fetchWalkDestinations(area, radius, controller.signal)
      if (controller.signal.aborted) return
      if (!destinations.length) throw new Error('No named parks, waterfronts or neighborhood pockets were mapped around this area yet.')
      const noParks = !destinations.some(item => item.kind === 'park'), half = target.distanceM / 2
      const ranked = destinations
        .map(destination => {
          let r = Math.min(Math.abs(destination.distanceM - half), Math.abs(destination.distanceM - target.distanceM) * 0.9)
          if (destination.kind === 'park') r -= 140
          if (destination.kind === 'water') r -= 90
          if (destination.distanceM < 80) r += 300
          return { destination, r }
        })
        .sort((a, b) => a.r - b.r)
        .slice(0, 6)
        .map(item => item.destination)

      const routeResults = await Promise.allSettled(ranked.map(destination => fetchRoutes(area, destination, 'walk', controller.signal)))
      if (controller.signal.aborted) return
      const routed: { route: OSRMRoute; destination: WalkDestination }[] = []
      routeResults.forEach((settled, index) => {
        if (settled.status === 'fulfilled' && settled.value[0]) routed.push({ route: settled.value[0], destination: ranked[index] })
      })
      if (!routed.length) throw new Error('OSRM walking routes could not reach the nearby pockets. Try another area or goal.')

      const options = buildWalkOptions(routed, target)
      const uniqueOptions: WalkOption[] = []
      const seenLabels = new Set<string>()
      for (const opt of options) {
        const key = opt.destination.label.toLowerCase()
        if (!seenLabels.has(key)) { seenLabels.add(key); uniqueOptions.push(opt) }
        if (uniqueOptions.length >= 4) break
      }

      const [envR, airR, weatherR] = await Promise.allSettled([
        fetchRouteEnvironment(uniqueOptions.map(o => o.route), controller.signal),
        fetchAir(area, controller.signal),
        fetchWeather(area, controller.signal)
      ])
      if (controller.signal.aborted) return

      const environment: RouteEnvironment = envR.status === 'fulfilled'
        ? envR.value
        : { highways: [], footpaths: [], parks: [], available: { highways: false, footpaths: false, parks: false }, partial: ['OSM route geometry busy — highway & green metrics not scored'] }
      const air = airR.status === 'fulfilled' ? airR.value : null
      const weather = weatherR.status === 'fulfilled' ? weatherR.value : null
      const partial = [...environment.partial]
      if (!air) partial.push('Open-Meteo air unavailable — AQI & PM2.5 not scored')
      if (!weather) partial.push('Open-Meteo weather unavailable — temperature unavailable')

      const picks: WalkMapPick[] = uniqueOptions.map((opt, idx) => ({
        id: `walk-pick-${idx + 1}-${opt.destination.id}`,
        index: idx + 1,
        label: opt.destination.label,
        kind: opt.destination.kind,
        coordinates: opt.route.coordinates,
        destination: { lat: opt.destination.lat, lng: opt.destination.lng },
        durationS: opt.route.durationS,
        distanceM: opt.route.distanceM,
        score: scoreCalmRoute(opt.route, environment, air),
        option: opt
      }))
      picks.sort((a, b) => b.score.score - a.score.score)
      picks.forEach((p, idx) => { p.index = idx + 1 })

      const firstId = picks[0]?.id ?? null
      setResult({ picks, target, advisory: walkAdvisory(air, weather), partial, noParks, candidateCount: routed.length })
      onPicksReady(picks, firstId, area)
      onStatus({ loading: false, error: false, partial })
    } catch (caught) {
      if (!controller.signal.aborted) {
        setError(caught instanceof Error ? caught.message : 'Could not build a live walking route')
        onPicksReady([], null, area)
        onStatus({ loading: false, error: true, partial: [] })
      }
    } finally { if (!controller.signal.aborted) setLoading(false) }
  }

  const activePick = result?.picks.find(p => p.id === selectedPickId) ?? result?.picks[0] ?? null
  const advisory = result?.advisory ?? null
  const tone = advisory ? toneClass[advisory.tone] : toneClass.slate
  const goalPreview = resolveWalkTarget(goal, goalValue, paceKey)

  return <section ref={panelRef} aria-label="Walk" className="ceramic pointer-events-auto max-h-[calc(100vh-11rem)] w-[370px] max-w-[calc(100vw-2rem)] overflow-y-auto rounded-[22px] p-5">
    <div className="flex items-center justify-between"><span className="text-[12px] font-bold text-slate-500">Guided daily walk</span><Steps step={step === 'area' ? 1 : step === 'goal' ? 2 : 3}/></div>

    {step === 'area' && <div className="mt-4">
      <div className="text-[10px] font-extrabold uppercase tracking-[0.15em] text-emerald-700">Walk · Step 1 of 3</div>
      <h1 className="mt-1.5 text-[24px] font-extrabold leading-tight tracking-[-0.035em] text-ink">Test the daily walk</h1>
      <p className="mt-1.5 text-[12px] leading-relaxed text-slate-500">Pick any city, neighborhood, or street worldwide — we&apos;ll highlight the best nearby walks and routes right on the map so you can compare and pick one.</p>
      <div className="mt-4"><LocationSearch placeholder="Search any city, area or street…" onPick={chooseArea} ariaLabel="Search Walk area"/></div>
      <div className="mt-2.5 flex flex-wrap gap-1.5">{CHIPS.map(chip => <button type="button" key={chip.id} onClick={() => chooseArea(chip)} className={`rounded-full px-2.5 py-1.5 text-[10px] font-bold transition ${area.id === chip.id ? 'bg-emerald-600 text-white shadow-sm' : 'bg-black/[0.05] text-slate-600 hover:bg-black/[0.085]'}`}>{chip.label}</button>)}</div>
      <div className="ceramic-card mt-3 flex items-center gap-3 rounded-[16px] p-3"><span className="grid h-9 w-9 shrink-0 place-items-center rounded-[12px] bg-emerald-600 text-white shadow-sm"><Home size={15}/></span><div className="min-w-0 flex-1"><div className="text-[9px] font-extrabold uppercase tracking-[0.12em] text-emerald-700">Selected starting street</div><div className="mt-0.5 truncate text-[12.5px] font-extrabold text-ink">{areaName}</div><div className="mt-0.5 truncate text-[9.5px] text-slate-500">{area.label}</div></div></div>
      <button type="button" onClick={() => { setStep('goal'); onPicksReady([], null, area) }} className="mt-4 flex h-11 w-full items-center justify-center gap-1.5 rounded-xl bg-ink text-[12.5px] font-bold text-white hover:bg-slate-800">Set walk length &amp; pace <ArrowRight size={14}/></button>
      <button type="button" onClick={onSwitchSpecific} className="mt-3 flex w-full items-center justify-center gap-1.5 rounded-[14px] border border-black/[0.06] bg-white/75 py-2.5 text-[11px] font-bold text-slate-700 hover:bg-white"><Route size={14} className="text-emerald-700"/>Walk to a Specific Destination</button><p className="mt-1.5 text-center text-[9.5px] leading-snug text-slate-500">Test the exact A → B walk to your office, school or nearest transit stop.</p>
    </div>}

    {step === 'goal' && <div className="mt-4">
      <div className="flex items-center justify-between"><div className="text-[10px] font-extrabold uppercase tracking-[0.15em] text-emerald-700">Step 2 of 3</div><button type="button" onClick={() => setStep('area')} className="text-[10px] font-bold text-slate-500 hover:text-ink">{areaName} · change</button></div>
      <h1 className="mt-1.5 text-[24px] font-extrabold leading-tight tracking-[-0.035em] text-ink">How long is your daily walk?</h1>
      <p className="mt-1.5 text-[12px] leading-relaxed text-slate-500">Choose minutes or distance and a pace. We&apos;ll map the top parks, waterfronts, and quiet routes around {areaName}.</p>
      <div className="mt-4 grid grid-cols-2 gap-1 rounded-[14px] bg-black/[0.055] p-1">{GOALS.map(({ key, label, Icon }) => <button type="button" key={key} onClick={() => selectGoal(key)} aria-pressed={goal === key} className={`flex items-center justify-center gap-1.5 rounded-[10px] py-2.5 text-[11px] font-bold ${goal === key ? 'bg-white text-emerald-800 shadow-sm ring-1 ring-black/[0.04]' : 'text-slate-500 hover:text-ink'}`}><Icon size={14}/>{label}</button>)}</div>
      <div className="mt-3 grid grid-cols-3 gap-2">{WALK_TARGETS[goal].map(value => <button type="button" key={value} onClick={() => setGoalValue(value)} aria-pressed={goalValue === value} className={`rounded-[16px] border py-3 text-center ${goalValue === value ? 'border-emerald-400 bg-emerald-50/90 text-emerald-800 shadow-sm ring-2 ring-emerald-100' : 'border-black/[0.06] bg-white/75 text-slate-600 hover:bg-white'}`}><span className="block text-[16px] font-black leading-none tabular-nums">{value}</span><span className="mt-1 block text-[8px] font-semibold uppercase tracking-wide">{goal === 'minutes' ? 'min' : 'km'}</span></button>)}</div>
      <div className="mt-4 text-[10px] font-extrabold uppercase tracking-[0.13em] text-slate-500">Pace preference</div>
      <div className="mt-2 grid grid-cols-3 gap-2">{PACES.map(item => { const p = WALK_PACES[item.key], active = paceKey === item.key; return <button type="button" key={item.key} onClick={() => setPaceKey(item.key)} aria-pressed={active} className={`rounded-[16px] border p-2.5 text-left ${active ? 'border-emerald-400 bg-emerald-50/90 shadow-sm ring-2 ring-emerald-100' : 'border-black/[0.06] bg-white/75 hover:bg-white'}`}><span className={`block text-[10.5px] font-extrabold ${active ? 'text-emerald-900' : 'text-ink'}`}>{p.label}</span><span className="mt-0.5 block text-[9px] text-slate-500">{p.speedKmh} km/h</span><span className="mt-1 block text-[8.5px] leading-snug text-slate-500">{item.hint}</span></button> })}</div>
      <div className="ceramic-card mt-3 rounded-[16px] p-3 text-[9.5px] leading-relaxed text-slate-600"><b className="text-slate-700">Transparent estimate:</b> Target ≈ {(goalPreview.distanceM / 1000).toFixed(2)} km · {duration(goalPreview.durationS)} at {WALK_PACES[paceKey].label.toLowerCase()} pace. Actual time varies with crossings and terrain.</div>
      <button type="button" onClick={() => void recommend()} className="mt-4 flex h-11 w-full items-center justify-center gap-1.5 rounded-xl bg-emerald-700 text-[12.5px] font-bold text-white shadow-sm hover:bg-emerald-800">Show nice walks on map <ArrowRight size={14}/></button>
    </div>}

    {step === 'result' && <div className="mt-4">
      <div className="flex items-center justify-between"><div className="text-[10px] font-extrabold uppercase tracking-[0.15em] text-emerald-700">Step 3 of 3 · {result?.picks.length ?? 0} walks mapped</div><button type="button" onClick={() => { setStep('goal'); onPicksReady([], null, area) }} className="text-[10px] font-bold text-slate-500 hover:text-ink">Change goal</button></div>
      {loading && <div className="ceramic-card mt-4 flex items-center gap-2.5 rounded-[18px] p-4 text-[11.5px] font-semibold text-emerald-800"><Loader2 size={16} className="animate-spin"/>Mapping nearby parks, quiet pockets &amp; live routes…</div>}
      {error && !loading && <div className="ceramic-card mt-4 rounded-[18px] p-4"><div className="text-[11px] font-bold text-amber-900">Could not build live walks</div><div className="mt-1 text-[10px] text-slate-600">{error}</div><button type="button" onClick={() => void recommend()} className="mt-2 inline-flex items-center gap-1.5 rounded-lg bg-white px-2.5 py-1.5 text-[10px] font-bold text-amber-900 ring-1 ring-amber-200"><RefreshCw size={11}/>Retry live walk</button></div>}
      {result && activePick && !loading && <>
        <div className="mt-3">
          <div className="flex items-center justify-between text-[10px] font-extrabold uppercase tracking-[0.1em] text-slate-500"><span>Top walks near {areaName}</span><span className="font-semibold normal-case tracking-normal text-slate-400">Tap a card or route on map</span></div>
          <div className="mt-2 space-y-1.5">
            {result.picks.map(pick => {
              const selected = pick.id === activePick.id
              return <button type="button" key={pick.id} onClick={() => onSelectPick(pick.id)} aria-pressed={selected} className={`flex w-full items-center gap-2.5 rounded-[14px] border p-2.5 text-left transition duration-200 ${selected ? 'border-emerald-400 bg-emerald-50/90 shadow-sm ring-2 ring-emerald-100' : 'border-black/[0.06] bg-white/80 hover:border-emerald-200 hover:bg-white'}`}>
                <span className={`grid h-7 w-7 shrink-0 place-items-center rounded-full text-[11px] font-black tabular-nums ${selected ? 'bg-emerald-600 text-white' : 'bg-slate-100 text-slate-600'}`}>{pick.index}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[12px] font-extrabold text-ink" title={pick.label}>{pick.label}</span>
                  <span className="mt-0.5 block text-[10px] font-semibold text-slate-500 tabular-nums">{kindBadge[pick.kind]} · {duration(pick.durationS)} · {(pick.distanceM / 1000).toFixed(2)} km</span>
                </span>
                <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-extrabold tabular-nums ${selected ? 'bg-emerald-600 text-white' : 'bg-slate-100 text-slate-700'}`}>{pick.score.score}/100</span>
              </button>
            })}
          </div>
        </div>

        <div className="ceramic-card mt-3 rounded-[18px] p-4">
          <div className="flex items-start justify-between gap-2"><div className="min-w-0"><div className="text-[10px] font-extrabold uppercase tracking-[0.1em] text-emerald-800">Selected Walk · #{activePick.index}</div><h1 className="mt-1 text-[18px] font-extrabold leading-tight tracking-[-0.025em] text-ink">{activePick.option.label}</h1></div><span className="shrink-0 whitespace-nowrap rounded-full bg-emerald-100 px-2 py-1 text-[9.5px] font-bold text-emerald-800 tabular-nums">{activePick.score.score}/100 calm</span></div>
          <div className="mt-1.5 text-[10px] leading-snug text-slate-600">From {areaName} · {kindBadge[activePick.kind]} · glowing emerald on the map.</div>
          {result.noParks && <div className="mt-3 flex items-start gap-2 rounded-[14px] bg-amber-50 px-3 py-2.5 text-[10px] leading-snug text-amber-900 ring-1 ring-inset ring-amber-200"><Info size={14} className="mt-0.5 shrink-0"/><span><b>No large parks mapped here</b> — routed along lower-traffic residential streets toward {activePick.label}.</span></div>}
          <div className="mt-3 grid grid-cols-2 gap-2">
            {[{label:'Suggested pace', Icon:Gauge, value:`${formatPace(paceKey).kmh} km/h`, sub:`${formatPace(paceKey).minPerKm} · ${WALK_PACES[paceKey].label}`},{label:'Estimated time', Icon:Clock, value:duration(activePick.durationS), sub:'OSRM walking time'},{label:'Distance', Icon:Ruler, value:`${(activePick.distanceM/1000).toFixed(2)} km`, sub:'Real routed geometry'},{label:'Calm score', Icon:Gauge, value:`${activePick.score.score}/100`, sub:'Road, green & air'}].map(item => <div key={item.label} className="rounded-[14px] bg-white/75 p-2.5 ring-1 ring-black/[0.05]"><div className="flex items-center gap-1.5 text-[9px] font-semibold uppercase tracking-wide text-slate-500"><item.Icon size={12} className="text-emerald-700"/>{item.label}</div><div className="mt-1 text-[14px] font-extrabold text-ink tabular-nums">{item.value}</div><div className="mt-0.5 text-[9px] text-slate-500 tabular-nums">{item.sub}</div></div>)}
          </div>
          <div className="mt-3 space-y-2.5">{[{label:'Highway exposure', value:activePick.score.highwayExposure, bar:'bg-rose-500', Icon:Gauge, note:'Share within 60m of OSM motorway / trunk / primary / secondary'},{label:'Park / green proximity', value:activePick.score.greenProximity, bar:'bg-emerald-500', Icon:Trees, note:`Parks within 120m: ${pct(activePick.score.parkProximity)} · quiet paths within 35m: ${pct(activePick.score.quietPathShare)}`}].map(item => <div key={item.label}><div className="flex items-center justify-between text-[10px] font-bold text-slate-700"><span className="flex items-center gap-1"><item.Icon size={11}/>{item.label}</span><span className="tabular-nums">{pct(item.value)}</span></div><div className="mt-1 h-1.5 overflow-hidden rounded-full bg-black/[0.07]"><div className={`h-full rounded-full ${item.bar} transition-[width] duration-500`} style={{width:`${item.value == null ? 0 : Math.max(2,item.value*100)}%`}}/></div><div className="mt-0.5 text-[9px] text-slate-500">{item.note}</div></div>)}</div>
          {result.partial.map(item => <div key={item} className="mt-2 rounded-xl bg-amber-50 px-2.5 py-2 text-[9.5px] font-semibold leading-snug text-amber-800 ring-1 ring-inset ring-amber-200">{item}</div>)}
        </div>
        {advisory && <div className={`mt-3 rounded-[18px] p-3.5 ring-1 ring-inset ${tone.bg} ${tone.border}`}><div className={`flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-[0.12em] ${tone.text}`}>{advisory.tone === 'emerald' ? <CheckCircle size={13}/> : advisory.tone === 'amber' ? <Sun size={13}/> : advisory.tone === 'crimson' ? <ShieldAlert size={13}/> : <Wind size={13}/>}Air &amp; UV Walk Advisory</div><div className={`mt-1.5 text-[12px] font-extrabold leading-snug ${tone.text}`}>{advisory.headline}</div><div className={`mt-1 text-[10px] leading-snug ${tone.text} opacity-85`}>{advisory.detail}</div><div className="mt-2.5 grid grid-cols-2 gap-2"><div className="rounded-lg bg-white/75 px-2.5 py-2"><div className={`text-[8.5px] font-extrabold uppercase tracking-wide ${tone.text} opacity-75`}>US AQI</div><div className={`mt-0.5 text-[10.5px] font-bold ${tone.text} tabular-nums`}>{advisory.aqiLabel}</div></div><div className="rounded-lg bg-white/75 px-2.5 py-2"><div className={`text-[8.5px] font-extrabold uppercase tracking-wide ${tone.text} opacity-75`}>UV index</div><div className={`mt-0.5 text-[10.5px] font-bold ${tone.text} tabular-nums`}>{advisory.uvLabel}</div></div></div></div>}
        <div className="mt-3 flex gap-2"><button type="button" onClick={() => setStep('goal')} className="flex-1 rounded-xl bg-white/75 py-2.5 text-[11px] font-bold text-slate-700 ring-1 ring-black/[0.06] hover:bg-white">Change goal</button><button type="button" onClick={() => setStep('area')} className="flex-1 rounded-xl bg-white/75 py-2.5 text-[11px] font-bold text-slate-700 ring-1 ring-black/[0.06] hover:bg-white">Change area</button></div>
      </>}
    </div>}
  </section>
}
