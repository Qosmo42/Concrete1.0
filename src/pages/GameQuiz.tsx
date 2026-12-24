import { useMemo, useState } from 'react';
import FlashcardSession from '../components/FlashcardSession';
import QuizRunner from '../components/QuizRunner';
import { buildCardQuiz } from '../lib/quiz';
import { useStore } from '../lib/store';
import type { QuizQuestion } from '../types';

const SETS = [
  { key: 'all', label: 'Everything (games + highs + leaders)' },
  { key: 'results', label: 'Results & scores', fields: ['game.score', 'game.opponent', 'game.margin', 'game.record', 'game.bigwin', 'game.mostpts', 'game.losses', 'game.halftime'] },
  { key: 'venues', label: 'Venues, events & TV', fields: ['game.venue', 'game.event', 'game.tv', 'game.date', 'game.rank', 'game.attendance'] },
  { key: 'leaders', label: 'Leading scorers / rebounders / assisters' },
  { key: 'highs', label: 'Season highs & stat leaders' },
];

export default function GameQuiz() {
  const { cards, ds } = useStore();
  const [set, setSet] = useState('all');
  const [mode, setMode] = useState<'menu' | 'quiz' | 'cards'>('menu');
  const [qs, setQs] = useState<QuizQuestion[]>([]);
  const deck = useMemo(() => cards.filter((c) => {
    const isGame = c.category === 'games';
    const isLeader = c.id.includes('.lead-');
    const isHigh = c.category === 'highs' || c.kind === 'stat';
    if (set === 'all') return isGame || isHigh;
    if (set === 'leaders') return isLeader;
    if (set === 'highs') return isHigh;
    return isGame && (SETS.find((s) => s.key === set)!.fields ?? []).includes(c.field ?? '');
  }), [cards, set]);

  if (mode === 'quiz') return <QuizRunner questions={qs} mode="Box Score Quiz" instantFeedback onExit={() => setMode('menu')} />;
  if (mode === 'cards') return <div className="space-y-4"><button className="text-sm text-blue-300" onClick={() => setMode('menu')}>← Back</button><FlashcardSession cards={deck} limit={100} /></div>;
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <div>
        <h1 className="h1">Box Score & Game Log Quizzer 📈</h1>
        <p className="muted">Results, opponents, venues, margins, leaders, and season highs for every 2026–27 game in scope.</p>
      </div>
      <div className="card space-y-2">
        {SETS.map((s) => (
          <label key={s.key} className="flex cursor-pointer items-center gap-3 rounded-lg px-2 py-2 hover:bg-white/5">
            <input type="radio" checked={set === s.key} onChange={() => setSet(s.key)} /> {s.label}
          </label>
        ))}
      </div>
      <div className="card flex flex-wrap items-center justify-between gap-3">
        <span><b className="text-2xl text-white">{deck.length}</b> <span className="muted">cards</span></span>
        <div className="flex gap-2">
          <button className="btn-primary" disabled={!deck.length} onClick={() => { setQs(buildCardQuiz(deck, cards, ds.players, Math.min(20, deck.length), 0.35)); setMode('quiz'); }}>Quiz me ({Math.min(20, deck.length)})</button>
          <button className="btn-ghost" disabled={!deck.length} onClick={() => setMode('cards')}>Flashcards</button>
        </div>
      </div>
    </div>
  );
}
