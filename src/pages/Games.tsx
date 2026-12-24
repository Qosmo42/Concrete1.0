import { Link } from 'react-router-dom';
import { fmtDate } from '../lib/format';
import { scoreLine, vsLabel } from '../lib/generate';
import { useStore } from '../lib/store';
import EspnSync from '../components/EspnSync';

export default function Games() {
  const { ds } = useStore();
  const played = ds.games.filter((g) => g.type === 'regular' && g.result);
  const w = played.filter((g) => g.result === 'W').length;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h1 className="h1">2026–27 Game Log</h1>
          <p className="muted">Everything in scope for the test: Countdown to Craziness → Jan 5 at Syracuse. Record: {w}–{played.length - w}.</p>
        </div>
        <EspnSync compact />
      </div>
      <div className="card overflow-x-auto p-0">
        <table className="w-full text-sm">
          <thead className="bg-white/5 text-left text-xs uppercase tracking-wide text-slate-400">
            <tr><th className="px-3 py-2">Date</th><th>Opponent</th><th>Type</th><th>Result</th><th>Event / Venue</th><th>Leaders (P / R / A)</th><th className="pr-3">TV</th></tr>
          </thead>
          <tbody>
            {ds.games.map((g) => (
              <tr key={g.id} className="border-t border-white/5 hover:bg-white/5">
                <td className="whitespace-nowrap px-3 py-2">{fmtDate(g.date, { month: 'short', day: 'numeric' })}</td>
                <td className="whitespace-nowrap"><Link to={`/games/${g.id}`} className="font-medium text-white hover:text-blue-300">{vsLabel(g)}</Link>{g.dukeRank ? <div className="text-[11px] text-slate-500">Duke No. {g.dukeRank}</div> : null}</td>
                <td className="text-xs capitalize text-slate-400">{g.type}</td>
                <td className={`whitespace-nowrap font-mono font-semibold ${g.result === 'W' ? 'text-emerald-300' : g.result === 'L' ? 'text-rose-300' : 'text-slate-500'}`}>{scoreLine(g) ?? 'Upcoming'}{g.recordAfter && <span className="ml-1 text-xs font-normal text-slate-400">({g.recordAfter})</span>}</td>
                <td className="text-xs text-slate-300">{g.event && <div className="font-semibold text-blue-200">{g.event}</div>}{g.arena}, {g.city}</td>
                <td className="text-xs text-slate-300">{g.halftime && <div className="text-slate-500">Half: {g.halftime}</div>}{g.leaders ? `${g.leaders.points} / ${g.leaders.rebounds} / ${g.leaders.assists}` : '—'}</td>
                <td className="pr-3 text-xs text-slate-400">{g.tv}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
