import { Check } from 'lucide-react'

const STEPS = ['Productos', 'Cobro', 'Comprobante']

export default function Stepper({ current }) {
  return (
    <div className="flex gap-1 sm:gap-2">
      {STEPS.map((label, i) => (
        <div key={label} className={`flex min-w-0 flex-1 items-center justify-center gap-1 rounded-lg px-1 py-2 text-[10px] font-semibold sm:gap-2 sm:px-2 sm:text-xs ${i === current ? 'bg-[#e8f0ff] text-primary-dark' : 'text-muted'}`}>
          <b className={`grid h-6 w-6 shrink-0 place-items-center rounded-full text-[10px] ${i < current ? 'bg-[#d9f3e3] text-success' : i === current ? 'bg-primary text-white' : 'bg-line-soft'}`}>{i < current ? <Check size={12} aria-hidden="true" /> : i + 1}</b>
          <span className="truncate">{label}</span>
        </div>
      ))}
    </div>
  )
}
