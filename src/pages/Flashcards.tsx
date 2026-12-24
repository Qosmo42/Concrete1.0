import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import FilterBar from '../components/FilterBar';
import FlashcardSession from '../components/FlashcardSession';
import { applyFilter, emptyFilter, type CardFilter, type Group } from '../lib/filters';
import { useStore } from '../lib/store';
import type { Card } from '../types';

export default function Flashcards() {
  const [params] = useSearchParams();
  const { cards, srs } = useStore();
  const [f, setF] = useState<CardFilter>(() => ({
    ...emptyFilter(),
    playerIds: params.get('player') ? [params.get('player')!] : [],
    categories: params.get('cat') ? [params.get('cat')!] : [],
    group: (params.get('group') as Group) ?? 'all',
  }));
  const [limit, setLimit] = useState(50);
  const [deck, setDeck] = useState<Card[] | null>(null);
  const matching = useMemo(() => applyFilter(cards, f, srs), [cards, f, srs]);

  if (deck) {
    return (
      <div className="space-y-4">
        <button className="text-sm text-blue-300" onClick={() => setDeck(null)}>← Change deck</button>
        <FlashcardSession cards={deck} limit={limit} />
      </div>
    );
  }
  return (
    <div className="space-y-4">
      <div>
        <h1 className="h1">Spaced-Repetition Flashcards</h1>
        <p className="muted">SM-2 scheduling (intervals capped at 10 days so everything resurfaces before Jan 6). Cards are auto-generated from the data — edit a fact and its card updates instantly.</p>
      </div>
      <FilterBar f={f} set={setF} />
      <div className="card flex flex-wrap items-center justify-between gap-3">
        <div><span className="text-2xl font-bold text-white">{matching.length}</span> <span className="muted">cards in this deck</span></div>
        <div className="flex items-center gap-2">
          <label className="text-sm text-slate-300">Session size</label>
          <select className="input w-24" value={limit} onChange={(e) => setLimit(Number(e.target.value))}>{[20, 50, 100, 250, 1000].map((n) => <option key={n}>{n}</option>)}</select>
          <button className="btn-primary" disabled={!matching.length} onClick={() => setDeck(matching)}>Start session</button>
        </div>
      </div>
    </div>
  );
}
