import { useEffect, useMemo, useState } from 'react'
import { ArrowLeft, ArrowRight, ChevronRight, CloudSun, Coffee, MapPin, RefreshCw, Sparkles, Trees, UtensilsCrossed, Wind } from 'lucide-react'
import type { Session } from '../services/accounts'
import type { ScoutData, POI } from '../services/types'
import type { LivabilityResult } from '../engine/livability'
import { mapThumbnail, type PlacePhoto } from '../services/photos'
import { fetchRoutes } from '../services/osrm'
import { toneClass } from '../format'

type GuideKey = 'cafe' | 'restaurant' | 'park'
type Props = { session: Session; data: ScoutData | null; loading: boolean; result: LivabilityResult | null; photos: Record<string, PlacePhoto>; onOpenStreetTruth: () => void; onSelectPlace: (poi: POI) => void; onCalmWalkHere: (poi: POI) => void; onRetryFeed: () => void }
const GUIDES: { key: GuideKey; title: string; subtitle: string; Icon: typeof Coffee }[] = [{ key: 'cafe', title: 'Best Cafés Nearby', subtitle: 'Coffee & slow mornings', Icon: Coffee }, { key: 'restaurant', title: 'Local Eats & Dining', subtitle: 'Neighbourhood kitchens', Icon: UtensilsCrossed }, { key: 'park', title: 'Parks & Calm Escapes', subtitle: 'Green pockets to breathe', Icon: Trees }]
const categoryLabel: Record<string, string> = { cafe: 'Café', restaurant: 'Restaurant', park: 'Park / garden', grocery: 'Grocery', transit: 'Transit stop', gym: 'Gym', hospital: 'Hospital / clinic', bar: 'Bar / pub' }

export function MapThumb({ photo, alt, className = '' }: { photo: Extract<PlacePhoto, { kind: 'map' }>; alt: string; className?: string }) {
  const [failed, setFailed] = useState(false)
  useEffect(() => setFailed(false), [photo.url])
  if (!failed) return <div className={`relative overflow-hidden bg-slate-200 ${className}`}><img src={photo.url} alt={`Street map preview for ${alt}`} loading="lazy" decoding="async" draggable={false} onError={() => setFailed(true)} className="h-full w-full object-cover"/><span className="absolute right-1 bottom-1 rounded bg-slate-900/70 px-1.5 py-0.5 text-[12px] leading-none text-white">© OSM</span></div>
  return <div className={`relative grid place-items-center overflow-hidden bg-slate-100 ${className}`} role="img" aria-label={`Map preview for ${alt}`}><span className="absolute inset-0 opacity-60" style={{ backgroundImage: 'repeating-linear-gradient(0deg, transparent 0 11px, rgba(100,116,139,.16) 11px 12px), repeating-linear-gradient(90deg, transparent 0 13px, rgba(100,116,139,.16) 13px 14px)' }}/><MapPin size={24} className="relative text-slate-500"/></div>
}
export function PhotoTile({ photo, fallback, alt, className = '' }: { photo: PlacePhoto; fallback: Extract<PlacePhoto, { kind: 'map' }>; alt: string; className?: string }) {
  const [failed, setFailed] = useState(false), [loaded, setLoaded] = useState(false)
  useEffect(() => { setFailed(false); setLoaded(false) }, [photo])
  useEffect(() => { if (photo.kind !== 'photo' || failed || loaded) return; const timer = window.setTimeout(() => setFailed(true), 5000); return () => window.clearTimeout(timer) }, [photo, failed, loaded])
  if (photo.kind === 'map' || failed) return <MapThumb photo={photo.kind === 'map' ? photo : fallback} alt={alt} className={className}/>
  return <div className={`relative overflow-hidden bg-slate-200 ${className}`}><img src={photo.url} alt={alt} loading="lazy" decoding="async" draggable={false} referrerPolicy="no-referrer" onLoad={() => setLoaded(true)} onError={() => setFailed(true)} className={`h-full w-full object-cover transition-opacity duration-200 ${loaded ? 'opacity-100' : 'opacity-0'}`}/></div>
}
export function placeType(poi: POI) {
  if (poi.cuisine) return poi.cuisine.split(/[;,]/).slice(0, 2).map(value => value.trim().replaceAll('_', ' ').replace(/\b\w/g, char => char.toUpperCase())).join(' · ')
  if (poi.category === 'park') return poi.kind === 'garden' ? 'Garden' : 'Park'
  return categoryLabel[poi.category] ?? poi.category
}
function walkLabel(poi: POI, info: { distanceM: number; durationS: number } | undefined, pending: boolean) {
  if (info) { const d = info.distanceM < 1000 ? `${Math.max(10, Math.round(info.distanceM / 10) * 10)}m` : `${(info.distanceM / 1000).toFixed(1)} km`; return `${d} walk · ${Math.max(1, Math.round(info.durationS / 60))} min` }
  if (pending) return 'Finding live walking route…'
  return `${poi.distanceM != null ? `${poi.distanceM}m away` : 'Nearby'} · straight-line`
}

export default function HomePanel({ session, data, loading, result, photos, onOpenStreetTruth, onSelectPlace, onCalmWalkHere, onRetryFeed }: Props) {
  const home = session.home, [activeGuide, setActiveGuide] = useState<GuideKey | null>(null), [walkInfo, setWalkInfo] = useState<Record<string, { distanceM: number; durationS: number }>>({}), [walkPending, setWalkPending] = useState(false)
  const poi = data?.poi ?? []
  const groups = useMemo<Record<GuideKey, POI[]>>(() => ({ cafe: poi.filter(item => item.category === 'cafe'), restaurant: poi.filter(item => item.category === 'restaurant'), park: poi.filter(item => item.category === 'park' && item.name !== 'Green space') }), [poi])
  const activePlaces = useMemo(() => activeGuide ? groups[activeGuide].slice(0, 6) : [], [activeGuide, groups])
  useEffect(() => { if (!activeGuide) return; const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') setActiveGuide(null) }; window.addEventListener('keydown', onKey); return () => window.removeEventListener('keydown', onKey) }, [activeGuide])
  useEffect(() => {
    if (!activeGuide || !home) { setWalkInfo({}); setWalkPending(false); return }
    const controller = new AbortController(); let cancelled = false; setWalkInfo({}); setWalkPending(true)
    Promise.allSettled(activePlaces.map(place => fetchRoutes(home, place, 'walk', controller.signal))).then(results => { if (cancelled) return; const next: Record<string, { distanceM: number; durationS: number }> = {}; results.forEach((settled, index) => { const route = settled.status === 'fulfilled' ? settled.value[0] : null; if (route) next[activePlaces[index].id] = { distanceM: route.distanceM, durationS: route.durationS } }); setWalkInfo(next); setWalkPending(false) })
    return () => { cancelled = true; controller.abort() }
  }, [activeGuide, data?.place.id]) // eslint-disable-line react-hooks/exhaustive-deps
  if (!home) return null
  const aqi = data?.air?.aqi ?? null, aqiKey = aqi == null ? 'slate' : aqi <= 50 ? 'emerald' : aqi <= 100 ? 'amber' : 'crimson', scoreKey = result == null ? 'slate' : result.score >= 70 ? 'emerald' : result.score >= 50 ? 'amber' : 'crimson'
  const totalPlaces = groups.cafe.length + groups.restaurant.length + groups.park.length, guideDef = activeGuide ? GUIDES.find(guide => guide.key === activeGuide)! : null
  const homeFallback = mapThumbnail(home.lat, home.lng)

  return <section aria-label="Home" className="ceramic pointer-events-auto max-h-[calc(100vh-11rem)] w-[370px] max-w-[calc(100vw-2rem)] overflow-y-auto rounded-[22px] p-5">
    {!activeGuide && <>
      <div className="min-w-0"><div className="flex items-center gap-1.5 text-[12px] font-extrabold uppercase tracking-[0.13em] text-emerald-700"><span className="h-1.5 w-1.5 rounded-full bg-emerald-500"/>Your neighborhood</div><h1 className="mt-1.5 truncate text-[24px] font-extrabold leading-tight tracking-[-0.035em] text-ink">Hi {session.firstName} <span className="font-semibold text-slate-400">·</span> {home.areaLabel}</h1><p className="mt-1.5 text-[13px] font-semibold leading-snug text-slate-600">Know the street before you sign the lease.</p></div>
      <button type="button" onClick={onOpenStreetTruth} aria-label="Open Street Truth breakdown" className="ceramic-card group mt-4 w-full rounded-[18px] p-3 text-left transition duration-200 hover:-translate-y-0.5 hover:shadow-md active:translate-y-0">
        <div className="flex items-center gap-2"><span className="inline-flex items-center gap-1.5 rounded-full bg-slate-900/[0.05] px-2.5 py-2 text-[12px] font-bold text-slate-700 tabular-nums"><CloudSun size={14} className="text-amber-500"/>{loading && !data ? '—' : data?.weather ? `${Math.round(data.weather.temperatureC)}°C` : '—'}</span><span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-2 text-[12px] font-bold tabular-nums ${toneClass[aqiKey].soft}`}><Wind size={14}/>{aqi != null ? `AQI ${aqi}` : 'AQI —'}</span><span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-2 text-[12px] font-bold tabular-nums ${toneClass[scoreKey].soft}`}><Sparkles size={14}/>{result ? `Street ${result.score}` : 'Street —'}</span><ChevronRight size={16} className="ml-auto shrink-0 text-slate-400 transition-transform duration-200 group-hover:translate-x-0.5 group-hover:text-emerald-700"/></div>
      </button>
      <div className="mt-5 flex items-end justify-between gap-2"><div><h2 className="text-[18px] font-extrabold tracking-[-0.025em] text-ink">Daily Life Around {home.areaLabel}</h2><p className="mt-1 text-[12px] leading-snug text-slate-500">Real groceries, cafés, dining &amp; parks within walking distance — live from OpenStreetMap</p></div><span className="shrink-0 rounded-full bg-emerald-50 px-2.5 py-1 text-[12px] font-bold text-emerald-700 tabular-nums">{loading && !data ? '…' : `${totalPlaces} places`}</span></div>
      {!loading && data?.partial.some(part => /OSM|Overpass/.test(part)) && <div role="status" className="mt-3 flex items-center gap-2.5 rounded-[16px] border border-amber-300/70 bg-amber-50 px-3 py-2.5 text-[12px] leading-snug text-amber-900"><span className="flex-1"><b>OpenStreetMap is busy</b> — some live guides may be incomplete. Nothing is invented.</span><button type="button" onClick={onRetryFeed} className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-white px-3 py-2 text-[12px] font-bold text-amber-900 ring-1 ring-amber-300 hover:bg-amber-100"><RefreshCw size={13}/>Retry Live Feed</button></div>}
      {(loading && !data) ? <div className="mt-3 space-y-2.5">{[0, 1, 2].map(index => <div key={index} className="h-[92px] animate-pulse rounded-[18px] bg-slate-100" />)}</div>
        : totalPlaces === 0 ? <div className="mt-3 rounded-[18px] border border-dashed border-amber-300/70 bg-amber-50/70 p-4 text-[13px] leading-relaxed text-amber-900"><b>Live guides are taking a breather.</b> OpenStreetMap is busy right now. Use <b>Retry Live Feed</b> above — no places are invented.</div>
        : <div className="mt-3 space-y-2.5">{GUIDES.map(guide => {
            const places = groups[guide.key], firstPlace = places[0], photo = places.map(place => photos[place.id]).find((item): item is PlacePhoto => item?.kind === 'photo'), fallback = firstPlace ? mapThumbnail(firstPlace.lat, firstPlace.lng) : homeFallback, Icon = guide.Icon
            return <button type="button" key={guide.key} onClick={() => setActiveGuide(guide.key)} disabled={places.length === 0} className="ceramic-card group flex w-full items-center gap-3 rounded-[18px] p-2.5 text-left transition duration-200 hover:-translate-y-0.5 hover:shadow-md disabled:opacity-60">
              <span className="block h-[78px] w-[98px] shrink-0 overflow-hidden rounded-[13px]"><PhotoTile photo={photo ?? fallback} fallback={fallback} alt={guide.title} className="h-full w-full"/></span>
              <span className="min-w-0 flex-1"><span className="flex items-center gap-1.5 text-[12px] font-bold text-slate-500"><Icon size={13} className="text-emerald-700"/>{places.length} real places</span><span className="mt-1 block text-[16px] font-extrabold leading-tight tracking-[-0.02em] text-ink">{guide.title}</span><span className="mt-1 block text-[12px] text-slate-500">{guide.subtitle}</span></span>
              <ArrowRight size={16} className="shrink-0 text-slate-400 transition-transform duration-200 group-hover:translate-x-0.5 group-hover:text-emerald-700"/>
            </button>
          })}</div>}
    </>}
    {activeGuide && guideDef && <>
      <div className="flex items-center justify-between"><button type="button" onClick={() => setActiveGuide(null)} className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-3 py-2 text-[12px] font-bold text-slate-700 hover:bg-slate-200"><ArrowLeft size={14}/>Guides</button><span className="rounded-full bg-emerald-50 px-2.5 py-1 text-[12px] font-bold text-emerald-700 tabular-nums">{groups[activeGuide].length} real places</span></div>
      {(() => { const places = groups[activeGuide], firstPlace = places[0], photo = places.map(place => photos[place.id]).find((item): item is PlacePhoto => item?.kind === 'photo'), fallback = firstPlace ? mapThumbnail(firstPlace.lat, firstPlace.lng) : homeFallback; return <div className="ceramic-card mt-3 flex items-center gap-3 rounded-[18px] p-2.5"><span className="block h-[86px] w-[108px] shrink-0 overflow-hidden rounded-[13px]"><PhotoTile photo={photo ?? fallback} fallback={fallback} alt={guideDef.title} className="h-full w-full"/></span><span className="min-w-0"><span className="block text-[18px] font-extrabold leading-tight tracking-[-0.025em] text-ink">{guideDef.title}</span><span className="mt-1 block text-[12px] text-slate-500">{guideDef.subtitle}</span>{photo?.kind === 'photo' && <span className="mt-1 block truncate text-[12px] font-medium text-slate-500">Photo · {photo.credit.split(' · ').slice(-1)[0]}</span>}</span></div> })()}
      <div className="mt-3 space-y-2">{activePlaces.map(place => { const fallback = mapThumbnail(place.lat, place.lng), photo = photos[place.id] ?? fallback, info = walkInfo[place.id]; return <div key={place.id} className="ceramic-card flex items-center gap-2.5 rounded-[16px] p-2.5">
        <button type="button" onClick={() => onSelectPlace(place)} className="flex min-w-0 flex-1 items-center gap-2.5 text-left"><span className="block h-[58px] w-[58px] shrink-0 overflow-hidden rounded-[13px]"><PhotoTile photo={photo} fallback={fallback} alt={place.name} className="h-full w-full"/></span><span className="min-w-0 flex-1"><span className="block truncate text-[14px] font-extrabold text-ink" title={place.name}>{place.name}</span><span className="mt-0.5 block truncate text-[12px] font-medium text-slate-500">{placeType(place)}</span><span className={`mt-1 block truncate text-[12px] font-semibold tabular-nums ${info ? 'text-emerald-700' : walkPending ? 'text-slate-500' : 'text-amber-700'}`}>{walkLabel(place, info, walkPending)}</span></span></button>
        <button type="button" onClick={() => onCalmWalkHere(place)} className="shrink-0 rounded-full bg-emerald-700 px-3 py-2 text-[12px] font-bold text-white shadow-sm hover:bg-emerald-800 active:scale-[.97]">Daily Walk Here →</button>
      </div> })}</div>
      <p className="mt-3 text-center text-[12px] leading-snug text-slate-500">Tap a place to open its detail card. Walking times are live OSRM routes; photos are real Wikimedia images or an OpenStreetMap street preview.</p>
    </>}
  </section>
}
