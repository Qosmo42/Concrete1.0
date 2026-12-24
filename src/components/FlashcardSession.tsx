import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import type { Card } from '../types';
import { categoryLabel } from '../lib/categories';
import { RATING_LABELS, isDue } from '../lib/sm2';
import { useStore } from '../lib/store';
import { useKeys } from '../lib/useKeys';
import { shuffle } from '../lib/format';
import { tap } from '../lib/platform';

/** Orders a deck: failed/learning → due reviews → new (shuffled), capped at `limit`. */
function buildQueue(cards: Card[], srs: ReturnType<typeof useStore>['srs'], limit: number): string[] {
  const now = Date.now();
  const learning = cards.filter((c) => srs[c.id]?.last && (srs[c.id].lastQ ?? 5) < 3);
  const due = cards.filter((c) => srs[c.id]?.last && (srs[c.id].lastQ ?? 0) >= 3 && isDue(srs[c.id], now));
  const fresh = shuffle(cards.filter((c) => !srs[c.id]?.last));
  const later = cards.filter((c) => srs[c.id]?.last && !isDue(srs[c.id], now)).sort((a, b) => srs[a.id].due - srs[b.id].due);
  return [...learning, ...shuffle(due), ...fresh, ...later].slice(0, limit).map((c) => c.id);
}

export default function FlashcardSession({ cards, limit = 50 }: { cards: Card[]; limit?: number }) {
  const { srs, rate, cardById, ds } = useStore();
  // queue is fixed at session start (re-created when the deck changes)
  const deckKey = cards.map((c) => c.id).join('|');
  const initial = useMemo(() => buildQueue(cards, srs, limit), [deckKey, limit]); // eslint-disable-line react-hooks/exhaustive-deps
  const [queue, setQueue] = useState<string[]>(initial);
  const [lastDeck, setLastDeck] = useState(deckKey + limit);
  const [flipped, setFlipped] = useState(false);
  const [stats, setStats] = useState({ reviewed: 0, again: 0 });
  if (lastDeck !== deckKey + limit) { setLastDeck(deckKey + limit); setQueue(initial); setFlipped(false); }

  const card = queue[0] ? cardById.get(queue[0]) : undefined;
  const player = card?.playerId ? ds.players.find((p) => p.id === card.playerId) : undefined;

  const doRate = (r: 1 | 2 | 3 | 4) => {
    if (!card || !flipped) return;
    tap(r === 1 ? 'medium' : 'light');
    rate(card.id, r);
    setStats((s) => ({ reviewed: s.reviewed + 1, again: s.again + (r === 1 ? 1 : 0) }));
    // "Again" → reinsert a few cards later in this session
    setQueue((q) => {
      const rest = q.slice(1);
      if (r === 1) rest.splice(Math.min(3, rest.length), 0, card.id);
      return rest;
    });
    setFlipped(false);
  };
  const skip = () => { setQueue((q) => [...q.slice(1), q[0]].filter(Boolean)); setFlipped(false); };

  useKeys({
    Space: () => setFlipped((f) => !f),
    '1': () => doRate(1), '2': () => doRate(2), '3': () => doRate(3), '4': () => doRate(4),
    n: () => (flipped ? doRate(3) : skip()),
  }, [card, flipped]);

  if (!cards.length) return <div className="card">No cards match these filters. Try widening them, or <Link className="text-blue-300 underline" to="/data">fill in missing info</Link> to unlock more cards.</div>;
  if (!card) {
    return (
      <div className="card space-y-3 p-8 text-center">
        <div className="text-4xl">🎉</div>
        <div className="h2">Session complete — {stats.reviewed} reviews</div>
        <p className="muted">{stats.again} marked “Again”. Come back when more cards are due, or start another round.</p>
        <button className="btn-primary" onClick={() => { setQueue(buildQueue(cards, srs, limit)); setStats({ reviewed: 0, again: 0 }); }}>Another round</button>
      </div>
    );
  }

  const s = srs[card.id];
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <div className="flex items-center justify-between text-sm text-slate-400">
        <span>{queue.length} left in session · {stats.reviewed} reviewed</span>
        <span>{s?.last ? `Interval ${s.interval}d · EF ${s.ef.toFixed(2)}` : 'New card'}</span>
      </div>
      <button onClick={() => setFlipped((f) => !f)} className="card relative block min-h-[260px] w-full p-5 text-left select-none sm:min-h-[280px] sm:p-8 transition hover:border-blue-300/40">
        <div className="mb-4 flex flex-wrap gap-2 text-xs">
          <span className="chip-off">{categoryLabel(card.category)}</span>
          {player && <span className="chip-off">#{String(player.categories.basic.jersey.value)} {player.name}</span>}
          {card.needsVerification && <span className="warn">⚠ unverified — double-check</span>}
        </div>
        <div className="text-xl font-semibold leading-snug text-white sm:text-2xl">{card.prompt}</div>
        {flipped ? (
          <div className="mt-6 border-t border-white/10 pt-6">
            <div className="text-2xl font-bold text-blue-200">{card.answer}</div>
            {card.detail && card.detail !== card.answer && <div className="mt-1 text-slate-300">{card.detail}</div>}
          </div>
        ) : (
          <div className="mt-10 text-sm text-slate-500"><span className="kbd-hint">Press <kbd>Space</kbd> or click to flip</span><span className="touch-hint">Tap the card to flip</span></div>
        )}
      </button>
      {flipped ? (
        <div className="grid grid-cols-4 gap-2">
          {([1, 2, 3, 4] as const).map((r) => (
            <button key={r} onClick={() => doRate(r)} className={`btn min-h-[52px] flex-col gap-0 border sm:min-h-0 sm:flex-row sm:gap-2 ${r === 1 ? 'border-rose-400/50 hover:bg-rose-500/20' : r === 2 ? 'border-amber-400/50 hover:bg-amber-500/20' : r === 3 ? 'border-emerald-400/50 hover:bg-emerald-500/20' : 'border-sky-400/50 hover:bg-sky-500/20'}`}>
              <kbd>{r}</kbd> {RATING_LABELS[r]}
            </button>
          ))}
        </div>
      ) : (
        <div className="flex justify-center gap-2"><button className="btn-blue" onClick={() => setFlipped(true)}>Flip <kbd>Space</kbd></button><button className="btn-ghost" onClick={skip}>Skip <kbd>N</kbd></button></div>
      )}
      <p className="kbd-hint text-center text-xs text-slate-500"><kbd>Space</kbd> flip · <kbd>1</kbd> Again · <kbd>2</kbd> Hard · <kbd>3</kbd> Good · <kbd>4</kbd> Easy · <kbd>N</kbd> next (Good if flipped)</p>
    </div>
  );
}
