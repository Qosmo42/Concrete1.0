import { useState } from 'react'
import { Activity } from 'lucide-react'
import type { FeedName, FeedState, FeedStatus } from '../appTypes'

const feeds: { key: FeedName; title: Record<FeedState, string> }[] = [
  { key: 'OSM', title: { live: 'OpenStreetMap via Overpass — live', busy: 'Overpass mirrors busy — affected metric is not scored', idle: 'OpenStreetMap not used in this result' } },
  { key: 'OSRM', title: { live: 'OSRM routing — live', busy: 'OSRM unavailable or loading', idle: 'OSRM not used in this mode' } },
  { key: 'Open-Meteo', title: { live: 'Open-Meteo weather & air quality — live', busy: 'Open-Meteo unavailable or loading', idle: 'Open-Meteo not used in this mode' } },
  { key: 'Wiki', title: { live: 'Wikipedia GeoSearch — live', busy: 'Wikipedia unavailable or loading', idle: 'Wikipedia not used in this mode' } }
]
const dot: Record<FeedState, string> = { live: 'bg-emerald-500', busy: 'bg-amber-400', idle: 'bg-slate-400' }
export default function ProvenancePill({ status }: { status: FeedStatus }) {
  const [open, setOpen] = useState(false)
  const anyBusy = Object.values(status).includes('busy'), anyLive = Object.values(status).includes('live')
  const label = anyBusy ? (anyLive ? 'Partial' : 'Connecting') : anyLive ? 'Live' : 'Idle'
  return <div className="pointer-events-auto absolute right-4 bottom-4 z-30 sm:right-5 sm:bottom-5">
    {open && <div className="ceramic mb-2 rounded-[16px] p-3 text-[12px] font-bold">{feeds.map(feed => <div key={feed.key} title={feed.title[status[feed.key]]} className="flex items-center gap-2 py-1 text-slate-700"><span className={`h-2 w-2 rounded-full ${dot[status[feed.key]]}`}/><span>{feed.key}</span><span className="ml-auto font-medium text-slate-500">{status[feed.key]}</span></div>)}</div>}
    <button type="button" onClick={() => setOpen(v => !v)} aria-expanded={open} aria-label="Live data provenance" className="ceramic ml-auto flex items-center gap-1.5 rounded-full px-3 py-2 text-[12px] font-bold text-slate-700"><Activity size={13} className={anyBusy ? 'animate-pulse text-amber-600' : anyLive ? 'text-emerald-600' : 'text-slate-500'}/>{label}</button>
  </div>
}
