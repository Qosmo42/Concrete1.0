import { Loader2, PanelLeftClose, Search } from 'lucide-react'
import type { Mode } from '../appTypes'
import Wordmark from './Wordmark'
import ModeSwitcher from './ModeSwitcher'

type Props = { query: string; setQuery: (value: string) => void; suggestions: { id: string; label: string; lat: number; lng: number }[]; searching: boolean; onSearch: () => void; onPick: (place: { id: string; label: string; lat: number; lng: number }) => void; mode: Mode; onModeSelect: (mode: Mode) => void; onCollapse: () => void }
export default function TopBar({ query, setQuery, suggestions, searching, onSearch, onPick, mode, onModeSelect, onCollapse }: Props) {
  return <div className="shrink-0 border-b border-slate-900/[0.07] bg-white px-4 pt-3.5 pb-3">
    <div className="flex items-center justify-between"><Wordmark className="text-[25px]"/><button type="button" onClick={onCollapse} aria-label="Collapse panel" className="grid h-8 w-8 place-items-center rounded-full bg-slate-100 text-slate-600 transition-colors duration-200 hover:bg-slate-200 hover:text-ink"><PanelLeftClose size={16}/></button></div>
    <div className="relative mt-3"><div className="flex h-11 items-center gap-2.5 rounded-[14px] border border-slate-200 bg-slate-50 px-3.5 transition-colors duration-200 focus-within:border-emerald-500 focus-within:bg-white focus-within:ring-2 focus-within:ring-emerald-600/20">{searching ? <Loader2 size={16} className="shrink-0 animate-spin text-emerald-700"/> : <Search size={16} className="shrink-0 text-slate-500"/>}<input aria-label="Search any place or address" value={query} onChange={event => setQuery(event.target.value)} onKeyDown={event => { if (event.key === 'Enter') onSearch(); if (event.key === 'Escape') setQuery('') }} placeholder="Search any place or address…" className="h-full min-w-0 flex-1 bg-transparent text-[14px] text-ink outline-none placeholder:text-slate-500 focus-visible:outline-none"/>{query && <button type="button" onClick={onSearch} className="rounded-full bg-ink px-3 py-1.5 text-[12px] font-bold text-white hover:bg-slate-800">Go</button>}</div>
      {suggestions.length > 0 && <div className="ceramic absolute top-[52px] left-0 z-50 w-full overflow-hidden rounded-[16px] py-1">{suggestions.map(place => <button type="button" key={place.id} onClick={() => onPick(place)} className="block w-full border-b border-slate-100 px-3.5 py-2.5 text-left text-[13px] leading-snug text-slate-700 last:border-0 hover:bg-emerald-50"><span className="line-clamp-2">{place.label}</span></button>)}</div>}
    </div>
    <div className="mt-3"><ModeSwitcher mode={mode} onSelect={onModeSelect}/></div>
  </div>
}
