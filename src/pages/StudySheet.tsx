import { useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import FlashcardSession from '../components/FlashcardSession';
import QuizRunner from '../components/QuizRunner';
import { CATEGORIES, categoryLabel } from '../lib/categories';
import { formatValue, isEmpty } from '../lib/format';
import { buildCardQuiz } from '../lib/quiz';
import { decodeAssignment, extractCode } from '../lib/share';
import { useStore } from '../lib/store';
import type { Fact, QuizQuestion } from '../types';

export default function StudySheet() {
  const [params] = useSearchParams();
  const a = decodeAssignment(params.get('d') ?? '');
  const { ds, cards } = useStore();
  const [mode, setMode] = useState<'sheet' | 'cards' | 'quiz'>('sheet');
  const [qs, setQs] = useState<QuizQuestion[]>([]);
  const deck = useMemo(() => (a ? cards.filter((c) => (c.playerId && a.member.playerIds.includes(c.playerId)) || a.member.categories.includes(c.category)) : []), [a, cards]);
  if (!a) return <OpenStudyLink />;
  const { member } = a;
  const players = ds.players.filter((p) => member.playerIds.includes(p.id));
  const playerCats = CATEGORIES.filter((c) => member.categories.includes(c.key));
  const otherCats = member.categories.filter((k) => !CATEGORIES.some((c) => c.key === k));

  if (mode === 'cards') return <div className="space-y-4"><button className="text-sm text-blue-300" onClick={() => setMode('sheet')}>← Sheet</button><FlashcardSession cards={deck} limit={200} /></div>;
  if (mode === 'quiz') return <QuizRunner questions={qs} mode={`${member.name}'s section quiz`} instantFeedback onExit={() => setMode('sheet')} />;

  return (
    <div className="space-y-4">
      <div className="no-print flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="text-xs uppercase tracking-wide text-blue-300">{a.tentName}</div>
          <h1 className="h1">{member.name}'s study sheet</h1>
          <p className="muted">{deck.length} cards · {players.length} players · {member.categories.length} specialty categories</p>
        </div>
        <div className="flex gap-2">
          <button className="btn-primary" disabled={!deck.length} onClick={() => setMode('cards')}>Flashcards</button>
          <button className="btn-blue" disabled={!deck.length} onClick={() => { setQs(buildCardQuiz(deck, cards, ds.players, Math.min(30, deck.length))); setMode('quiz'); }}>Quiz ({Math.min(30, deck.length)})</button>
          <button className="btn-ghost" onClick={() => window.print()}>Print</button>
        </div>
      </div>
      {players.map((p) => (
        <section key={p.id} className="card break-inside-avoid">
          <h2 className="h2">#{String(p.categories.basic.jersey.value)} {p.name}</h2>
          <div className="mt-2 grid gap-x-6 gap-y-1 text-sm md:grid-cols-2">
            {CATEGORIES.flatMap((c) => c.fields.map((f) => ({ c, f, fact: (p.categories[c.key] as unknown as Record<string, Fact>)[f.key] })))
              .filter((x) => x.fact && !isEmpty(x.fact.value))
              .map(({ c, f, fact }) => (
                <div key={`${c.key}.${f.key}`}><span className="text-slate-400">{c.short} · {f.label}:</span> {formatValue(fact.value, f.key)}{fact.needsVerification && ' ⚠'}</div>
              ))}
          </div>
        </section>
      ))}
      {playerCats.map((c) => (
        <section key={c.key} className="card break-inside-avoid">
          <h2 className="h2">{c.n}. {c.label} — all players</h2>
          <div className="mt-2 space-y-1 text-sm">
            {ds.players.flatMap((p) => c.fields.map((f) => ({ p, f, fact: (p.categories[c.key] as unknown as Record<string, Fact>)[f.key] })))
              .map(({ p, f, fact }) => (
                <div key={`${p.id}.${f.key}`} className={isEmpty(fact?.value) ? 'text-slate-500' : ''}><span className="text-slate-400">{p.name} · {f.label}:</span> {isEmpty(fact?.value) ? 'TODO — research & fill in' : formatValue(fact.value, f.key)}</div>
              ))}
          </div>
        </section>
      ))}
      {otherCats.map((k) => (
        <section key={k} className="card">
          <h2 className="h2">{categoryLabel(k)}</h2>
          <ul className="mt-2 space-y-1 text-sm">{deck.filter((c) => c.category === k).map((c) => <li key={c.id}><span className="text-slate-400">{c.prompt}</span> {c.answer}</li>)}</ul>
        </section>
      ))}
    </div>
  );
}

function OpenStudyLink() {
  const nav = useNavigate();
  const [v, setV] = useState('');
  const [bad, setBad] = useState(false);
  const open = () => { const code = extractCode(v); if (decodeAssignment(code)) nav(`/study?d=${code}`); else setBad(true); };
  return (
    <div className="card max-w-xl space-y-3">
      <h1 className="h2">Open a tentmate's study sheet</h1>
      <p className="muted">Paste the study link or code your tent captain shared from the <Link className="underline" to="/tent">Tent Planner</Link>.</p>
      <textarea className="input h-24" value={v} onChange={(e) => { setV(e.target.value); setBad(false); }} placeholder="https://…#/study?d=…  or the code" />
      {bad && <p className="text-sm text-rose-300">That doesn't look like a valid study link or code.</p>}
      <button className="btn-primary" disabled={!v.trim()} onClick={open}>Open study sheet</button>
    </div>
  );
}
