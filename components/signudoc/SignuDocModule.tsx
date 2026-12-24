import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { CheckCircle2, Clock, FilePlus2, FileSignature, Loader2, Search, XCircle } from 'lucide-react';
import { Toaster, toast } from 'sonner';
import SignuDocEditor from './SignuDocEditor';
import SignuDocDetail from './SignuDocDetail';
import { DocStatusBadge } from './StatusBadge';
import SetupRequired from './SetupRequired';
import { DOC_TYPE_LABELS, STATUS_LABELS, checkSetup, listDocuments, progressOf, type SetupStatus, type SignuDocListItem, type SignuDocStatus } from '../../services/signudoc';

type View = { name: 'list' } | { name: 'editor'; id: string | null } | { name: 'detail'; id: string };

const FILTERS: ('all' | SignuDocStatus)[] = ['all', 'draft', 'sent', 'in_progress', 'completed', 'declined', 'expired', 'cancelled'];

/** SignuDoc workspace inside the CRM: dashboard, editor wizard and document detail. */
const SignuDocModule: React.FC = () => {
  // The Agreement module hands a freshly prepared draft over through sessionStorage.
  const [view, setView] = useState<View>(() => {
    const id = window.sessionStorage.getItem('signudoc-open-document');
    return id ? { name: 'editor', id } : { name: 'list' };
  });
  useEffect(() => { window.sessionStorage.removeItem('signudoc-open-document'); }, []);
  const [docs, setDocs] = useState<SignuDocListItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<'all' | SignuDocStatus>('all');
  const [query, setQuery] = useState('');
  const [setup, setSetup] = useState<SetupStatus | null>(null);
  const [checking, setChecking] = useState(false);

  // Probes the backend (tables + Edge Functions) and, when installed, expires overdue documents.
  const verify = useCallback(async (): Promise<SetupStatus> => {
    setChecking(true);
    try {
      const status = await checkSetup();
      setSetup(status);
      return status;
    } finally {
      setChecking(false);
    }
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const status = await verify();
      if (!status.database) { setDocs([]); return; }
      setDocs(await listDocuments());
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not load documents.');
    } finally {
      setLoading(false);
    }
  }, [verify]);

  useEffect(() => { if (view.name === 'list') void load(); }, [view.name, load]);

  const stats = useMemo(() => ({
    total: docs.length,
    awaiting: docs.filter((d) => d.status === 'sent' || d.status === 'in_progress').length,
    completed: docs.filter((d) => d.status === 'completed').length,
    closed: docs.filter((d) => ['declined', 'expired', 'cancelled'].includes(d.status)).length,
  }), [docs]);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return docs.filter((d) => (filter === 'all' || d.status === filter) && (!q || d.title.toLowerCase().includes(q) || d.signers.some((s) => s.name.toLowerCase().includes(q) || s.email.toLowerCase().includes(q))));
  }, [docs, filter, query]);

  return (
    <div className="space-y-6">
      <Toaster richColors position="top-right" />
      {view.name === 'editor' && <SignuDocEditor documentId={view.id} onClose={() => setView({ name: 'list' })} onSent={(id) => setView({ name: 'detail', id })} />}
      {view.name === 'detail' && <SignuDocDetail documentId={view.id} onBack={() => setView({ name: 'list' })} onEditDraft={(id) => setView({ name: 'editor', id })} />}
      {view.name === 'list' && setup && (!setup.database || !setup.access) && (
        <SetupRequired status={setup} checking={checking} onRecheck={() => void load()} />
      )}
      {view.name === 'list' && setup && setup.database && !setup.functions && (
        <SetupRequired status={setup} checking={checking} onRecheck={() => void load()} />
      )}
      {view.name === 'list' && (!setup || (setup.database && setup.access)) && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="text-3xl font-black text-slate-900 tracking-tight flex items-center gap-3"><FileSignature className="text-teal-700" /> SignuDoc</h2>
              <p className="text-sm text-slate-500 font-bold mt-1">Prepare, send and track electronically signed MOUs and agreements.</p>
            </div>
            <button onClick={() => setView({ name: 'editor', id: null })} className="flex items-center gap-2 px-6 py-3.5 rounded-2xl bg-teal-700 text-white text-sm font-black shadow-lg shadow-teal-900/10 hover:bg-teal-800"><FilePlus2 size={18} /> New document</button>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            {[
              { label: 'Documents', value: stats.total, icon: <FileSignature size={18} />, tone: 'text-slate-700 bg-slate-100' },
              { label: 'Awaiting signature', value: stats.awaiting, icon: <Clock size={18} />, tone: 'text-amber-700 bg-amber-100' },
              { label: 'Completed', value: stats.completed, icon: <CheckCircle2 size={18} />, tone: 'text-emerald-700 bg-emerald-100' },
              { label: 'Declined / expired / cancelled', value: stats.closed, icon: <XCircle size={18} />, tone: 'text-rose-700 bg-rose-100' },
            ].map((s) => (
              <div key={s.label} className="bg-white rounded-2xl border border-slate-200 p-5 flex items-center gap-4">
                <div className={`w-11 h-11 rounded-xl flex items-center justify-center ${s.tone}`}>{s.icon}</div>
                <div><p className="text-2xl font-black text-slate-900">{s.value}</p><p className="text-[11px] font-bold text-slate-500 leading-tight">{s.label}</p></div>
              </div>
            ))}
          </div>

          <div className="bg-white rounded-3xl border border-slate-200 shadow-sm">
            <div className="p-4 md:p-5 flex flex-wrap items-center gap-3 border-b border-slate-100">
              <div className="relative flex-1 min-w-[220px]">
                <Search size={16} className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" />
                <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search title, signer name or email" className="w-full pl-11 pr-4 py-3 rounded-xl bg-slate-50 border border-slate-200 text-sm font-bold outline-none focus:ring-2 focus:ring-teal-500" />
              </div>
              <div className="flex flex-wrap gap-1.5">
                {FILTERS.map((f) => (
                  <button key={f} onClick={() => setFilter(f)} className={`px-3 py-2 rounded-xl text-[11px] font-black uppercase tracking-wide ${filter === f ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}`}>{f === 'all' ? 'All' : STATUS_LABELS[f]}</button>
                ))}
              </div>
            </div>

            {loading ? (
              <div className="flex items-center justify-center gap-2 py-20 text-slate-500 font-bold"><Loader2 className="animate-spin" /> Loading documents…</div>
            ) : visible.length === 0 ? (
              <div className="py-20 text-center">
                <FileSignature className="mx-auto text-slate-300 mb-3" size={40} />
                <p className="font-black text-slate-600">{docs.length ? 'No documents match your filters.' : 'No documents yet.'}</p>
                {!docs.length && <button onClick={() => setView({ name: 'editor', id: null })} className="mt-4 px-5 py-2.5 rounded-xl bg-teal-700 text-white text-sm font-black">Create your first document</button>}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left">
                  <thead><tr className="text-[10px] font-black uppercase tracking-widest text-slate-400"><th className="px-5 py-3">Document</th><th className="px-5 py-3">Status</th><th className="px-5 py-3">Progress</th><th className="px-5 py-3 hidden md:table-cell">Updated</th></tr></thead>
                  <tbody className="divide-y divide-slate-100">
                    {visible.map((d) => {
                      const p = progressOf(d.signers);
                      return (
                        <tr key={d.id} onClick={() => setView({ name: 'detail', id: d.id })} className="cursor-pointer hover:bg-slate-50">
                          <td className="px-5 py-4"><p className="text-sm font-black text-slate-900">{d.title}</p><p className="text-xs text-slate-500">{DOC_TYPE_LABELS[d.doc_type]} · {d.signers.filter((s) => s.kind === 'signer').map((s) => s.name).join(', ') || 'No signers yet'}</p></td>
                          <td className="px-5 py-4"><DocStatusBadge status={d.status} /></td>
                          <td className="px-5 py-4 text-sm font-black text-slate-700">{d.status === 'draft' ? '-' : `${p.signed}/${p.total}`}</td>
                          <td className="px-5 py-4 text-xs text-slate-500 font-bold hidden md:table-cell">{new Date(d.updated_at).toLocaleDateString()}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
};

export default SignuDocModule;