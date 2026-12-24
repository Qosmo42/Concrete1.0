import { useState } from 'react';
import type { Fact } from '../types';
import { formatValue, isEmpty, parseValue } from '../lib/format';

interface Props {
  label: string;
  field?: string;
  fact: Fact;
  editable?: boolean;
  onSave?: (f: Fact) => void;
  /** Show the owner (e.g. player name) — used in Fill Missing list. */
  context?: React.ReactNode;
}

export function VerifyBadge({ fact }: { fact: Fact }) {
  if (isEmpty(fact.value)) return <span className="chip border-rose-400/40 bg-rose-500/10 text-rose-300">missing</span>;
  if (fact.needsVerification) return <span className="warn" title="Needs manual verification">⚠ verify</span>;
  return null;
}

export default function FactRow({ label, field, fact, editable, onSave, context }: Props) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState('');
  const [source, setSource] = useState('');
  const [verified, setVerified] = useState(false);

  const start = () => {
    setText(Array.isArray(fact.value) ? fact.value.join('\n') : fact.value == null ? '' : String(fact.value));
    setSource(fact.source ?? '');
    setVerified(!fact.needsVerification && !isEmpty(fact.value));
    setEditing(true);
  };
  const commit = () => {
    const value = parseValue(text, fact.value);
    onSave?.({ ...fact, value, source: source || undefined, needsVerification: isEmpty(value) ? true : !verified });
    setEditing(false);
  };

  return (
    <div className="group grid grid-cols-1 gap-1 border-b border-white/5 py-2 sm:grid-cols-[180px_1fr]">
      <div className="text-xs font-semibold uppercase tracking-wide text-slate-400">
        {context && <div className="mb-0.5 normal-case tracking-normal text-blue-300">{context}</div>}
        {label}
      </div>
      {editing ? (
        <div className="space-y-2">
          <textarea className="input min-h-[60px] font-mono" value={text} autoFocus onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) commit(); if (e.key === 'Escape') setEditing(false); }}
            placeholder="Value (one item per line for lists)" />
          <input className="input" value={source} onChange={(e) => setSource(e.target.value)} placeholder="Source (GoDuke, YouTube link, podcast ep…)" />
          <div className="flex flex-wrap items-center gap-3">
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={verified} onChange={(e) => setVerified(e.target.checked)} /> Verified</label>
            <button className="btn-primary" onClick={commit}>Save <kbd>⌘↵</kbd></button>
            <button className="btn-ghost" onClick={() => setEditing(false)}>Cancel</button>
          </div>
        </div>
      ) : (
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <span className={isEmpty(fact.value) ? 'italic text-slate-500' : 'text-slate-100'}>
              {isEmpty(fact.value) ? 'Not yet filled in' : formatValue(fact.value, field)}
            </span>{' '}
            <VerifyBadge fact={fact} />
            {fact.source && <div className="mt-0.5 text-[11px] text-slate-500">Source: {fact.source}</div>}
            {fact.note && <div className="mt-0.5 text-[11px] text-amber-300/80">Note: {fact.note}</div>}
          </div>
          {editable && <button className="btn-ghost shrink-0 px-2 py-1 text-xs opacity-60 group-hover:opacity-100" onClick={start}>Edit</button>}
        </div>
      )}
    </div>
  );
}
