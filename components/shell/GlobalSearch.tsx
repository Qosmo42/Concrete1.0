import React, { useEffect, useId, useRef, useState } from 'react';
import { Loader2, Search, User } from 'lucide-react';
import { searchPatientLeadsWithDocuments } from '../../services/supabase';
import { setGlobalSearchPrefill } from '../../lib/globalSearch';

interface Hit {
  id: string;
  full_name: string | null;
  email: string | null;
  lead_code: string | null;
  treatment_interest: string | null;
}

/** Header search over patient leads (name, email, lead ID). Real data, keyboard accessible (combobox pattern). */
const GlobalSearch: React.FC = () => {
  const uid = useId();
  const listId = `${uid}-list`;
  const [query, setQuery] = useState('');
  const [hits, setHits] = useState<Hit[]>([]);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const box = useRef<HTMLDivElement>(null);
  const seq = useRef(0);
  const trimmed = query.trim();

  // debounced search; late responses from older queries are ignored
  useEffect(() => {
    if (trimmed.length < 2) { setHits([]); setLoading(false); setFailed(false); return; }
    const mine = ++seq.current;
    setLoading(true);
    const t = setTimeout(async () => {
      try {
        const res = await searchPatientLeadsWithDocuments(trimmed);
        if (mine !== seq.current) return;
        setFailed(!!res.error);
        setHits(res.error ? [] : (res.data as Hit[]));
        setActive(-1);
      } catch {
        if (mine === seq.current) { setFailed(true); setHits([]); }
      } finally {
        if (mine === seq.current) setLoading(false);
      }
    }, 250);
    return () => clearTimeout(t);
  }, [trimmed]);

  useEffect(() => {
    const onDown = (e: MouseEvent) => { if (box.current && !box.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, []);

  const go = (term: string) => {
    setGlobalSearchPrefill(term);
    setOpen(false);
    setQuery('');
    window.location.hash = '#/patient-leads';
  };
  const choose = (hit: Hit) => go(hit.full_name || hit.lead_code || trimmed);

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setOpen(true); setActive((a) => Math.min(hits.length - 1, a + 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => Math.max(-1, a - 1)); }
    else if (e.key === 'Enter') { e.preventDefault(); if (active >= 0 && hits[active]) choose(hits[active]); else if (trimmed.length >= 2) go(trimmed); }
    else if (e.key === 'Escape') { setOpen(false); }
  };

  const showPanel = open && trimmed.length >= 2;

  return (
    <div ref={box} className="relative w-full max-w-md">
      <label htmlFor={`${uid}-input`} className="sr-only">Search patient leads</label>
      <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" aria-hidden="true" />
      <input
        id={`${uid}-input`}
        type="search"
        role="combobox"
        aria-expanded={showPanel}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={active >= 0 ? `${uid}-opt-${active}` : undefined}
        autoComplete="off"
        value={query}
        onChange={(e) => { setQuery(e.target.value); setOpen(true); }}
        onFocus={() => setOpen(true)}
        onKeyDown={onKeyDown}
        placeholder="Search patient leads by name, email or lead ID"
        className="w-full pl-10 pr-10 py-2 rounded-xl bg-slate-100/70 border border-slate-200 text-sm text-slate-800 placeholder:text-slate-400 outline-none transition focus:bg-white focus:border-teal-500 focus:ring-4 focus:ring-teal-500/10"
      />
      {loading && <Loader2 size={16} className="absolute right-3.5 top-1/2 -translate-y-1/2 animate-spin text-slate-400" aria-hidden="true" />}

      {showPanel && (
        <div className="absolute left-0 right-0 top-full mt-2 z-50 rounded-xl bg-white border border-slate-200 shadow-xl overflow-hidden">
          <ul id={listId} role="listbox" aria-label="Patient lead results" className="max-h-80 overflow-auto py-1">
            {hits.map((h, i) => (
              <li key={h.id} id={`${uid}-opt-${i}`} role="option" aria-selected={i === active}
                onMouseEnter={() => setActive(i)} onMouseDown={(e) => { e.preventDefault(); choose(h); }}
                className={`flex items-center gap-3 px-3 py-2.5 cursor-pointer ${i === active ? 'bg-teal-50' : ''}`}>
                <span className="w-8 h-8 rounded-full bg-slate-100 text-slate-500 flex items-center justify-center flex-shrink-0"><User size={15} aria-hidden="true" /></span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold text-slate-800 truncate">{h.full_name || 'Unnamed lead'}</span>
                  <span className="block text-xs text-slate-500 truncate">{[h.lead_code, h.treatment_interest, h.email].filter(Boolean).join(' · ') || 'No details'}</span>
                </span>
              </li>
            ))}
          </ul>
          {!loading && !failed && hits.length === 0 && <p className="px-4 py-4 text-sm text-slate-500" role="status">No patient leads match “{trimmed}”.</p>}
          {failed && <p className="px-4 py-4 text-sm text-rose-600" role="alert">Search is unavailable right now. Try again in a moment.</p>}
          <button type="button" onMouseDown={(e) => { e.preventDefault(); go(trimmed); }} className="w-full text-left px-4 py-2.5 text-xs font-semibold text-teal-700 bg-slate-50 border-t border-slate-100 hover:bg-teal-50">
            Open Patient Leads filtered by “{trimmed}” &rarr;
          </button>
        </div>
      )}
    </div>
  );
};

export default GlobalSearch;
