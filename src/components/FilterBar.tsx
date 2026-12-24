import { CATEGORIES, EXTRA_CATEGORY_LABELS } from '../lib/categories';
import { GROUPS, type CardFilter } from '../lib/filters';
import { useStore } from '../lib/store';

export default function FilterBar({ f, set, compact }: { f: CardFilter; set: (f: CardFilter) => void; compact?: boolean }) {
  const { ds } = useStore();
  const toggle = (arr: string[], v: string) => (arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v]);
  return (
    <div className="card space-y-3">
      <div>
        <div className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-slate-400">Deck</div>
        <div className="flex flex-wrap gap-1.5">
          {GROUPS.map((g) => <button key={g.key} className={f.group === g.key ? 'chip-on' : 'chip-off'} onClick={() => set({ ...f, group: g.key })}>{g.label}</button>)}
        </div>
      </div>
      {!compact && (
        <>
          <div>
            <div className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-slate-400">Categories {f.categories.length > 0 && <button className="ml-2 normal-case text-blue-300" onClick={() => set({ ...f, categories: [] })}>clear</button>}</div>
            <div className="flex flex-wrap gap-1.5">
              {CATEGORIES.map((c) => <button key={c.key} className={f.categories.includes(c.key) ? 'chip-on' : 'chip-off'} onClick={() => set({ ...f, categories: toggle(f.categories, c.key) })}>{c.n}. {c.short}</button>)}
              {Object.entries(EXTRA_CATEGORY_LABELS).map(([k, l]) => <button key={k} className={f.categories.includes(k) ? 'chip-on' : 'chip-off'} onClick={() => set({ ...f, categories: toggle(f.categories, k) })}>{l}</button>)}
            </div>
          </div>
          <div>
            <div className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-slate-400">Players {f.playerIds.length > 0 && <button className="ml-2 normal-case text-blue-300" onClick={() => set({ ...f, playerIds: [] })}>clear</button>}</div>
            <div className="flex flex-wrap gap-1.5">
              {ds.players.map((p) => <button key={p.id} className={f.playerIds.includes(p.id) ? 'chip-on' : 'chip-off'} onClick={() => set({ ...f, playerIds: toggle(f.playerIds, p.id) })}>#{String(p.categories.basic.jersey.value ?? '')} {p.name.split(' ').slice(-1)[0] === 'II' || p.name.endsWith('Jr.') ? p.name.split(' ').slice(-2).join(' ') : p.name.split(' ').slice(-1)[0]}</button>)}
            </div>
          </div>
        </>
      )}
      <div className="flex flex-wrap gap-4 text-sm">
        <label className="flex items-center gap-2"><input type="checkbox" checked={f.dueOnly} onChange={(e) => set({ ...f, dueOnly: e.target.checked })} /> Due / new only</label>
        <label className="flex items-center gap-2"><input type="checkbox" checked={f.includeUnverified} onChange={(e) => set({ ...f, includeUnverified: e.target.checked })} /> Include ⚠ unverified facts</label>
      </div>
    </div>
  );
}
