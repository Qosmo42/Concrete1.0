import { useState } from 'react';
import QuizRunner from '../components/QuizRunner';
import { buildQuiz } from '../lib/quiz';
import { useStore } from '../lib/store';
import type { QuestionType, QuizQuestion } from '../types';

const TYPES: { key: QuestionType; label: string }[] = [
  { key: 'mc', label: 'Multiple choice' }, { key: 'fill', label: 'Fill-in-the-blank' }, { key: 'compare', label: 'Stat comparison' }, { key: 'match', label: 'Matching' },
];

export default function MockTest() {
  const { cards, ds } = useStore();
  const [count, setCount] = useState(50);
  const [timed, setTimed] = useState(true);
  const [secPerQ, setSecPerQ] = useState(30);
  const [types, setTypes] = useState<QuestionType[]>(['mc', 'fill', 'compare', 'match']);
  const [unverified, setUnverified] = useState(true);
  const [feedback, setFeedback] = useState(false);
  const [qs, setQs] = useState<QuizQuestion[] | null>(null);
  const [runId, setRunId] = useState(0);

  if (qs) return <QuizRunner key={runId} questions={qs} mode={`Mock Test (${qs.length})`} totalSeconds={timed ? qs.length * secPerQ : undefined} instantFeedback={feedback} onExit={() => setQs(null)} />;

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <div>
        <h1 className="h1">Mock Tenting Test</h1>
        <p className="muted">Simulates the K-Ville trivia test: mixed formats, one clock, no answers until the end. Your results feed the mastery dashboard.</p>
      </div>
      <div className="card space-y-5">
        <div>
          <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-400">Length</div>
          <div className="flex gap-2">{[25, 50, 100].map((n) => <button key={n} className={count === n ? 'chip-on px-4 py-1.5 text-sm' : 'chip-off px-4 py-1.5 text-sm'} onClick={() => setCount(n)}>{n} questions</button>)}</div>
        </div>
        <div>
          <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-400">Question types</div>
          <div className="flex flex-wrap gap-2">{TYPES.map((t) => <button key={t.key} className={types.includes(t.key) ? 'chip-on' : 'chip-off'} onClick={() => setTypes(types.includes(t.key) ? types.filter((x) => x !== t.key) : [...types, t.key])}>{t.label}</button>)}</div>
        </div>
        <div className="flex flex-wrap items-center gap-4 text-sm">
          <label className="flex items-center gap-2"><input type="checkbox" checked={timed} onChange={(e) => setTimed(e.target.checked)} /> Timed</label>
          {timed && <label className="flex items-center gap-2">Seconds per question <input type="number" min={5} max={120} className="input w-20 py-1" value={secPerQ} onChange={(e) => setSecPerQ(Number(e.target.value) || 30)} /> <span className="text-slate-400">= {Math.round((count * secPerQ) / 60)} min total</span></label>}
        </div>
        <div className="flex flex-wrap gap-4 text-sm">
          <label className="flex items-center gap-2"><input type="checkbox" checked={unverified} onChange={(e) => setUnverified(e.target.checked)} /> Include ⚠ unverified facts</label>
          <label className="flex items-center gap-2"><input type="checkbox" checked={feedback} onChange={(e) => setFeedback(e.target.checked)} /> Show answers as I go (practice mode)</label>
        </div>
        <button className="btn-primary w-full py-3 text-base" disabled={!types.length} onClick={() => { setQs(buildQuiz(cards, cards, ds.players, { count, types, includeUnverified: unverified })); setRunId((r) => r + 1); }}>Start test</button>
        <p className="text-center text-xs text-slate-500">{cards.length} cards available in the question bank</p>
      </div>
    </div>
  );
}
