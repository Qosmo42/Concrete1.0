import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import FlashcardSession from '../components/FlashcardSession';
import QuizRunner from '../components/QuizRunner';
import { CATEGORIES, DEEP_CUT_KEYS } from '../lib/categories';
import { buildCardQuiz } from '../lib/quiz';
import { useStore } from '../lib/store';
import type { Fact, QuizQuestion } from '../types';
import { isEmpty } from '../lib/format';

export default function DeepCut() {
  const { cards, ds } = useStore();
  const [cats, setCats] = useState<string[]>(DEEP_CUT_KEYS);
  const [mode, setMode] = useState<'menu' | 'rapid' | 'cards'>('menu');
  const [qs, setQs] = useState<QuizQuestion[]>([]);
  const [secs, setSecs] = useState(10);
  const deck = useMemo(() => cards.filter((c) => cats.includes(c.category)), [cards, cats]);
  const coverage = useMemo(() => CATEGORIES.filter((c) => c.deepCut).map((c) => {
    let total = 0, filled = 0;
    for (const p of ds.players) for (const f of Object.values(p.categories[c.key] as unknown as Record<string, Fact>)) { total++; if (!isEmpty(f.value)) filled++; }
    return { c, total, filled, cards: cards.filter((x) => x.category === c.key).length };
  }), [ds, cards]);

  if (mode === 'rapid') return <QuizRunner questions={qs} mode="Deep Cut Rapid-Fire" perQuestionSeconds={secs} instantFeedback onExit={() => setMode('menu')} />;
  if (mode === 'cards') return <div className="space-y-4"><button className="text-sm text-blue-300" onClick={() => setMode('menu')}>← Back</button><FlashcardSession cards={deck} limit={100} /></div>;

  return (
    <div className="space-y-4">
      <div>
        <h1 className="h1">Deep Cut Drill 🎙️</h1>
        <p className="muted">The categories that separate the top tents: Brotherhood Podcast, Duke Blue Planet, Social Media, NIL, Personal Preferences, Interviews. Rapid-fire with a per-question clock.</p>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {coverage.map(({ c, total, filled, cards: n }) => (
          <button key={c.key} onClick={() => setCats(cats.includes(c.key) ? cats.filter((x) => x !== c.key) : [...cats, c.key])}
            className={`card text-left transition ${cats.includes(c.key) ? 'border-blue-300/60' : 'opacity-50'}`}>
            <div className="flex items-center justify-between"><span className="font-semibold text-white">{c.n}. {c.label}</span><input type="checkbox" readOnly checked={cats.includes(c.key)} /></div>
            <div className="mt-1 text-sm text-slate-400">{n} cards · {filled}/{total} fields filled</div>
            <div className="mt-2 h-1.5 overflow-hidden rounded bg-white/10"><div className="h-full bg-blue-400" style={{ width: `${(filled / total) * 100}%` }} /></div>
          </button>
        ))}
      </div>
      {deck.length < 10 && (
        <div className="card border-amber-400/40 bg-amber-500/5 text-sm">
          <b className="text-amber-200">Only {deck.length} deep-cut cards so far.</b> These facts can't be auto-sourced — split up podcast episodes & Blue Planet videos in the <Link to="/tent" className="underline">Tent Planner</Link>, then log what you learn in <Link to="/data?tab=missing" className="underline">Fill Missing Info</Link> or the <Link to="/data?tab=media" className="underline">Media library</Link>. Every fact becomes a card.
        </div>
      )}
      <div className="card flex flex-wrap items-center gap-3">
        <label className="text-sm">Seconds per question <input type="number" className="input ml-1 inline w-16 py-1" value={secs} min={3} max={60} onChange={(e) => setSecs(Number(e.target.value) || 10)} /></label>
        <button className="btn-primary" disabled={!deck.length} onClick={() => { setQs(buildCardQuiz(deck, cards, ds.players, Math.min(25, deck.length))); setMode('rapid'); }}>Rapid-fire ({Math.min(25, deck.length)})</button>
        <button className="btn-ghost" disabled={!deck.length} onClick={() => setMode('cards')}>Flashcards ({deck.length})</button>
      </div>
    </div>
  );
}
