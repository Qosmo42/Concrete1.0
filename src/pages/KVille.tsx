import { KVILLE_DATES } from '../lib/dates';
import { fmtDate } from '../lib/format';

export default function KVille() {
  const today = new Date().toISOString().slice(0, 10);
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <h1 className="h1">K-Ville 2026–27 Quick Reference</h1>
      <p className="muted">Key dates from the 2026–27 K-Ville policy as you provided them. Always confirm times and rules with the Head Line Monitors' official policy before acting on them.</p>
      <ol className="relative space-y-3 border-l-2 border-blue-400/40 pl-6">
        {KVILLE_DATES.map((d) => {
          const past = d.date < today;
          return (
            <li key={d.label} className={`card relative ${past ? 'opacity-50' : ''}`}>
              <span className={`absolute -left-[33px] top-5 h-3.5 w-3.5 rounded-full border-2 border-duke-ink ${d.date === '2027-01-06' ? 'bg-white' : 'bg-blue-400'}`} />
              <div className="text-xs font-semibold uppercase tracking-wide text-blue-300">{fmtDate(d.date, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })}</div>
              <div className="text-lg font-bold text-white">{d.label}</div>
              <div className="text-sm text-slate-300">{d.detail}</div>
            </li>
          );
        })}
      </ol>
      <div className="card text-sm">
        <h2 className="h2 mb-1">Test scope reminder</h2>
        <p>Trivia covers <b>only</b> the 2026–27 Duke Men's Basketball team and season: current players, coaching staff, preseason / exhibitions, and games through <b>Jan 5, 2027 at Syracuse</b>. The Black Tent ordering trivia follows the same scope.</p>
      </div>
    </div>
  );
}
