import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import type { Fact } from '../types';
import { CATEGORIES, categoryLabel } from '../lib/categories';
import { countdown } from '../lib/dates';
import { isEmpty, pct } from '../lib/format';
import { isDue, masteryScore } from '../lib/sm2';
import { useStore } from '../lib/store';

/** Sequential single-hue ramp (Duke blue), light→dark on dark surface = low→high mastery. */
const RAMP = ['#16264f', '#1c3a7a', '#2552a8', '#3a6fd0', '#6694e6', '#a7c3f5'];
function rampColor(v: number) {
  return RAMP[Math.min(RAMP.length - 1, Math.floor(v * (RAMP.length - 1) + 0.0001))];
}

export default function Dashboard() {
  const { ds, cards, srs, results } = useStore();
  const cd = countdown();

  const stats = useMemo(() => {
    const now = Date.now();
    const seen = cards.filter((c) => srs[c.id]?.last).length;
    const mastered = cards.filter((c) => masteryScore(srs[c.id]) >= 1).length;
    const due = cards.filter((c) => srs[c.id]?.last && isDue(srs[c.id], now)).length;
    let facts = 0, filled = 0, verified = 0;
    for (const p of ds.players) for (const cat of CATEGORIES) for (const f of Object.values(p.categories[cat.key] as unknown as Record<string, Fact>)) {
      facts++;
      if (!isEmpty(f.value)) { filled++; if (!f.needsVerification) verified++; }
    }
    return { seen, mastered, due, facts, filled, verified };
  }, [cards, srs, ds]);

  // heatmap: player × category → avg mastery
  const grid = useMemo(() => {
    const m = new Map<string, { sum: number; n: number }>();
    for (const c of cards) {
      if (!c.playerId) continue;
      const k = `${c.playerId}|${c.category}`;
      const b = m.get(k) ?? { sum: 0, n: 0 };
      b.sum += masteryScore(srs[c.id]); b.n++;
      m.set(k, b);
    }
    return m;
  }, [cards, srs]);

  const catBars = useMemo(() => {
    const m = new Map<string, { sum: number; n: number }>();
    for (const c of cards) {
      const b = m.get(c.category) ?? { sum: 0, n: 0 };
      b.sum += masteryScore(srs[c.id]); b.n++;
      m.set(c.category, b);
    }
    return [...m].sort((a, b) => a[1].sum / a[1].n - b[1].sum / b[1].n);
  }, [cards, srs]);

  const overall = cards.length ? Math.round((cards.reduce((s, c) => s + masteryScore(srs[c.id]), 0) / cards.length) * 100) : 0;

  return (
    <div className="space-y-6">
      <section className="overflow-hidden rounded-2xl border border-blue-400/20 bg-gradient-to-br from-duke-royal to-duke-deep p-6">
        <div className="text-xs font-bold uppercase tracking-[0.2em] text-blue-200">2026–27 Duke Men's Basketball Tenting Test</div>
        <div className="mt-1 flex flex-wrap items-end justify-between gap-4">
          <div>
            <div className="text-5xl font-black text-white">{cd.past ? 'Test day!' : `${cd.days} days ${cd.hours} hrs`}</div>
            <div className="text-blue-100">until Wednesday, Jan 6, 2027 · 9:00 PM — scope: through Jan 5 at Syracuse</div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link to="/flashcards" className="btn-primary">Study due cards</Link>
            <Link to="/test" className="btn-ghost border-white/30">Take a mock test</Link>
          </div>
        </div>
      </section>

      <section className="grid grid-cols-2 gap-3 md:grid-cols-5">
        {[
          ['Overall mastery', `${overall}%`, `${stats.mastered} of ${cards.length} cards mastered`],
          ['Cards studied', stats.seen, `${cards.length - stats.seen} never seen`],
          ['Due now', stats.due, 'reviews waiting'],
          ['Facts filled', `${pct(stats.filled, stats.facts)}%`, `${stats.facts - stats.filled} blank fields`],
          ['Facts verified', `${pct(stats.verified, stats.facts)}%`, `${stats.filled - stats.verified} flagged ⚠`],
        ].map(([l, v, s]) => (
          <div key={String(l)} className="card">
            <div className="text-xs uppercase tracking-wide text-slate-400">{l}</div>
            <div className="text-3xl font-bold text-white">{v}</div>
            <div className="text-xs text-slate-400">{s}</div>
          </div>
        ))}
      </section>

      <section className="card">
        <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 className="h2">Mastery heatmap</h2>
            <p className="muted">15 players × 18 categories. Click a cell to drill those cards. Hatched = no facts yet (fill them in!).</p>
          </div>
          <div className="flex items-center gap-2 text-xs text-slate-400">
            <span>0%</span>
            {RAMP.map((c) => <span key={c} className="h-3 w-6 rounded-sm" style={{ background: c }} />)}
            <span>100%</span>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="border-separate" style={{ borderSpacing: 2 }}>
            <thead>
              <tr>
                <th />
                {CATEGORIES.map((c) => (
                  <th key={c.key} className="h-28 w-8 align-bottom" title={c.label}>
                    <div className="mx-auto w-4 whitespace-nowrap text-[11px] font-medium text-slate-400 [writing-mode:vertical-rl] rotate-180">{c.n}. {c.short}</div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {ds.players.map((p) => (
                <tr key={p.id}>
                  <td className="whitespace-nowrap pr-3 text-sm">
                    <Link to={`/players/${p.id}`} className="hover:text-blue-300"><span className="inline-block w-7 text-right font-mono text-slate-400">{String(p.categories.basic.jersey.value)}</span> {p.name}</Link>
                  </td>
                  {CATEGORIES.map((c) => {
                    const b = grid.get(`${p.id}|${c.key}`);
                    const v = b ? b.sum / b.n : 0;
                    return (
                      <td key={c.key} className="p-0">
                        <Link to={`/flashcards?player=${p.id}&cat=${c.key}`}
                          title={`${p.name} · ${c.label}: ${b ? `${Math.round(v * 100)}% mastered (${b.n} cards)` : 'no facts yet'}`}
                          className="block h-7 w-8 rounded-[3px] ring-white/60 hover:ring-2"
                          style={b ? { background: rampColor(v) } : { background: 'repeating-linear-gradient(45deg,#ffffff0d 0 3px,transparent 3px 6px)', border: '1px solid #ffffff14' }} />
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="grid gap-6 lg:grid-cols-2">
        <div className="card">
          <h2 className="h2 mb-3">Weakest categories first</h2>
          <div className="space-y-2">
            {catBars.map(([k, b]) => {
              const v = Math.round((b.sum / b.n) * 100);
              return (
                <Link key={k} to={`/flashcards?cat=${k}`} className="grid grid-cols-[minmax(0,170px)_1fr_80px] items-center gap-3 text-sm hover:text-blue-200">
                  <span className="truncate">{categoryLabel(k)}</span>
                  <div className="h-2 overflow-hidden rounded bg-white/10"><div className="h-full rounded bg-blue-400" style={{ width: `${v}%` }} /></div>
                  <span className="text-right font-mono text-xs text-slate-300">{v}% · {b.n}</span>
                </Link>
              );
            })}
          </div>
        </div>
        <div className="card">
          <h2 className="h2 mb-3">Recent tests & drills</h2>
          {results.length === 0 ? <p className="muted">No attempts yet. <Link className="text-blue-300 underline" to="/test">Take a mock test →</Link></p> : (
            <ul className="divide-y divide-white/5">
              {results.slice(0, 10).map((r) => (
                <li key={r.at} className="flex items-center justify-between py-2 text-sm">
                  <span>{r.mode}<span className="ml-2 text-xs text-slate-500">{new Date(r.at).toLocaleString()}</span></span>
                  <span className="font-mono font-semibold">{r.correct}/{r.total} · {pct(r.correct, r.total)}%</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>
    </div>
  );
}
