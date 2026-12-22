import { ChevronRight } from 'lucide-react'

export default function QuickAction({ icon: Icon, title, sub, onClick }) {
  return (
    <button className="card-pad flex h-full min-h-[44px] w-full min-w-[44px] items-center gap-4 rounded-2xl border border-line bg-white text-left shadow-card transition duration-150 hover:-translate-y-px hover:shadow-[0_6px_20px_rgba(37,99,255,0.12)] md:min-h-0 md:min-w-0" onClick={onClick}>
      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[#e8f0ff] text-primary"><Icon size={16} aria-hidden="true" /></span>
      <div>
        <strong className="block text-xs">{title}</strong>
        <small className="text-muted">{sub}</small>
      </div>
      <ChevronRight size={16} className="ml-auto text-muted" />
    </button>
  )
}
