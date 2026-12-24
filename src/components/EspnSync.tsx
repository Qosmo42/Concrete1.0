import { useState } from 'react';
import { updateFromEspn } from '../lib/espn';
import { useStore } from '../lib/store';

/** Pulls new results + box scores from ESPN in the browser and recomputes player stats. */
export default function EspnSync({ compact }: { compact?: boolean }) {
  const { ds, update } = useStore();
  const [busy, setBusy] = useState(false);
  const [log, setLog] = useState<string[]>([]);
  const [force, setForce] = useState(false);
  const run = async () => {
    setBusy(true);
    setLog(['Contacting ESPN…']);
    try {
      const res = await updateFromEspn(ds, { force, fetchJson: (u) => fetch(u).then((r) => { if (!r.ok) throw new Error(`${r.status}`); return r.json(); }) });
      update((d) => { d.games = res.ds.games; d.players = res.ds.players; });
      setLog([...res.log, res.changedGames.length ? `Updated ${res.changedGames.length} game(s). Cards regenerated. Save to data/ files from Data → Save & reset.` : 'Already up to date — no newly finished games.']);
    } catch (e) {
      setLog([`Update failed: ${(e as Error).message}. Try \`npm run update-games\` from the terminal instead.`]);
    }
    setBusy(false);
  };
  return (
    <div className={compact ? '' : 'card space-y-3'}>
      {!compact && (
        <div>
          <h2 className="h2">Update games from ESPN</h2>
          <p className="muted">Fetches every finished game through Jan 5 (scores, halftime, attendance, ranks, full box scores) and recomputes season stats, season highs, starts, games missed and freshman/transfer “firsts”. Facts you’ve verified by hand are never overwritten. Exhibitions aren’t on ESPN; enter those on the game page.</p>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <button className="btn-primary" disabled={busy} onClick={run}>{busy ? 'Updating…' : '↻ Update from ESPN'}</button>
        {!compact && <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={force} onChange={(e) => setForce(e.target.checked)} /> Re-fetch already-synced games</label>}
      </div>
      {log.length > 0 && <pre className="max-h-64 overflow-auto whitespace-pre-wrap rounded-lg bg-black/30 p-3 text-xs text-slate-300">{log.join('\n')}</pre>}
    </div>
  );
}
