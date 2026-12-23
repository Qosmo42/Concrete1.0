import type { Mode } from '../appTypes'
const MODES: { key: Mode; label: string }[] = [{ key: 'scout', label: 'Rent' }, { key: 'fair', label: 'Commute' }, { key: 'calm', label: 'Walk' }]
export default function ModeSwitcher({ mode, onSelect }: { mode: Mode; onSelect: (mode: Mode) => void }) {
  return <nav aria-label="Switch stoop mode" className="flex w-full items-center gap-1 rounded-[14px] bg-slate-100 p-1">{MODES.map(item => { const active = mode === item.key; return <button type="button" key={item.key} onClick={() => onSelect(item.key)} aria-label={`Go to ${item.label}`} aria-current={active ? 'page' : undefined} aria-pressed={active} className={`flex-1 whitespace-nowrap rounded-[11px] px-2 py-2 text-center text-[13px] font-bold transition-colors duration-200 ${active ? 'bg-white text-ink shadow-sm ring-1 ring-slate-900/[0.05]' : 'text-slate-600 hover:text-ink'}`}>{item.label}</button> })}</nav>
}
