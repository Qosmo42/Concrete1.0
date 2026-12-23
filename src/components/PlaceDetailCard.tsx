import { useEffect, useState } from 'react'
import { ArrowLeft, Bookmark, Footprints, Loader2, MapPin, Wind } from 'lucide-react'
import type { HomeLocation } from '../services/accounts'
import type { AirQuality, POI } from '../services/types'
import type { PlacePhoto } from '../services/photos'
import { mapThumbnail } from '../services/photos'
import { fetchRoutes } from '../services/osrm'
import { fetchAir } from '../services/openMeteo'
import { PhotoTile, placeType } from './HomePanel'
import { toneClass } from '../format'

const SAVED_KEY = 'stoop_saved_places_v1'
type SavedPoi = { id: string; name: string; category: string; lat: number; lng: number }
function loadSaved(): SavedPoi[] { try { const raw = localStorage.getItem(SAVED_KEY); const parsed = raw ? JSON.parse(raw) : []; return Array.isArray(parsed) ? parsed : [] } catch { return [] } }
type Props = { poi: POI; home: HomeLocation; photos: Record<string, PlacePhoto>; onBack: () => void; onCalmWalkHere: (poi: POI) => void }
export default function PlaceDetailCard({ poi, home, photos, onBack, onCalmWalkHere }: Props) {
  const [walk, setWalk] = useState<{ distanceM: number; durationS: number } | null>(null), [walkState, setWalkState] = useState<'loading' | 'live' | 'unavailable'>('loading')
  const [air, setAir] = useState<AirQuality | null>(null), [airState, setAirState] = useState<'loading' | 'live' | 'unavailable'>('loading')
  const [saved, setSaved] = useState(() => loadSaved().some(item => item.id === poi.id))
  useEffect(() => {
    const controller = new AbortController(); setWalk(null); setWalkState('loading'); setAir(null); setAirState('loading'); setSaved(loadSaved().some(item => item.id === poi.id))
    fetchRoutes(home, poi, 'walk', controller.signal).then(routes => { if (controller.signal.aborted) return; if (routes[0]) { setWalk({ distanceM: routes[0].distanceM, durationS: routes[0].durationS }); setWalkState('live') } else setWalkState('unavailable') }).catch(() => { if (!controller.signal.aborted) setWalkState('unavailable') })
    fetchAir(poi, controller.signal).then(result => { if (!controller.signal.aborted) { setAir(result); setAirState('live') } }).catch(() => { if (!controller.signal.aborted) setAirState('unavailable') })
    return () => controller.abort()
  }, [poi.id, home.id]) // eslint-disable-line react-hooks/exhaustive-deps
  const toggleSave = () => {
    const current = loadSaved(), exists = current.some(item => item.id === poi.id), next = exists ? current.filter(item => item.id !== poi.id) : [...current, { id: poi.id, name: poi.name, category: poi.category, lat: poi.lat, lng: poi.lng }].slice(-24)
    try { localStorage.setItem(SAVED_KEY, JSON.stringify(next)) } catch { /* private mode */ }
    setSaved(!exists)
  }
  const fallback = mapThumbnail(poi.lat, poi.lng), photo = photos[poi.id] ?? fallback
  const aqi = air?.aqi ?? null, aqiKey = aqi == null ? 'slate' : aqi <= 50 ? 'emerald' : aqi <= 100 ? 'amber' : 'crimson'
  const distance = walk ? walk.distanceM < 1000 ? `${Math.max(10, Math.round(walk.distanceM / 10) * 10)} m` : `${(walk.distanceM / 1000).toFixed(1)} km` : null
  return <div className="animate-fade-up pb-2">
    <button type="button" onClick={onBack} className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-3 py-2 text-[12px] font-bold text-slate-700 hover:bg-slate-200"><ArrowLeft size={14}/>Back</button>
    <div className="mt-3 overflow-hidden rounded-[20px] border border-slate-900/[0.07] bg-slate-100"><div className="h-[176px] w-full"><PhotoTile photo={photo} fallback={fallback} alt={poi.name} className="h-full w-full"/></div></div>
    <div className="mt-4 flex items-center gap-2 text-[12px] font-extrabold uppercase tracking-[0.1em] text-emerald-700"><MapPin size={13}/>{placeType(poi)}</div>
    <h2 className="mt-1 text-[24px] font-extrabold leading-tight tracking-[-0.035em] text-ink">{poi.name}</h2>
    {photo.kind === 'photo' && <div className="mt-1.5 text-[12px] font-medium text-slate-500">Photo · {photo.credit} · <a href={photo.pageUrl ?? photo.url} target="_blank" rel="noreferrer" className="underline decoration-slate-300 underline-offset-2 hover:text-ink">source</a></div>}
    {photo.kind === 'map' && <div className="mt-1.5 text-[12px] font-medium text-slate-500">Street preview · {photo.attribution}</div>}
    <div className="mt-4 grid grid-cols-2 gap-2.5">
      <div className="ceramic-card rounded-[16px] p-3"><div className="flex items-center gap-1.5 text-[12px] font-bold text-slate-500"><Footprints size={14} className="text-emerald-700"/>From your home</div>{walkState === 'loading' ? <div className="mt-1.5 flex items-center gap-1.5 text-[13px] font-semibold text-slate-500"><Loader2 size={13} className="animate-spin"/>Routing…</div> : walk ? <><div className="mt-1 text-[16px] font-extrabold text-ink tabular-nums">{distance} walk</div><div className="mt-0.5 text-[12px] font-semibold text-emerald-700 tabular-nums">{Math.max(1, Math.round(walk.durationS / 60))} min · live OSRM</div></> : <div className="mt-1.5 text-[12px] text-amber-700">Walking route unavailable · {poi.distanceM ?? '—'}m away</div>}</div>
      <div className={`rounded-[16px] p-3 ring-1 ring-inset ${toneClass[aqiKey].bg} ${toneClass[aqiKey].border}`}><div className={`flex items-center gap-1.5 text-[12px] font-bold ${toneClass[aqiKey].text}`}><Wind size={14}/>Nearby live AQI</div>{airState === 'loading' ? <div className={`mt-1.5 flex items-center gap-1.5 text-[13px] font-semibold ${toneClass[aqiKey].text}`}><Loader2 size={13} className="animate-spin"/>Checking…</div> : air ? <><div className={`mt-1 text-[16px] font-extrabold tabular-nums ${toneClass[aqiKey].text}`}>US AQI {air.aqi}</div><div className={`mt-0.5 text-[12px] font-medium ${toneClass[aqiKey].text}`}>PM2.5 {air.pm25} µg/m³ · Open-Meteo</div></> : <div className="mt-1.5 text-[12px] text-slate-500">Air feed unavailable</div>}</div>
    </div>
    <div className="mt-4 flex gap-2"><button type="button" onClick={() => onCalmWalkHere(poi)} className="flex flex-1 items-center justify-center gap-1.5 rounded-[14px] bg-emerald-700 px-3 py-3 text-[13px] font-bold text-white shadow-sm hover:bg-emerald-800">Daily Walk Here →</button><button type="button" onClick={toggleSave} aria-pressed={saved} className={`flex items-center justify-center gap-1.5 rounded-[14px] px-4 py-3 text-[13px] font-bold ring-1 ring-inset transition-colors duration-200 ${saved ? 'bg-emerald-50 text-emerald-800 ring-emerald-200' : 'bg-white text-slate-700 ring-slate-200 hover:bg-slate-50'}`}><Bookmark size={15} fill={saved ? 'currentColor' : 'none'}/>{saved ? 'Saved' : 'Save'}</button></div>
  </div>
}
