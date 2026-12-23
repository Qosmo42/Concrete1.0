import { Sparkles, X } from 'lucide-react'

export default function WelcomeStrip({ onClose }: { onClose: () => void }) {
  return <div role="status" className="ceramic ceramic-pill absolute bottom-20 left-1/2 z-30 flex max-w-[min(920px,calc(100vw-2rem))] -translate-x-1/2 items-center gap-2.5 rounded-full border border-white/80 bg-white/95 py-2.5 pr-2 pl-4 text-xs text-slate-600 shadow-[0_14px_44px_rgba(15,23,42,.16)]">
    <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-emerald-100 text-emerald-700"><Sparkles size={13}/></span>
    <p className="min-w-0 truncate leading-snug"><span className="font-bold text-ink">Know the street before you sign the lease</span> <span className="mx-1.5 text-slate-300">·</span> <span className="font-bold text-ink">Rent</span> with real price pins <span className="mx-1.5 text-slate-300">·</span> Balance <span className="font-bold text-ink">Commutes</span> <span className="mx-1.5 text-slate-300">·</span> Test <span className="font-bold text-ink">Daily Walks</span></p>
    <button type="button" onClick={onClose} aria-label="Dismiss welcome" className="ml-auto grid h-7 w-7 shrink-0 place-items-center rounded-full text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"><X size={14}/></button>
  </div>
}
