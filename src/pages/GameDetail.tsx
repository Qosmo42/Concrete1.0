import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import type { BoxLine, Game, Player } from '../types';
import { fmtDate } from '../lib/format';
import { isFuzzyMatch } from '../lib/fuzzy';
import { scoreLine, vsLabel } from '../lib/generate';
import { useStore } from '../lib/store';

const FIELDS: { key: keyof Game; label: string; type?: 'number' }[] = [
  { key: 'result', label: 'Result (W/L)' }, { key: 'dukeScore', label: 'Duke score', type: 'number' }, { key: 'oppScore', label: 'Opponent score', type: 'number' },
  { key: 'halftime', label: 'Halftime score' }, { key: 'recordAfter', label: 'Record after' }, { key: 'opponentRank', label: 'Opponent AP rank', type: 'number' }, { key: 'dukeRank', label: 'Duke AP rank', type: 'number' },
  { key: 'event', label: 'Event / tournament' }, { key: 'arena', label: 'Arena' }, { key: 'city', label: 'City' }, { key: 'tv', label: 'TV network' },
  { key: 'attendance', label: 'Attendance', type: 'number' },
];

/** Accepts lines like: "Ngongba, 27, 18, 7, 3, 1, 2, 2, 7-10, 0-1, 4-6" (name, MIN, PTS, REB, AST, STL, BLK, TO, FG, 3P, FT) — tabs or commas. */
function parseBox(text: string, players: Player[]): { lines: BoxLine[]; unknown: string[] } {
  const lines: BoxLine[] = [];
  const unknown: string[] = [];
  for (const raw of text.split('\n')) {
    const cells = raw.split(/\t|,/).map((c) => c.trim()).filter((c) => c !== '');
    if (cells.length < 4 || /^(player|name|team|totals?)$/i.test(cells[0])) continue;
    const name = cells[0].replace(/^\d+\s+/, '');
    const p = players.find((x) => isFuzzyMatch(name, x.name, x.aliases));
    if (!p) { unknown.push(name); continue; }
    const n = (i: number) => (cells[i] !== undefined && /^-?\d+$/.test(cells[i]) ? Number(cells[i]) : undefined);
    lines.push({ playerId: p.id, min: n(1), pts: n(2) ?? 0, reb: n(3) ?? 0, ast: n(4) ?? 0, stl: n(5), blk: n(6), to: n(7), fg: cells[8], three: cells[9], ft: cells[10] });
  }
  return { lines, unknown };
}

export default function GameDetail() {
  const { id } = useParams();
  const { ds, update } = useStore();
  const g = ds.games.find((x) => x.id === id);
  const [edit, setEdit] = useState(false);
  const [box, setBox] = useState('');
  const [msg, setMsg] = useState('');
  if (!g) return <div className="card">Game not found.</div>;
  const set = (fn: (x: Game) => void) => update((d) => fn(d.games.find((x) => x.id === g.id)!));
  const pname = (pid: string) => ds.players.find((p) => p.id === pid)?.name ?? pid;

  return (
    <div className="space-y-5">
      <Link to="/games" className="text-sm text-blue-300">← Game log</Link>
      <div className="card flex flex-wrap items-center justify-between gap-4 p-6">
        <div>
          <div className="text-xs uppercase tracking-wide text-blue-300">{fmtDate(g.date, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })} · {g.type}</div>
          <h1 className="h1">Duke {vsLabel(g)}</h1>
          <div className="text-slate-300">{g.event && <span className="font-semibold text-blue-200">{g.event} · </span>}{g.arena}, {g.city}{g.tv && ` · ${g.tv}`}</div>
        </div>
        <div className={`text-4xl font-black ${g.result === 'W' ? 'text-emerald-300' : g.result === 'L' ? 'text-rose-300' : 'text-slate-500'}`}>{scoreLine(g) ?? 'Upcoming'}</div>
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <section className="card">
          <div className="mb-2 flex items-center justify-between"><h2 className="h2">Game facts</h2><button className="btn-ghost text-xs" onClick={() => setEdit(!edit)}>{edit ? 'Done' : 'Edit'}</button></div>
          <dl className="divide-y divide-white/5 text-sm">
            {FIELDS.map((f) => (
              <div key={f.key} className="grid grid-cols-[150px_1fr] items-center gap-2 py-1.5">
                <dt className="text-slate-400">{f.label}</dt>
                <dd>{edit ? (
                  <input className="input py-1" defaultValue={g[f.key] == null ? '' : String(g[f.key])}
                    onBlur={(e) => { const v = e.target.value.trim(); set((x) => { (x as unknown as Record<string, unknown>)[f.key] = v === '' ? null : f.type === 'number' ? Number(v) : v; x.unverified = x.unverified.filter((u) => u !== f.key); }); }} />
                ) : (
                  <span>{g[f.key] == null ? <span className="italic text-slate-500">—</span> : String(g[f.key])} {g.unverified.includes(f.key as string) && <span className="warn">⚠ verify</span>}</span>
                )}</dd>
              </div>
            ))}
            {(['points', 'rebounds', 'assists'] as const).map((k) => (
              <div key={k} className="grid grid-cols-[150px_1fr] items-center gap-2 py-1.5">
                <dt className="capitalize text-slate-400">Leader — {k}</dt>
                <dd>{edit ? <input className="input py-1" defaultValue={g.leaders?.[k] ?? ''} placeholder="Name (12)" onBlur={(e) => set((x) => { x.leaders = { points: '', rebounds: '', assists: '', ...x.leaders, [k]: e.target.value.trim() }; })} /> : g.leaders?.[k] ?? '—'}</dd>
              </div>
            ))}
          </dl>
          <div className="mt-3">
            <div className="text-xs font-semibold uppercase tracking-wide text-slate-400">Notes, streaks & runs</div>
            {edit ? (
              <textarea className="input mt-1 min-h-[90px]" defaultValue={g.notes.join('\n')} onBlur={(e) => set((x) => { x.notes = e.target.value.split('\n').map((s) => s.trim()).filter(Boolean); })} placeholder="One note per line — e.g. 14–0 run to open the 2nd half" />
            ) : (
              <ul className="mt-1 list-disc space-y-1 pl-5 text-sm">{g.notes.map((n) => <li key={n}>{n}</li>)}{!g.notes.length && <li className="list-none text-slate-500">None yet</li>}</ul>
            )}
          </div>
          {g.source && <p className="mt-3 text-xs text-slate-500">Source: {g.source}</p>}
        </section>

        <section className="card">
          <h2 className="h2 mb-2">Box score</h2>
          {g.boxScore.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="text-left text-xs uppercase text-slate-400"><tr><th>Player</th><th>MIN</th><th>PTS</th><th>REB</th><th>AST</th><th>STL</th><th>BLK</th><th>FG</th><th>3P</th></tr></thead>
                <tbody>{[...g.boxScore].sort((a, b) => b.pts - a.pts).map((l) => (
                  <tr key={l.playerId} className="border-t border-white/5 font-mono"><td className="py-1 font-sans">{l.started && <span title="Starter" className="mr-1 text-blue-300">★</span>}<Link className="hover:text-blue-300" to={`/players/${l.playerId}?cat=gameLog`}>{pname(l.playerId)}</Link></td><td>{l.min ?? ''}</td><td className="font-bold">{l.pts}</td><td>{l.reb}</td><td>{l.ast}</td><td>{l.stl ?? ''}</td><td>{l.blk ?? ''}</td><td>{l.fg ?? ''}</td><td>{l.three ?? ''}</td></tr>
                ))}</tbody>
              </table>
            </div>
          ) : <p className="muted">No box score yet.</p>}
          <div className="mt-4 space-y-2">
            <div className="text-xs font-semibold uppercase tracking-wide text-slate-400">Paste box score (from GoDuke / ESPN / Sports Reference)</div>
            <p className="text-xs text-slate-500">One player per line, comma- or tab-separated: <code>Name, MIN, PTS, REB, AST, STL, BLK, TO, FG, 3P, FT</code>. Names are fuzzy-matched.</p>
            <textarea className="input min-h-[120px] font-mono text-xs" value={box} onChange={(e) => setBox(e.target.value)} placeholder={'Ngongba, 27, 18, 7, 3, 1, 2, 2, 7-10, 0-1, 4-6\nBoozer, 30, 25, 6, 7, 2, 0, 1, 9-14, 2-3, 5-5'} />
            <button className="btn-blue" onClick={() => {
              const { lines, unknown } = parseBox(box, ds.players);
              if (!lines.length) { setMsg('Nothing parsed — check the format.'); return; }
              set((x) => { x.boxScore = lines; x.unverified = x.unverified.filter((u) => u !== 'boxScore'); });
              setMsg(`Imported ${lines.length} lines.${unknown.length ? ` Unmatched: ${unknown.join(', ')}` : ''}`);
              setBox('');
            }}>Import box score</button>
            {msg && <p className="text-sm text-blue-200">{msg}</p>}
          </div>
        </section>
      </div>
    </div>
  );
}
