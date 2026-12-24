import React, { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, Ban, Download, FileDown, Loader2, Mail, Pencil, RefreshCw, ShieldCheck, ShieldAlert, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { DocStatusBadge, SignerStatusBadge } from './StatusBadge';
import {
  DOC_TYPE_LABELS, EVENT_LABELS, adminAction, deleteDraft, downloadViaSignedUrl, loadAudit, loadBundle, progressOf,
  type DocumentBundle, type SignuDocAuditEvent,
} from '../../services/signudoc';

interface Props {
  documentId: string;
  onBack: () => void;
  onEditDraft: (id: string) => void;
}

const fmt = (iso: string | null | undefined) => (iso ? new Date(iso).toLocaleString() : '');

const SignuDocDetail: React.FC<Props> = ({ documentId, onBack, onEditDraft }) => {
  const [bundle, setBundle] = useState<DocumentBundle | null>(null);
  const [audit, setAudit] = useState<SignuDocAuditEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [chain, setChain] = useState<{ valid: boolean; events: number; brokenAt: number | null } | null>(null);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [cancelReason, setCancelReason] = useState('');

  const refresh = useCallback(async () => {
    try {
      const [b, a] = await Promise.all([loadBundle(documentId), loadAudit(documentId)]);
      setBundle(b); setAudit(a);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not load the document.');
    } finally {
      setLoading(false);
    }
  }, [documentId]);

  useEffect(() => { void refresh(); }, [refresh]);

  const run = async (key: string, fn: () => Promise<unknown>, ok: string) => {
    setBusy(key);
    try { await fn(); toast.success(ok); await refresh(); }
    catch (e) { toast.error(e instanceof Error ? e.message : 'Action failed.'); }
    finally { setBusy(null); }
  };

  if (loading) return <div className="flex items-center justify-center gap-2 py-24 text-slate-500 font-bold"><Loader2 className="animate-spin" /> Loading…</div>;
  if (!bundle) return <div className="py-24 text-center font-bold text-slate-500">Document not found. <button className="underline" onClick={onBack}>Back</button></div>;

  const { document: doc, signers } = bundle;
  const progress = progressOf(signers);
  const pct = progress.total ? Math.round((progress.signed / progress.total) * 100) : 0;
  const open = doc.status === 'sent' || doc.status === 'in_progress';
  const nameOf = (id: string | null) => signers.find((s) => s.id === id)?.name;

  return (
    <div className="space-y-6">
      <button onClick={onBack} className="flex items-center gap-2 text-sm font-black text-slate-500 hover:text-slate-900"><ArrowLeft size={16} /> Back to documents</button>

      <div className="bg-white rounded-3xl border border-slate-200 shadow-sm p-6 md:p-8 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-3 flex-wrap"><h2 className="text-2xl font-black text-slate-900">{doc.title}</h2><DocStatusBadge status={doc.status} /></div>
            <p className="text-sm text-slate-500 font-bold mt-1">{DOC_TYPE_LABELS[doc.doc_type]} · {doc.signing_mode} signing · created {fmt(doc.created_at)}</p>
            {doc.description && <p className="text-sm text-slate-600 mt-2">{doc.description}</p>}
          </div>
          <div className="flex flex-wrap gap-2">
            {doc.status === 'draft' && <>
              <button onClick={() => onEditDraft(doc.id)} className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-teal-700 text-white text-xs font-black"><Pencil size={14} /> Continue editing</button>
              <button disabled={!!busy} onClick={() => { if (window.confirm('Delete this draft permanently?')) void run('del', async () => { await deleteDraft(doc.id); onBack(); }, 'Draft deleted.'); }} className="flex items-center gap-2 px-4 py-2.5 rounded-xl border border-rose-200 text-rose-700 text-xs font-black"><Trash2 size={14} /> Delete</button>
            </>}
            {doc.original_path && <button disabled={!!busy} onClick={() => run('orig', () => downloadViaSignedUrl(doc.id, 'original'), 'Opening original…')} className="flex items-center gap-2 px-4 py-2.5 rounded-xl border border-slate-300 text-slate-700 text-xs font-black"><FileDown size={14} /> Original PDF</button>}
            {doc.status === 'completed' && doc.final_path && <button disabled={!!busy} onClick={() => run('final', () => downloadViaSignedUrl(doc.id, 'final'), 'Opening signed PDF…')} className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 text-white text-xs font-black"><Download size={14} /> Signed PDF</button>}
            {doc.status === 'completed' && <button disabled={!!busy} onClick={() => { if (window.confirm('Regenerate the signed PDF and email it to all parties again?')) void run('regen', () => adminAction.regenerateFinal(doc.id), 'Signed PDF regenerated and shared.'); }} className="flex items-center gap-2 px-4 py-2.5 rounded-xl border border-slate-300 text-slate-700 text-xs font-black"><RefreshCw size={14} /> {doc.final_path ? 'Re-send signed copy' : 'Generate signed PDF'}</button>}
            {open && <button disabled={!!busy} onClick={() => setConfirmCancel(true)} className="flex items-center gap-2 px-4 py-2.5 rounded-xl border border-rose-200 text-rose-700 text-xs font-black"><Ban size={14} /> Cancel</button>}
          </div>
        </div>

        {doc.status !== 'draft' && (
          <div>
            <div className="flex justify-between text-xs font-black text-slate-500 mb-1.5"><span>{progress.signed} of {progress.total} signed</span><span>{pct}%</span></div>
            <div className="h-2.5 rounded-full bg-slate-100 overflow-hidden"><div className="h-full bg-emerald-500 transition-all" style={{ width: `${pct}%` }} /></div>
          </div>
        )}

        {doc.status === 'completed' && !doc.final_path && <div className="p-4 rounded-2xl bg-amber-50 text-amber-800 text-sm font-bold">All signatures are recorded, but the signed PDF is not stored yet. Use “Generate signed PDF”.</div>}
        {doc.expires_at && open && <p className="text-xs font-bold text-orange-700">Expires {fmt(doc.expires_at)}</p>}

        <dl className="grid sm:grid-cols-3 gap-4 text-xs">
          <div><dt className="font-black uppercase tracking-widest text-slate-400">Verification code</dt><dd className="font-mono font-black text-slate-800 mt-1">{doc.verification_code}</dd></div>
          <div className="sm:col-span-2 min-w-0"><dt className="font-black uppercase tracking-widest text-slate-400">Original SHA-256</dt><dd className="font-mono text-slate-700 mt-1 break-all">{doc.original_sha256 ?? 'Recorded when sent'}</dd></div>
          {doc.final_sha256 && <div className="sm:col-span-3 min-w-0"><dt className="font-black uppercase tracking-widest text-slate-400">Signed PDF SHA-256</dt><dd className="font-mono text-slate-700 mt-1 break-all">{doc.final_sha256}</dd></div>}
        </dl>
      </div>

      <div className="bg-white rounded-3xl border border-slate-200 shadow-sm p-6 md:p-8">
        <h3 className="text-sm font-black uppercase tracking-widest text-slate-500 mb-4">Recipients</h3>
        <div className="divide-y divide-slate-100">
          {signers.map((s) => (
            <div key={s.id} className="py-3 flex flex-wrap items-center gap-3">
              <div className="min-w-0 flex-1">
                <p className="text-sm font-black text-slate-900">{s.name} <span className="text-slate-400 font-bold">{s.role_label ? `· ${s.role_label}` : ''}</span></p>
                <p className="text-xs text-slate-500">{s.email}{s.kind === 'cc' ? ' · receives final copy' : doc.signing_mode === 'sequential' ? ` · order ${s.sign_order}` : ''}</p>
                {s.signed_at && <p className="text-xs text-emerald-700 font-bold">Signed {fmt(s.signed_at)} ({s.signature_type})</p>}
                {s.decline_reason && <p className="text-xs text-rose-700 font-bold">Declined: {s.decline_reason}</p>}
              </div>
              {s.kind === 'signer' && <SignerStatusBadge status={s.status} />}
              {open && s.kind === 'signer' && s.status !== 'signed' && s.status !== 'pending' && (
                <button disabled={!!busy} onClick={() => run(`re-${s.id}`, () => adminAction.resend(doc.id, s.id), `Invitation re-sent to ${s.email}.`)} className="flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-300 text-[11px] font-black text-slate-700 hover:bg-slate-50">{busy === `re-${s.id}` ? <Loader2 size={12} className="animate-spin" /> : <Mail size={12} />} Resend</button>
              )}
            </div>
          ))}
        </div>
      </div>

      <div className="bg-white rounded-3xl border border-slate-200 shadow-sm p-6 md:p-8">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <h3 className="text-sm font-black uppercase tracking-widest text-slate-500">Audit trail</h3>
          {doc.status !== 'draft' && (
            <button disabled={!!busy} onClick={() => run('chain', async () => setChain(await adminAction.verifyChain(doc.id)), 'Integrity check complete.')} className="flex items-center gap-2 px-4 py-2 rounded-xl bg-slate-900 text-white text-[11px] font-black">{busy === 'chain' ? <Loader2 size={12} className="animate-spin" /> : <ShieldCheck size={14} />} Verify integrity</button>
          )}
        </div>
        {chain && (
          <div className={`mb-4 p-4 rounded-2xl flex items-start gap-3 text-sm font-bold ${chain.valid ? 'bg-emerald-50 text-emerald-800' : 'bg-rose-50 text-rose-800'}`}>
            {chain.valid ? <ShieldCheck size={18} /> : <ShieldAlert size={18} />}
            {chain.valid ? `Audit chain intact: ${chain.events} events verified, none altered or removed.` : `TAMPERING DETECTED: the chain breaks at event #${chain.brokenAt}.`}
          </div>
        )}
        {audit.length === 0 ? <p className="text-sm text-slate-400 font-bold">No events yet. Events start when the document is sent.</p> : (
          <ol className="relative border-l-2 border-slate-200 ml-2 space-y-4">
            {audit.map((e) => (
              <li key={e.id} className="pl-5 relative">
                <span className={`absolute -left-[7px] top-1.5 w-3 h-3 rounded-full ${e.actor_type === 'signer' ? 'bg-teal-600' : e.actor_type === 'user' ? 'bg-indigo-600' : 'bg-slate-400'}`} />
                <p className="text-sm font-black text-slate-800">{EVENT_LABELS[e.event_type] ?? e.event_type}{nameOf(e.signer_id) ? ` · ${nameOf(e.signer_id)}` : ''}</p>
                <p className="text-xs text-slate-500">{fmt(e.created_at)} · {e.actor_label ?? e.actor_type}{e.ip ? ` · ${e.ip}` : ''}</p>
                <p className="text-[10px] font-mono text-slate-300 break-all">#{e.seq} {e.event_hash.slice(0, 24)}…</p>
              </li>
            ))}
          </ol>
        )}
      </div>

      {confirmCancel && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4" role="dialog" aria-modal="true">
          <div className="bg-white rounded-3xl p-6 w-full max-w-md space-y-4">
            <h3 className="text-lg font-black">Cancel this document?</h3>
            <p className="text-sm text-slate-600">All signing links stop working immediately and recipients who were already invited are notified.</p>
            <textarea value={cancelReason} onChange={(e) => setCancelReason(e.target.value)} placeholder="Reason (optional, kept in the audit trail)" maxLength={300} className="w-full px-4 py-3 rounded-xl border border-slate-200 text-sm" />
            <div className="flex justify-end gap-2">
              <button onClick={() => setConfirmCancel(false)} className="px-4 py-2.5 rounded-xl bg-slate-100 text-sm font-black">Keep it</button>
              <button onClick={() => { setConfirmCancel(false); void run('cancel', () => adminAction.cancel(doc.id, cancelReason), 'Document cancelled.'); }} className="px-4 py-2.5 rounded-xl bg-rose-600 text-white text-sm font-black">Cancel document</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default SignuDocDetail;
