import { Bus, Coffee, Flame, Layers3, Moon, Shield, Sun, Trees, Volume2 } from 'lucide-react'
import type { HeatmapKind } from '../data/usStateIntel'

export type LayerKey = 'cafe' | 'transit' | 'park' | 'noise'
export type LayerState = Record<LayerKey, boolean>
export const HEATMAP_LAYERS: { key: Exclude<HeatmapKind, 'off'>; label: string; short: string; Icon: typeof Coffee }[] = [{ key: 'walkability', label: 'Walkability Heat', short: 'Walk', Icon: Flame }, { key: 'noise', label: 'Noise & Traffic Heat', short: 'Noise', Icon: Volume2 }, { key: 'safety', label: 'Safety Incident Heat', short: 'Safety', Icon: Shield }]
const LAYERS: { key: LayerKey; label: string; Icon: typeof Coffee }[] = [{ key: 'cafe', label: 'Cafés', Icon: Coffee }, { key: 'transit', label: 'Transit', Icon: Bus }, { key: 'park', label: 'Parks', Icon: Trees }, { key: 'noise', label: 'Noise', Icon: Volume2 }]
type Props = { layers: LayerState; onToggleLayer: (key: LayerKey) => void; theme: 'day' | 'night'; onTheme: (theme: 'day' | 'night') => void }
export default function MapControlsPill({ layers, onToggleLayer, theme, onTheme }: Props) {
  return <aside aria-label="Map layers and theme" className="ceramic pointer-events-auto absolute top-[92px] right-4 z-30 w-[304px] rounded-[22px] p-3 sm:right-5">
    <div className="flex items-center justify-between gap-2"><span className="flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-[0.12em] text-slate-500"><Layers3 size={13} className="text-emerald-700"/>Map layers</span><div role="group" aria-label="Map theme" className="flex items-center gap-0.5 rounded-full bg-slate-100 p-0.5">{([{ key: 'day', label: 'Day', Icon: Sun }, { key: 'night', label: 'Night', Icon: Moon }] as const).map(({ key, label, Icon }) => <button type="button" key={key} onClick={() => onTheme(key)} aria-pressed={theme === key} aria-label={`${label} map theme`} className={`flex items-center gap-1 rounded-full px-2.5 py-1.5 text-[9.5px] font-bold transition-colors duration-200 ${theme === key ? 'bg-ink text-white shadow-sm' : 'text-slate-500 hover:text-ink'}`}><Icon size={11}/>{label}</button>)}</div></div>
    <div className="mt-2.5 grid grid-cols-4 gap-1.5">{LAYERS.map(({ key, label, Icon }) => { const active = layers[key]; return <button type="button" key={key} onClick={() => onToggleLayer(key)} aria-pressed={active} aria-label={`Toggle ${label} layer`} className={`flex items-center justify-center gap-1 rounded-xl border py-2 text-[9.5px] font-bold transition duration-200 ${active ? key === 'noise' ? 'border-rose-200 bg-rose-50 text-rose-700' : 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-slate-200 bg-white text-slate-500 hover:bg-slate-50 hover:text-ink'}`}><Icon size={12}/>{label}</button> })}</div>
    <div className="mt-2 text-center text-[8.5px] font-medium text-slate-500">Live OSM pins · {theme === 'night' ? 'Obsidian Night 3D' : 'Daylight 3D'}</div>
  </aside>
}
