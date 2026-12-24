import { useEffect } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import type { Fact } from '../types';
import FactRow from '../components/FactRow';
import { CATEGORIES } from '../lib/categories';
import { fmtDate, isEmpty } from '../lib/format';
import { vsLabel, scoreLine } from '../lib/generate';
import { useStore } from '../lib/store';

export default function PlayerDetail() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const { ds, update } = useStore();
  const p = ds.players.find((x) => x.id === id);
  const focus = params.get('cat');
  useEffect(() => { if (focus) document.getElementById(`cat-${focus}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }, [focus]);
  if (!p) return <div className="card">Player not found.</div>;

  const games = ds.games.filter((g) => g.result);
  const lines = games.map((g) => ({ g, line: g.boxScore.find((l) => l.playerId === p.id), led: g.leaders && Object.entries(g.leaders).filter(([, v]) => v.startsWith(p.name)).map(([k, v]) => `${k}: ${v.match(/\((\d+)\)/)?.[1] ?? ''}`) }));

  const missing = CATEGORIES.reduce((n, c) => n + Object.values(p.categories[c.key] as unknown as Record<string, Fact>).filter((f) => isEmpty(f.value)).length, 0);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-4">
        <div className="flex h-20 w-20 items-center justify-center rounded-2xl bg-duke-royal text-4xl font-black">{String(p.categories.basic.jersey.value)}</div>
        <div>
          <h1 className="h1">{p.name}</h1>
          <div className="text-slate-300">{String(p.categories.basic.position.value)} · {String(p.categories.basic.classYear.value)} · {String(p.categories.basic.hometown.value)}</div>
          <div className="text-xs text-slate-400">{missing} blank fields — click Edit on any row to fill in</div>
        </div>
        <div className="ml-auto flex gap-2"><Link className="btn-ghost" to={`/typed?who=player:${p.id}`}>⌨️ Typed quiz</Link><Link className="btn-blue" to={`/flashcards?player=${p.id}`}>Study {p.name.split(' ')[0]}</Link></div>
      </div>
      <nav className="sticky top-[61px] z-10 -mx-1 flex gap-1 overflow-x-auto bg-duke-ink/90 px-1 py-2 backdrop-blur">
        {CATEGORIES.map((c) => <a key={c.key} href={`#/players/${p.id}?cat=${c.key}`} className={focus === c.key ? 'chip-on whitespace-nowrap' : 'chip-off whitespace-nowrap'}>{c.n}. {c.short}</a>)}
      </nav>
      {CATEGORIES.map((c) => {
        const block = p.categories[c.key] as unknown as Record<string, Fact>;
        return (
          <section key={c.key} id={`cat-${c.key}`} className="card scroll-mt-32">
            <h2 className="h2 mb-1">{c.n}. {c.label} {c.deepCut && <span className="chip-off ml-1 align-middle">deep cut</span>}</h2>
            {c.fields.map((f) => block[f.key] && (
              <FactRow key={f.key} label={f.label} field={f.key} fact={block[f.key]} editable
                onSave={(nf) => update((d) => { (d.players.find((x) => x.id === p.id)!.categories[c.key] as unknown as Record<string, Fact>)[f.key] = nf; })} />
            ))}
            {c.key === 'gameLog' && (
              <div className="mt-3 overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="text-left text-xs uppercase text-slate-400"><tr><th className="py-1">Date</th><th>Opponent</th><th>Result</th><th>Line (MIN/PTS/REB/AST/STL/BLK)</th><th>Team-high</th></tr></thead>
                  <tbody>
                    {lines.map(({ g, line, led }) => (
                      <tr key={g.id} className="border-t border-white/5">
                        <td className="py-1.5 pr-2 whitespace-nowrap">{fmtDate(g.date, { month: 'short', day: 'numeric' })}</td>
                        <td className="pr-2"><Link className="text-blue-300 hover:underline" to={`/games/${g.id}`}>{vsLabel(g)}</Link> {g.type !== 'regular' && <span className="text-xs text-slate-500">({g.type})</span>}</td>
                        <td className="pr-2 font-mono">{scoreLine(g)}</td>
                        <td className="pr-2 font-mono">{line ? `${line.min ?? '-'} / ${line.pts} / ${line.reb} / ${line.ast} / ${line.stl ?? '-'} / ${line.blk ?? '-'}` : <span className="text-slate-500">no box score yet</span>}</td>
                        <td className="text-xs text-emerald-300">{led?.join(', ')}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <p className="mt-2 text-xs text-slate-500">Paste full box scores on each game's page to fill this table.</p>
              </div>
            )}
          </section>
        );
      })}
    </div>
  );
}
