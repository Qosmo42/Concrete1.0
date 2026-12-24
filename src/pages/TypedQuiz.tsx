import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import QuizRunner from '../components/QuizRunner';
import { categoryLabel } from '../lib/categories';
import { normalize } from '../lib/fuzzy';
import { shuffle } from '../lib/format';
import { useStore } from '../lib/store';
import type { Card, QuizQuestion } from '../types';

/** "player:boumtje", "staff:scheyer", or "all". */
type Who = string;
const SHORT_LIMIT = 60;

interface Person { key: Who; name: string; sub: string; kind: 'player' | 'staff'; names: string[] }

/** Cards that are *about* one person and whose answer isn't just that person's name. */
function cardsFor(person: Person, cards: Card[]): Card[] {
  const id = person.key.split(':')[1];
  const nameSet = new Set(person.names.map(normalize));
  return cards.filter((c) => {
    const mine = person.kind === 'player' ? c.playerId === id : c.id.startsWith(`st.${id}.`);
    return mine && !nameSet.has(normalize(c.answer));
  });
}

function toTyped(c: Card): QuizQuestion {
  return { id: `t.${c.id}`, type: 'fill', category: c.category, prompt: c.prompt, answer: c.answer, accept: c.accept, cardId: c.id, playerId: c.playerId };
}

export default function TypedQuiz() {
  const { ds, cards } = useStore();
  const [params, setParams] = useSearchParams();
  const who = params.get('who') ?? '';
  const [count, setCount] = useState<number>(20);
  const [shortOnly, setShortOnly] = useState(true);
  const [unverified, setUnverified] = useState(true);
  const [ordered, setOrdered] = useState(false);
  const [questions, setQuestions] = useState<QuizQuestion[] | null>(null);

  const people: Person[] = useMemo(() => [
    ...ds.players
      .slice()
      .sort((a, b) => Number(a.categories.basic.jersey.value ?? 99) - Number(b.categories.basic.jersey.value ?? 99))
      .map((p) => ({ key: `player:${p.id}`, name: p.name, sub: `#${String(p.categories.basic.jersey.value ?? '?')} · ${String(p.categories.basic.position.value ?? '')}`, kind: 'player' as const, names: [p.name, ...p.aliases] })),
    ...ds.staff.map((s) => ({ key: `staff:${s.id}`, name: s.name, sub: s.role, kind: 'staff' as const, names: [s.name, ...s.aliases] })),
  ], [ds]);

  const pool = useMemo(() => {
    const base = who === 'all' ? people.flatMap((p) => cardsFor(p, cards)) : (() => { const p = people.find((x) => x.key === who); return p ? cardsFor(p, cards) : []; })();
    return base.filter((c) => (unverified || !c.needsVerification) && (!shortOnly || c.answer.length <= SHORT_LIMIT));
  }, [who, people, cards, shortOnly, unverified]);

  const counts = useMemo(() => Object.fromEntries(people.map((p) => [p.key, cardsFor(p, cards).filter((c) => c.answer.length <= SHORT_LIMIT).length])), [people, cards]);
  const person = people.find((p) => p.key === who);
  const title = who === 'all' ? 'Everyone' : person?.name ?? '';

  if (questions) {
    return (
      <QuizRunner
        key={questions.map((q) => q.id).join('|').slice(0, 200)}
        questions={questions}
        mode={`Typed quiz — ${title}`}
        instantFeedback
        onExit={() => setQuestions(null)}
      />
    );
  }

  const start = () => {
    const picked = ordered ? pool.slice(0, count) : shuffle(pool).slice(0, count);
    setQuestions(picked.map(toTyped));
  };

  if (!who) {
    return (
      <div className="space-y-4">
        <div>
          <h1 className="h1">Typed Quiz ⌨️</h1>
          <p className="muted">Pick a player or coach and type every answer from memory, the way the real test is written. Spelling is forgiven, and you can mark yourself right if the grader is too strict.</p>
        </div>
        <button className="card w-full text-left transition hover:border-blue-300/50" onClick={() => setParams({ who: 'all' })}>
          <div className="font-semibold text-white">🎲 Everyone, mixed</div>
          <div className="muted">Random questions across all players and coaches</div>
        </button>
        {(['player', 'staff'] as const).map((kind) => (
          <section key={kind} className="space-y-2">
            <h2 className="h2">{kind === 'player' ? 'Players' : 'Coaches & staff'}</h2>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {people.filter((p) => p.kind === kind).map((p) => (
                <button key={p.key} disabled={!counts[p.key]} onClick={() => setParams({ who: p.key })}
                  className="card flex items-center justify-between gap-3 p-3 text-left transition hover:border-blue-300/50 disabled:opacity-40">
                  <div className="min-w-0">
                    <div className="truncate font-semibold text-white">{p.name}</div>
                    <div className="truncate text-xs text-slate-400">{p.sub}</div>
                  </div>
                  <span className="chip-off shrink-0">{counts[p.key]} Qs</span>
                </button>
              ))}
            </div>
          </section>
        ))}
      </div>
    );
  }

  const byCat = pool.reduce<Record<string, number>>((m, c) => ((m[c.category] = (m[c.category] ?? 0) + 1), m), {});
  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <button className="text-sm text-blue-300" onClick={() => setParams({})}>← All players & coaches</button>
      <div>
        <div className="text-xs font-semibold uppercase tracking-wide text-blue-300">Typed quiz</div>
        <h1 className="h1">{title}</h1>
        {person && <p className="muted">{person.sub}</p>}
      </div>
      <div className="card space-y-4">
        <div>
          <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-400">How many questions</div>
          <div className="flex flex-wrap gap-2">
            {[10, 20, 40].map((n) => <button key={n} className={count === n ? 'chip-on' : 'chip-off'} onClick={() => setCount(n)}>{n}</button>)}
            <button className={count >= 9999 ? 'chip-on' : 'chip-off'} onClick={() => setCount(9999)}>All {pool.length}</button>
          </div>
        </div>
        <div className="space-y-2 text-sm">
          <label className="flex items-center gap-2"><input type="checkbox" checked={shortOnly} onChange={(e) => setShortOnly(e.target.checked)} /> Short answers only (skip sentence-length answers)</label>
          <label className="flex items-center gap-2"><input type="checkbox" checked={unverified} onChange={(e) => setUnverified(e.target.checked)} /> Include ⚠ unverified facts</label>
          <label className="flex items-center gap-2"><input type="checkbox" checked={ordered} onChange={(e) => setOrdered(e.target.checked)} /> Go in category order (instead of shuffled)</label>
        </div>
        {Object.keys(byCat).length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {Object.entries(byCat).map(([k, n]) => <span key={k} className="chip-off">{categoryLabel(k)} · {n}</span>)}
          </div>
        )}
        <button className="btn-primary w-full sm:w-auto" disabled={!pool.length} onClick={start}>
          Start {Math.min(count, pool.length)} typed questions
        </button>
        {!pool.length && <p className="muted">No questions yet. <Link className="underline" to="/data">Fill in facts</Link> or turn off "Short answers only".</p>}
      </div>
    </div>
  );
}
