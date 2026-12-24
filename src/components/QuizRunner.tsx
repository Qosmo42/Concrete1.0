import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import type { QuizQuestion, QuizResult } from '../types';
import { categoryLabel } from '../lib/categories';
import { isFuzzyMatch, normalize } from '../lib/fuzzy';
import { pct, shuffle } from '../lib/format';
import { useStore } from '../lib/store';
import { useKeys } from '../lib/useKeys';

interface Props {
  questions: QuizQuestion[];
  mode: string;
  /** Show right/wrong after each question (drills). Mock test hides until the end. */
  instantFeedback?: boolean;
  totalSeconds?: number;
  perQuestionSeconds?: number;
  onExit: () => void;
}

interface Answer { given: string; correct: boolean }

function grade(q: QuizQuestion, given: string, matchSel: Record<string, string>): boolean {
  if (q.type === 'match') return !!q.pairs?.every((p) => matchSel[p.left] === p.right);
  if (q.type === 'fill') return isFuzzyMatch(given, q.answer, q.accept);
  return given === q.answer;
}

export default function QuizRunner({ questions, mode, instantFeedback, totalSeconds, perQuestionSeconds, onExit }: Props) {
  const { rate, addResult } = useStore();
  const [idx, setIdx] = useState(0);
  const [answers, setAnswers] = useState<Answer[]>([]);
  const [text, setText] = useState('');
  const [matchSel, setMatchSel] = useState<Record<string, string>>({});
  const [revealed, setRevealed] = useState(false);
  const [done, setDone] = useState(false);
  const [left, setLeft] = useState(totalSeconds ?? 0);
  const [qLeft, setQLeft] = useState(perQuestionSeconds ?? 0);
  const q = questions[idx];
  const rights = useMemo(() => (q?.pairs ? shuffle(q.pairs.map((p) => p.right)) : []), [q]);

  // total timer
  useEffect(() => {
    if (!totalSeconds || done) return;
    const t = setInterval(() => setLeft((s) => s - 1), 1000);
    return () => clearInterval(t);
  }, [totalSeconds, done]);
  useEffect(() => { if (totalSeconds && left <= 0 && !done) finish(answers); });
  // per-question timer
  useEffect(() => {
    if (!perQuestionSeconds || done || revealed) return;
    setQLeft(perQuestionSeconds);
    const t = setInterval(() => setQLeft((s) => s - 1), 1000);
    return () => clearInterval(t);
  }, [idx, perQuestionSeconds, done, revealed]);
  useEffect(() => { if (perQuestionSeconds && qLeft <= 0 && !revealed && !done && q) submit('', true); });

  function finish(all: Answer[]) {
    const byCategory: QuizResult['byCategory'] = {};
    const missed: QuizResult['missed'] = [];
    questions.forEach((qq, i) => {
      const a = all[i] ?? { given: '(no answer)', correct: false };
      const b = (byCategory[qq.category] ??= { total: 0, correct: 0 });
      b.total++;
      if (a.correct) b.correct++;
      else missed.push({ prompt: qq.prompt, answer: qq.answer, given: a.given, category: qq.category });
    });
    const result: QuizResult = { at: Date.now(), mode, total: questions.length, correct: all.filter((a) => a.correct).length, byCategory, missed };
    addResult(result);
    setDone(true);
  }

  function submit(given: string, timeout = false) {
    if (!q || revealed) return;
    const correct = !timeout && grade(q, given, matchSel);
    const shown = q.type === 'match' ? q.pairs!.map((p) => `${p.left} → ${matchSel[p.left] ?? '?'}`).join('; ') : given || (timeout ? '(time ran out)' : '(blank)');
    const next = [...answers];
    next[idx] = { given: shown, correct };
    setAnswers(next);
    if (q.cardId) rate(q.cardId, correct ? 3 : 1);
    if (instantFeedback) setRevealed(true);
    else advance(next);
  }

  function advance(all = answers) {
    setRevealed(false);
    setQLeft(perQuestionSeconds ?? 0);
    setText('');
    setMatchSel({});
    if (idx + 1 >= questions.length) finish(all);
    else setIdx(idx + 1);
  }

  function override() {
    const next = [...answers];
    next[idx] = { ...next[idx], correct: true };
    setAnswers(next);
    if (q.cardId) rate(q.cardId, 3);
  }

  useKeys({
    '1': () => pick(0), '2': () => pick(1), '3': () => pick(2), '4': () => pick(3),
    n: () => revealed && advance(),
    Enter: () => {
      if (revealed) advance();
      else if (q?.type === 'fill') submit(text);
      else if (q?.type === 'match') submit('');
    },
  }, [idx, revealed, text, matchSel, answers], ['Enter']);

  function pick(i: number) {
    if (!q || revealed || done) return;
    if ((q.type === 'mc' || q.type === 'compare') && q.choices?.[i]) submit(q.choices[i]);
  }

  if (!questions.length) {
    return <div className="card">No questions available for this selection. <Link className="text-blue-300 underline" to="/data">Fill in more data</Link> or widen your filters.</div>;
  }

  if (done) return <QuizResults questions={questions} answers={answers} mode={mode} onExit={onExit} />;

  const a = answers[idx];
  const fmt = (s: number) => `${Math.floor(Math.max(0, s) / 60)}:${String(Math.max(0, s) % 60).padStart(2, '0')}`;

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <div className="flex items-center justify-between text-sm text-slate-400">
        <span>{mode} · Question {idx + 1} / {questions.length}</span>
        <div className="flex items-center gap-3">
          {perQuestionSeconds ? <span className={qLeft <= 3 ? 'font-bold text-rose-400' : ''}>⏱ {qLeft}s</span> : null}
          {totalSeconds ? <span className={left < 60 ? 'font-bold text-rose-400' : 'font-mono'}>⏱ {fmt(left)}</span> : null}
          <button className="btn-ghost px-2 py-1 text-xs" onClick={() => finish(answers)}>End & grade</button>
        </div>
      </div>
      <div className="h-1.5 overflow-hidden rounded bg-white/10"><div className="h-full bg-blue-400 transition-all" style={{ width: `${(idx / questions.length) * 100}%` }} /></div>

      <div className="card space-y-5 p-6">
        <div className="flex flex-wrap gap-2 text-xs">
          <span className="chip-off">{categoryLabel(q.category)}</span>
          <span className="chip-off">{{ mc: 'Multiple choice', fill: 'Fill in the blank', compare: 'Stat comparison', match: 'Matching' }[q.type]}</span>
        </div>
        <h2 className="text-xl font-semibold leading-snug text-white">{q.prompt}</h2>

        {(q.type === 'mc' || q.type === 'compare') && (
          <div className="grid gap-2">
            {q.choices!.map((c, i) => {
              const isAns = revealed && c === q.answer;
              const isWrongPick = revealed && a && c === a.given && !a.correct;
              return (
                <button key={c} disabled={revealed} onClick={() => submit(c)}
                  className={`flex items-start gap-3 rounded-lg border px-4 py-3 text-left transition ${isAns ? 'border-emerald-400 bg-emerald-500/20' : isWrongPick ? 'border-rose-400 bg-rose-500/20' : 'border-white/15 hover:border-blue-300 hover:bg-white/5'}`}>
                  <kbd>{i + 1}</kbd><span>{c}</span>
                </button>
              );
            })}
          </div>
        )}

        {q.type === 'fill' && (
          <form key={q.id} onSubmit={(e) => { e.preventDefault(); revealed ? advance() : submit(text); }} className="flex flex-wrap gap-2 sm:flex-nowrap">
            <input className="input text-lg" autoFocus value={text} disabled={revealed} onChange={(e) => setText(e.target.value)}
              autoComplete="off" autoCorrect="off" autoCapitalize="off" spellCheck={false} enterKeyHint="done"
              placeholder="Type your answer — spelling is forgiven" />
            {!revealed && <button className="btn-primary flex-1 sm:flex-none">Submit <kbd>↵</kbd></button>}
            {!revealed && <button type="button" className="btn-ghost flex-1 sm:flex-none" onClick={() => submit('')}>Don't know</button>}
          </form>
        )}

        {q.type === 'match' && (
          <div className="space-y-2">
            {q.pairs!.map((p) => {
              const ok = revealed && matchSel[p.left] === p.right;
              return (
                <div key={p.left} className="grid grid-cols-1 items-center gap-2 sm:grid-cols-2">
                  <div className="font-medium">{p.left}</div>
                  <select className={`input ${revealed ? (ok ? 'border-emerald-400' : 'border-rose-400') : ''}`} disabled={revealed} value={matchSel[p.left] ?? ''} onChange={(e) => setMatchSel({ ...matchSel, [p.left]: e.target.value })}>
                    <option value="">Choose…</option>
                    {rights.map((r) => <option key={r} value={r}>{r}</option>)}
                  </select>
                </div>
              );
            })}
            {!revealed && <button className="btn-primary" onClick={() => submit('')}>Submit match <kbd>↵</kbd></button>}
          </div>
        )}

        {revealed && a && (
          <div className={`rounded-lg border p-4 ${a.correct ? 'border-emerald-400/50 bg-emerald-500/10' : 'border-rose-400/50 bg-rose-500/10'}`}>
            <div className="font-semibold">{a.correct ? '✓ Correct' : '✗ Not quite'}</div>
            {(!a.correct || (q.type === 'fill' && normalize(a.given) !== normalize(q.answer))) && <div className="mt-1 text-sm">Answer: <span className="font-semibold text-white">{q.answer}</span></div>}
            {!a.correct && q.type === 'fill' && <div className="text-xs text-slate-400">You typed: {a.given}</div>}
            <div className="mt-3 flex gap-2">
              <button className="btn-primary" onClick={() => advance()}>Next <kbd>N</kbd></button>
              {!a.correct && q.type === 'fill' && <button className="btn-ghost" onClick={override}>I was right</button>}
            </div>
          </div>
        )}
      </div>
      <p className="kbd-hint text-center text-xs text-slate-500">Keys: <kbd>1</kbd>–<kbd>4</kbd> answer · <kbd>↵</kbd> submit · <kbd>N</kbd> next</p>
    </div>
  );
}

export function QuizResults({ questions, answers, mode, onExit }: { questions: QuizQuestion[]; answers: Answer[]; mode: string; onExit: () => void }) {
  const correct = answers.filter((a) => a?.correct).length;
  const cats: Record<string, { t: number; c: number }> = {};
  questions.forEach((q, i) => { const b = (cats[q.category] ??= { t: 0, c: 0 }); b.t++; if (answers[i]?.correct) b.c++; });
  const missed = questions.map((q, i) => ({ q, a: answers[i] })).filter((x) => !x.a?.correct);
  const score = pct(correct, questions.length);
  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div className="card flex flex-wrap items-center justify-between gap-4 p-6">
        <div>
          <div className="muted">{mode} complete</div>
          <div className="text-5xl font-black text-white">{score}%</div>
          <div className="muted">{correct} / {questions.length} correct</div>
        </div>
        <div className="flex gap-2"><button className="btn-primary" onClick={onExit}>New test</button><Link to="/" className="btn-ghost">Dashboard</Link></div>
      </div>
      <div className="card">
        <h3 className="h2 mb-3">Accuracy by category</h3>
        <div className="space-y-2">
          {Object.entries(cats).sort((a, b) => a[1].c / a[1].t - b[1].c / b[1].t).map(([k, v]) => {
            const p = pct(v.c, v.t);
            return (
              <div key={k} className="grid grid-cols-[minmax(0,200px)_1fr_70px] items-center gap-3 text-sm">
                <span className="truncate">{categoryLabel(k)}</span>
                <div className="h-2.5 overflow-hidden rounded bg-white/10"><div className={`h-full ${p >= 80 ? 'bg-emerald-400' : p >= 50 ? 'bg-amber-400' : 'bg-rose-400'}`} style={{ width: `${p}%` }} /></div>
                <span className="text-right font-mono">{v.c}/{v.t}</span>
              </div>
            );
          })}
        </div>
      </div>
      {missed.length > 0 && (
        <div className="card">
          <h3 className="h2 mb-3">Missed questions ({missed.length})</h3>
          <ul className="divide-y divide-white/5">
            {missed.map(({ q, a }) => (
              <li key={q.id} className="py-3">
                <div className="text-xs text-slate-400">{categoryLabel(q.category)}</div>
                <div className="font-medium">{q.prompt}</div>
                <div className="text-sm text-emerald-300">✓ {q.answer}</div>
                <div className="text-sm text-rose-300">✗ {a?.given ?? '(no answer)'}</div>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
