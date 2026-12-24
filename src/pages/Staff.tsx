import FactRow from '../components/FactRow';
import { STAFF_FIELD_LABELS } from '../lib/categories';
import { useStore } from '../lib/store';
import { useState } from 'react';
import { Link } from 'react-router-dom';

export default function Staff() {
  const { ds, update } = useStore();
  const [newKey, setNewKey] = useState<Record<string, string>>({});
  return (
    <div className="space-y-4">
      <h1 className="h1">Coaching Staff</h1>
      <div className="grid gap-4 lg:grid-cols-2">
        {ds.staff.map((s) => (
          <section key={s.id} className="card">
            <div className="text-xs font-semibold uppercase tracking-wide text-blue-300">{s.role}</div>
            <div className="mb-2 flex items-start justify-between gap-2">
              <h2 className="h2">{s.name}</h2>
              <Link className="btn-ghost shrink-0 px-2 py-1 text-xs" to={`/typed?who=staff:${s.id}`}>⌨️ Typed quiz</Link>
            </div>
            {Object.entries(s.facts).map(([k, f]) => (
              <FactRow key={k} label={STAFF_FIELD_LABELS[k] ?? k} fact={f} editable onSave={(nf) => update((d) => { d.staff.find((x) => x.id === s.id)!.facts[k] = nf; })} />
            ))}
            <form className="mt-3 flex gap-2" onSubmit={(e) => { e.preventDefault(); const k = (newKey[s.id] ?? '').trim(); if (!k) return; update((d) => { d.staff.find((x) => x.id === s.id)!.facts[k.replace(/\s+/g, '_')] = { value: null, needsVerification: true }; }); setNewKey({ ...newKey, [s.id]: '' }); }}>
              <input className="input" placeholder="Add a fact field (e.g. Hometown, Previous job)" value={newKey[s.id] ?? ''} onChange={(e) => setNewKey({ ...newKey, [s.id]: e.target.value })} />
              <button className="btn-ghost">Add</button>
            </form>
          </section>
        ))}
      </div>
    </div>
  );
}
