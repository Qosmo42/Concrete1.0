import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import FactRow from '../components/FactRow';
import EspnSync from '../components/EspnSync';
import { CATEGORIES, STAFF_FIELD_LABELS, categoryLabel } from '../lib/categories';
import { isEmpty } from '../lib/format';
import { vsLabel } from '../lib/generate';
import { DATA_FILES, downloadJson, useStore, type DataFile } from '../lib/store';
import type { CustomQuestion, Fact, MediaData, MediaEntry } from '../types';

const TABS = [['missing', 'Fill Missing Info'], ['espn', 'Update games (ESPN)'], ['custom', 'Custom cards'], ['media', 'Media library'], ['json', 'JSON import / export'], ['save', 'Save & reset']] as const;

export default function DataManager() {
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') ?? 'missing';
  const { dirty } = useStore();
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="h1">Data & Fill Missing Info</h1>
        {dirty && <span className="warn">● In-browser edits not yet saved to data/*.json — see “Save & reset”</span>}
      </div>
      <div className="flex flex-wrap gap-1.5">
        {TABS.map(([k, l]) => <button key={k} className={tab === k ? 'chip-on px-3 py-1 text-sm' : 'chip-off px-3 py-1 text-sm'} onClick={() => setParams({ tab: k })}>{l}</button>)}
      </div>
      {tab === 'missing' && <FillMissing />}
      {tab === 'espn' && <EspnSync />}
      {tab === 'custom' && <CustomCards />}
      {tab === 'media' && <MediaLibrary />}
      {tab === 'json' && <JsonIO />}
      {tab === 'save' && <SaveReset />}
    </div>
  );
}

function FillMissing() {
  const { ds, update } = useStore();
  const [show, setShow] = useState<'missing' | 'unverified' | 'both'>('both');
  const [cat, setCat] = useState('');
  const [pid, setPid] = useState('');
  const rows = useMemo(() => {
    const out: { key: string; owner: string; ownerLink: string; label: string; field: string; fact: Fact; save: (f: Fact) => void }[] = [];
    const want = (f: Fact) => (show === 'missing' ? isEmpty(f.value) : show === 'unverified' ? !isEmpty(f.value) && f.needsVerification : isEmpty(f.value) || f.needsVerification);
    for (const p of ds.players) {
      if (pid && pid !== p.id) continue;
      for (const c of CATEGORIES) {
        if (cat && cat !== c.key) continue;
        const block = p.categories[c.key] as unknown as Record<string, Fact>;
        for (const f of c.fields) {
          const fact = block[f.key];
          if (!fact || !want(fact)) continue;
          out.push({ key: `${p.id}.${c.key}.${f.key}`, owner: `${p.name} · ${c.n}. ${c.short}`, ownerLink: `/players/${p.id}?cat=${c.key}`, label: f.label, field: f.key, fact,
            save: (nf) => update((d) => { (d.players.find((x) => x.id === p.id)!.categories[c.key] as unknown as Record<string, Fact>)[f.key] = nf; }) });
        }
      }
    }
    if (!pid && (!cat || cat === 'staff')) {
      for (const s of ds.staff) for (const [k, fact] of Object.entries(s.facts)) {
        if (!want(fact)) continue;
        out.push({ key: `st.${s.id}.${k}`, owner: `${s.name} · Staff`, ownerLink: '/staff', label: STAFF_FIELD_LABELS[k] ?? k, field: k, fact, save: (nf) => update((d) => { d.staff.find((x) => x.id === s.id)!.facts[k] = nf; }) });
      }
    }
    return out;
  }, [ds, show, cat, pid, update]);

  const gameGaps = ds.games.filter((g) => g.result && (g.unverified.length || g.boxScore.length === 0));

  return (
    <div className="space-y-4">
      <div className="card flex flex-wrap items-center gap-3">
        <select className="input w-auto" value={show} onChange={(e) => setShow(e.target.value as typeof show)}>
          <option value="both">Missing + unverified</option><option value="missing">Missing only</option><option value="unverified">⚠ Unverified only</option>
        </select>
        <select className="input w-auto" value={cat} onChange={(e) => setCat(e.target.value)}>
          <option value="">All categories</option>{CATEGORIES.map((c) => <option key={c.key} value={c.key}>{c.n}. {c.label}</option>)}<option value="staff">Coaching staff</option>
        </select>
        <select className="input w-auto" value={pid} onChange={(e) => setPid(e.target.value)}>
          <option value="">All players</option>{ds.players.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
        <span className="muted">{rows.length} fields</span>
      </div>
      {gameGaps.length > 0 && !pid && !cat && (
        <div className="card text-sm">
          <b>Games needing box scores / verification:</b>{' '}
          {gameGaps.map((g) => <Link key={g.id} to={`/games/${g.id}`} className="mr-2 text-blue-300 underline">{vsLabel(g)}</Link>)}
        </div>
      )}
      <div className="card">
        {rows.slice(0, 300).map((r) => <FactRow key={r.key} label={r.label} field={r.field} fact={r.fact} editable onSave={r.save} context={<Link to={r.ownerLink} className="hover:underline">{r.owner}</Link>} />)}
        {rows.length > 300 && <p className="pt-3 text-sm text-slate-400">Showing 300 of {rows.length}. Narrow by category or player.</p>}
        {!rows.length && <p className="muted">Nothing here — nice work. 🎉</p>}
      </div>
    </div>
  );
}

function CustomCards() {
  const { ds, update } = useStore();
  const [draft, setDraft] = useState<CustomQuestion>({ id: '', category: 'team', prompt: '', answer: '' });
  const cats = [...CATEGORIES.map((c) => c.key as string), 'games', 'staff', 'team'];
  return (
    <div className="space-y-4">
      <form className="card grid gap-2 md:grid-cols-[160px_1fr_1fr_auto]" onSubmit={(e) => {
        e.preventDefault();
        if (!draft.prompt.trim() || !draft.answer.trim()) return;
        update((d) => { d.questions.custom.push({ ...draft, id: `u${Date.now()}`, playerId: draft.playerId || undefined }); });
        setDraft({ ...draft, prompt: '', answer: '' });
      }}>
        <select className="input" value={draft.category} onChange={(e) => setDraft({ ...draft, category: e.target.value })}>{cats.map((c) => <option key={c} value={c}>{categoryLabel(c)}</option>)}</select>
        <input className="input" placeholder="Question" value={draft.prompt} onChange={(e) => setDraft({ ...draft, prompt: e.target.value })} />
        <input className="input" placeholder="Answer" value={draft.answer} onChange={(e) => setDraft({ ...draft, answer: e.target.value })} />
        <button className="btn-primary">Add card</button>
        <select className="input md:col-span-2" value={draft.playerId ?? ''} onChange={(e) => setDraft({ ...draft, playerId: e.target.value })}>
          <option value="">(no specific player)</option>{ds.players.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
      </form>
      <div className="card">
        <h2 className="h2 mb-2">{ds.questions.custom.length} custom cards</h2>
        <ul className="divide-y divide-white/5">
          {ds.questions.custom.map((c) => (
            <li key={c.id} className="flex items-start justify-between gap-3 py-2 text-sm">
              <div><div className="text-xs text-slate-400">{categoryLabel(c.category)}</div><div>{c.prompt}</div><div className="text-blue-200">{c.answer}</div></div>
              <button className="btn-ghost px-2 py-1 text-xs" onClick={() => update((d) => { d.questions.custom = d.questions.custom.filter((x) => x.id !== c.id); })}>Delete</button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

const COLLS: { key: keyof Omit<MediaData, '_howTo'>; label: string }[] = [
  { key: 'podcastEpisodes', label: 'Brotherhood Podcast episodes' }, { key: 'bluePlanetVideos', label: 'Duke Blue Planet videos' },
  { key: 'quotes', label: 'Quotes / press conferences' }, { key: 'socialPosts', label: 'Social posts' }, { key: 'articles', label: 'Feature articles' },
];

function MediaLibrary() {
  const { ds, update } = useStore();
  const [coll, setColl] = useState<(typeof COLLS)[number]['key']>('podcastEpisodes');
  const [title, setTitle] = useState('');
  const [date, setDate] = useState('');
  const [url, setUrl] = useState('');
  const [pids, setPids] = useState<string[]>([]);
  const [facts, setFacts] = useState('');
  return (
    <div className="space-y-4">
      <form className="card space-y-2" onSubmit={(e) => {
        e.preventDefault();
        if (!title.trim()) return;
        const entry: MediaEntry = { id: `${coll}-${Date.now()}`, title: title.trim(), date: date || undefined, url: url || undefined, playerIds: pids, facts: facts.split('\n').map((s) => s.trim()).filter(Boolean) };
        update((d) => { d.media[coll] = [...(d.media[coll] ?? []), entry]; });
        setTitle(''); setUrl(''); setFacts(''); setPids([]);
      }}>
        <h2 className="h2">Log a media item</h2>
        <p className="muted">Watching a Blue Planet video or listening to a podcast? Log facts as <code>Question || Answer</code>, one per line — each becomes a deep-cut flashcard.</p>
        <div className="grid gap-2 md:grid-cols-3">
          <select className="input" value={coll} onChange={(e) => setColl(e.target.value as typeof coll)}>{COLLS.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}</select>
          <input className="input" placeholder="Title (e.g. The Brotherhood Ep. 4 — …)" value={title} onChange={(e) => setTitle(e.target.value)} />
          <input className="input" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </div>
        <input className="input" placeholder="URL (optional)" value={url} onChange={(e) => setUrl(e.target.value)} />
        <div className="flex flex-wrap gap-1">{ds.players.map((p) => <button type="button" key={p.id} className={pids.includes(p.id) ? 'chip-on' : 'chip-off'} onClick={() => setPids(pids.includes(p.id) ? pids.filter((x) => x !== p.id) : [...pids, p.id])}>{p.name}</button>)}</div>
        <textarea className="input min-h-[120px] font-mono text-xs" value={facts} onChange={(e) => setFacts(e.target.value)} placeholder={"Who hosted this episode? || …\nWhat is X's favorite pregame meal? || …"} />
        <button className="btn-primary">Add to library</button>
      </form>
      {COLLS.map((c) => (
        <section key={c.key} className="card">
          <h2 className="h2 mb-2">{c.label} ({(ds.media[c.key] ?? []).length})</h2>
          {(ds.media[c.key] ?? []).map((e) => (
            <div key={e.id} className="border-t border-white/5 py-2 text-sm">
              <div className="flex justify-between gap-2"><b>{e.title}</b><button className="text-xs text-rose-300" onClick={() => update((d) => { d.media[c.key] = d.media[c.key].filter((x) => x.id !== e.id); })}>delete</button></div>
              <div className="text-xs text-slate-400">{e.date} {e.playerIds?.map((id) => ds.players.find((p) => p.id === id)?.name).join(', ')} {e.url && <a className="text-blue-300 underline" href={e.url} target="_blank" rel="noreferrer">link</a>}</div>
              <ul className="ml-4 list-disc">{e.facts?.map((f) => <li key={f}>{f}</li>)}</ul>
            </div>
          ))}
        </section>
      ))}
    </div>
  );
}

function JsonIO() {
  const { ds, replaceFile } = useStore();
  const [file, setFile] = useState<DataFile>('players');
  const [text, setText] = useState('');
  const [msg, setMsg] = useState('');
  return (
    <div className="card space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <select className="input w-auto" value={file} onChange={(e) => { setFile(e.target.value as DataFile); setText(''); }}>{DATA_FILES.map((f) => <option key={f} value={f}>data/{f}.json</option>)}</select>
        <button className="btn-ghost" onClick={() => setText(JSON.stringify(ds[file], null, 2))}>Load current into editor</button>
        <button className="btn-ghost" onClick={() => downloadJson(`${file}.json`, ds[file])}>Download {file}.json</button>
        <button className="btn-ghost" onClick={() => downloadJson('tenting-dataset.json', ds)}>Download full dataset</button>
      </div>
      <textarea className="input min-h-[360px] font-mono text-xs" value={text} onChange={(e) => setText(e.target.value)} placeholder={`Paste JSON for data/${file}.json here (or load the current version and edit it).`} />
      <div className="flex items-center gap-3">
        <button className="btn-primary" onClick={() => {
          try {
            const parsed = JSON.parse(text);
            const expectArray = file !== 'media' && file !== 'questions';
            if (expectArray !== Array.isArray(parsed)) throw new Error(expectArray ? 'Expected a JSON array' : 'Expected a JSON object');
            replaceFile(file, parsed);
            setMsg(`✓ Applied to ${file}. Cards regenerated.`);
          } catch (e) { setMsg(`✗ ${(e as Error).message}`); }
        }}>Apply</button>
        <span className="text-sm">{msg}</span>
      </div>
    </div>
  );
}

function SaveReset() {
  const { dirty, saveToDisk, resetDataset, resetProgress, cards } = useStore();
  const [msg, setMsg] = useState('');
  return (
    <div className="grid gap-4 md:grid-cols-2">
      {import.meta.env.DEV && <div className="card space-y-2">
        <h2 className="h2">Save edits to data/*.json</h2>
        <p className="muted">In-app edits are kept in this browser's localStorage. While running <code>npm run dev</code>, this button writes them back to the JSON files in <code>data/</code> so they're permanent and shareable via git.</p>
        <button className="btn-primary" disabled={!dirty} onClick={async () => { try { setMsg(await saveToDisk()); } catch (e) { setMsg(`Save failed (only works under npm run dev): ${(e as Error).message}`); } }}>{dirty ? 'Save to data/ files' : 'No unsaved edits'}</button>
        {msg && <p className="text-sm text-blue-200">{msg}</p>}
      </div>}
      <div className="card space-y-2">
        <h2 className="h2">Reset</h2>
        <p className="muted">Discard in-browser edits and reload from data/*.json, or wipe your SRS progress and test history.</p>
        <div className="flex flex-wrap gap-2">
          <button className="btn-ghost" disabled={!dirty} onClick={() => { if (confirm('Discard all unsaved in-browser edits?')) resetDataset(); }}>Discard edits</button>
          <button className="btn-ghost" onClick={() => { if (confirm('Erase all study progress and results?')) resetProgress(); }}>Reset study progress</button>
          <button className="btn-ghost" onClick={() => downloadJson('generated-cards.json', cards)}>Download all {cards.length} cards</button>
        </div>
      </div>
    </div>
  );
}
