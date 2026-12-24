import { useState } from 'react';
import { Link } from 'react-router-dom';
import { formatValue } from '../lib/format';
import { useStore } from '../lib/store';

export default function Players() {
  const { ds } = useStore();
  const [filter, setFilter] = useState<'all' | 'transfers' | 'freshmen' | 'returners'>('all');
  const list = ds.players.filter((p) => filter === 'all' || (filter === 'transfers' ? p.transfer : filter === 'freshmen' ? p.freshman : !p.transfer && !p.freshman));
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="h1">2026–27 Roster</h1>
        <div className="flex gap-1.5">
          {(['all', 'returners', 'transfers', 'freshmen'] as const).map((k) => <button key={k} className={filter === k ? 'chip-on' : 'chip-off'} onClick={() => setFilter(k)}>{k[0].toUpperCase() + k.slice(1)}</button>)}
        </div>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {list.map((p) => {
          const b = p.categories.basic;
          const s = p.categories.seasonStats;
          const prev = p.categories.preDuke.previousColleges.value ?? p.categories.preDuke.proClub.value ?? p.categories.highSchool.schools.value;
          return (
            <Link key={p.id} to={`/players/${p.id}`} className="card group flex gap-4 transition hover:border-blue-300/50">
              <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-xl bg-duke-royal text-3xl font-black text-white">{String(b.jersey.value)}</div>
              <div className="min-w-0">
                <div className="font-bold text-white group-hover:text-blue-200">{p.name}</div>
                <div className="text-sm text-slate-300">{formatValue(b.position.value)} · {formatValue(b.classYear.value)} · {formatValue(b.height.value)}</div>
                <div className="truncate text-xs text-slate-400">{formatValue(b.hometown.value)} · {formatValue(prev)}</div>
                <div className="mt-1 flex flex-wrap gap-1">
                  {p.transfer && <span className="chip border-violet-400/40 text-violet-200">Transfer</span>}
                  {p.freshman && <span className="chip border-sky-400/40 text-sky-200">Freshman</span>}
                  {Number(s.gp.value) > 0 && <span className="chip-off">{formatValue(s.ppg.value)} ppg · {formatValue(s.rpg.value)} rpg · {formatValue(s.apg.value)} apg</span>}
                </div>
              </div>
            </Link>
          );
        })}
      </div>
    </div>
  );
}
