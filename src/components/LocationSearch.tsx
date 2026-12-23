import { useEffect, useRef, useState } from 'react'
import { Loader2, MapPin, Search, X } from 'lucide-react'
import { searchAddress } from '../services/geocoder'
import type { Place } from '../services/types'

type Props = { placeholder: string; onPick: (place: Place) => void; accent?: 'emerald' | 'slate'; disabled?: boolean; ariaLabel?: string }
export default function LocationSearch({ placeholder, onPick, accent = 'emerald', disabled = false, ariaLabel }: Props) {
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<Place[]>([])
  const [loading, setLoading] = useState(false)
  const [open, setOpen] = useState(false)
  const abortRef = useRef<AbortController | null>(null)
  const wrapRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (query.trim().length < 3) { setResults([]); setLoading(false); return }
    const timer = setTimeout(async () => {
      abortRef.current?.abort(); const controller = new AbortController(); abortRef.current = controller
      setLoading(true)
      try { const found = await searchAddress(query, controller.signal); if (!controller.signal.aborted) { setResults(found); setOpen(true) } }
      catch { if (!controller.signal.aborted) setResults([]) }
      finally { if (!controller.signal.aborted) setLoading(false) }
    }, 420)
    return () => clearTimeout(timer)
  }, [query])

  useEffect(() => {
    const close = (event: MouseEvent) => { if (!wrapRef.current?.contains(event.target as Node)) setOpen(false) }
    document.addEventListener('mousedown', close); return () => document.removeEventListener('mousedown', close)
  }, [])

  const choose = (place: Place) => { onPick(place); setQuery(''); setResults([]); setOpen(false) }
  const ring = accent === 'emerald' ? 'focus-within:border-emerald-400 focus-within:ring-emerald-100' : 'focus-within:border-slate-400 focus-within:ring-slate-200'
  return <div ref={wrapRef} className="relative">
    <div className={`flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50/80 px-3 transition focus-within:bg-white focus-within:ring-2 ${ring}`}>
      {loading ? <Loader2 size={15} className="shrink-0 animate-spin text-emerald-600"/> : <Search size={15} className="shrink-0 text-slate-400"/>}
      <input aria-label={ariaLabel ?? placeholder} disabled={disabled} value={query} onChange={e => setQuery(e.target.value)} onKeyDown={e => { if (e.key === 'Escape') { setOpen(false); setResults([]) } }} onFocus={() => results.length > 0 && setOpen(true)} placeholder={placeholder} className="h-10 min-h-10 min-w-0 flex-1 bg-transparent py-2.5 text-[13px] outline-none placeholder:text-slate-500 focus-visible:outline-none disabled:cursor-not-allowed"/>
      {query && <button type="button" aria-label="Clear search" onClick={() => { setQuery(''); setResults([]) }} className="rounded-full p-1 text-slate-400 hover:bg-slate-100"><X size={12}/></button>}
    </div>
    {open && results.length > 0 && <div className="absolute top-full left-0 z-50 mt-1.5 max-h-64 w-full overflow-y-auto rounded-xl border border-slate-100 bg-white py-1 shadow-2xl">
      {results.map(p => <button type="button" key={p.id} onClick={() => choose(p)} className="flex w-full items-start gap-2 border-b border-slate-50 px-3 py-2.5 text-left text-[11px] leading-snug text-slate-700 transition last:border-0 hover:bg-emerald-50/70"><MapPin size={13} className="mt-0.5 shrink-0 text-emerald-700"/><span className="line-clamp-2">{p.label}</span></button>)}
    </div>}
  </div>
}
