import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { CATEGORIES, EXTRA_CATEGORY_LABELS } from '../lib/categories';
import { encodeAssignment, studyUrl } from '../lib/share';
import { isNative, isTouch, shareText } from '../lib/platform';
import { defaultTent, downloadJson, useStore, type TentPlan } from '../lib/store';

export default function TentPlanner() {
  const { tent, setTent, ds, cards } = useStore();
  const [copied, setCopied] = useState<number | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const setMember = (i: number, fn: (m: TentPlan['members'][number]) => void) => {
    const next = structuredClone(tent);
    fn(next.members[i]);
    setTent(next);
  };
  const toggle = (arr: string[], v: string) => (arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v]);
  const allCats = [...CATEGORIES.map((c) => ({ key: c.key as string, label: `${c.n}. ${c.short}` })), ...Object.entries(EXTRA_CATEGORY_LABELS).map(([key, label]) => ({ key, label }))];

  const autoSplit = () => {
    const next = structuredClone(tent);
    next.members.forEach((m) => { m.playerIds = []; m.categories = []; });
    // players round-robin across all 12; deep cuts + games/staff as category specialties
    ds.players.forEach((p, i) => next.members[i % 12].playerIds.push(p.id));
    const specialties = ['podcast', 'bluePlanet', 'social', 'nil', 'preferences', 'interviews', 'games', 'staff', 'seasonStats', 'highs', 'recruitment', 'awards'];
    specialties.forEach((c, i) => next.members[(i + 3) % 12].categories.push(c));
    setTent(next);
  };

  const cardCount = (m: TentPlan['members'][number]) => cards.filter((c) => (c.playerId && m.playerIds.includes(c.playerId)) || m.categories.includes(c.category)).length;
  const owners = (pid: string) => tent.members.filter((m) => m.playerIds.includes(pid)).length;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="h1">⛺ Tent Division of Labor</h1>
          <p className="muted">Up to 12 tentmates. Assign players (all 18 categories) and/or specialty categories (across all players). Each person gets a study sheet + quiz link.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <input className="input w-48" value={tent.tentName} onChange={(e) => setTent({ ...tent, tentName: e.target.value })} />
          <button className="btn-blue" onClick={autoSplit}>Auto-split</button>
          <button className="btn-ghost" onClick={() => downloadJson(`${tent.tentName.replace(/\W+/g, '-')}-plan.json`, tent)}>Export JSON</button>
          <Link className="btn-ghost" to="/study">Open a study link</Link>
          <button className="btn-ghost" onClick={() => fileRef.current?.click()}>Import</button>
          <button className="btn-ghost" onClick={() => setTent(defaultTent())}>Reset</button>
          <input ref={fileRef} type="file" accept="application/json" hidden onChange={async (e) => { const f = e.target.files?.[0]; if (f) { try { setTent(JSON.parse(await f.text())); } catch { alert('Invalid plan JSON'); } } }} />
        </div>
      </div>
      <div className="card text-sm">
        <b>Coverage:</b>{' '}
        {ds.players.map((p) => <span key={p.id} className={`mr-1.5 inline-block ${owners(p.id) ? 'text-emerald-300' : 'text-rose-300'}`}>#{String(p.categories.basic.jersey.value)}{owners(p.id) ? '✓' : '✗'}</span>)}
      </div>
      <div className="grid gap-3 lg:grid-cols-2">
        {tent.members.map((m, i) => (
          <section key={i} className="card space-y-2">
            <div className="flex items-center gap-2">
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-duke-royal text-xs font-bold">{i + 1}</span>
              <input className="input py-1 font-semibold" value={m.name} onChange={(e) => setMember(i, (x) => { x.name = e.target.value; })} />
              <span className="whitespace-nowrap text-xs text-slate-400">{cardCount(m)} cards</span>
            </div>
            <div className="flex flex-wrap gap-1">
              {ds.players.map((p) => <button key={p.id} title={p.name} className={m.playerIds.includes(p.id) ? 'chip-on' : 'chip-off'} onClick={() => setMember(i, (x) => { x.playerIds = toggle(x.playerIds, p.id); })}>#{String(p.categories.basic.jersey.value)}</button>)}
            </div>
            <details>
              <summary className="cursor-pointer text-xs text-slate-400">Specialty categories ({m.categories.length})</summary>
              <div className="mt-1 flex flex-wrap gap-1">
                {allCats.map((c) => <button key={c.key} className={m.categories.includes(c.key) ? 'chip-on' : 'chip-off'} onClick={() => setMember(i, (x) => { x.categories = toggle(x.categories, c.key); })}>{c.label}</button>)}
              </div>
            </details>
            <div className="flex flex-wrap gap-2 pt-1">
              <Link className="btn-blue px-2 py-1 text-xs" to={`/study?d=${encodeAssignment(tent.tentName, m)}`}>Study sheet / quiz</Link>
              <button className="btn-ghost px-2 py-1 text-xs" onClick={async () => { const r = await shareText(studyUrl(tent.tentName, m), `${m.name}'s K-Ville study sheet`); if (r === 'copied') { setCopied(i); setTimeout(() => setCopied(null), 1500); } }}>{copied === i ? 'Copied!' : isTouch || isNative ? 'Share study link' : 'Copy share link'}</button>
              <button className="btn-ghost px-2 py-1 text-xs" onClick={() => downloadJson(`${m.name.replace(/\W+/g, '-')}-cards.json`, cards.filter((c) => (c.playerId && m.playerIds.includes(c.playerId)) || m.categories.includes(c.category)))}>Export cards JSON</button>
            </div>
          </section>
        ))}
      </div>
      <p className="text-xs text-slate-500">Share links encode the assignment in the URL; they open in any copy of this app (run it locally, or deploy <code>npm run build</code> output to Netlify/Vercel/GitHub Pages so tentmates can open links on their phones).</p>
    </div>
  );
}
