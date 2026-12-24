import { useMemo } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { buildIndex, search } from '../lib/search';
import { useStore } from '../lib/store';

function Highlight({ text, terms }: { text: string; terms: string[] }) {
  if (!terms.length) return <>{text}</>;
  const re = new RegExp(`(${terms.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`, 'gi');
  return <>{text.split(re).map((part, i) => (i % 2 ? <mark key={i} className="rounded bg-blue-400/40 px-0.5 text-white">{part}</mark> : part))}</>;
}

export default function SearchPage() {
  const [params] = useSearchParams();
  const q = params.get('q') ?? '';
  const { ds } = useStore();
  const index = useMemo(() => buildIndex(ds), [ds]);
  const hits = useMemo(() => search(index, q), [index, q]);
  const terms = q.toLowerCase().split(/\s+/).filter(Boolean);
  const groups = ['Players', 'Games', 'Staff', 'Media', 'Custom'] as const;
  return (
    <div className="space-y-4">
      <h1 className="h1">Search {q && <span className="text-slate-400">“{q}”</span>}</h1>
      {!q && <p className="muted">Type in the search bar above<span className="kbd-hint"> (press <kbd>/</kbd>)</span>. Try “Barcelona”, “Belmont”, “Brotherhood Podcast”, “Madison Square Garden”, or a hometown.</p>}
      {q && <p className="muted">{hits.length} matching facts{hits.length === 200 ? ' (showing first 200)' : ''}.</p>}
      {groups.map((g) => {
        const list = hits.filter((h) => h.group === g);
        if (!list.length) return null;
        return (
          <section key={g} className="card">
            <h2 className="h2 mb-2">{g} <span className="text-sm font-normal text-slate-400">({list.length})</span></h2>
            <ul className="divide-y divide-white/5">
              {list.map((h) => (
                <li key={h.id}>
                  <Link to={h.path} className="block rounded px-2 py-2 hover:bg-white/5">
                    <div className="text-xs text-slate-400"><Highlight text={h.title} terms={terms} /> {h.unverified && !h.missing && <span className="warn ml-1">⚠</span>}</div>
                    <div className={h.missing ? 'italic text-slate-500' : 'text-slate-100'}><Highlight text={h.text} terms={terms} /></div>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
