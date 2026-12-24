import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowLeft, ArrowRight, FileText, Loader2, Plus, Save, Send, Trash2, Upload, Wand2 } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '../../integrations/supabase/client';
import PdfViewer, { type PdfSource } from './PdfViewer';
import FieldPlacer, { SIGNER_COLORS } from './FieldPlacer';
import { generatePdfFromContent } from '../../lib/signudocPdf';
import { DOC_STARTERS } from '../../lib/signudocTemplates';
import { validateDraftForSend } from '../../supabase/functions/_shared/signudoc-core';
import { friendlyMessage, withTimeout } from '../../lib/signudocErrors';
import {
  DOC_TYPE_LABELS, MAX_PDF_BYTES, adminAction, createDraft, loadBundle, looksLikePdf, newId, saveSignersAndFields,
  updateDraft, uploadOriginalPdf,
  type DraftDetails, type DraftField, type DraftSigner, type SignuDocType, type SigningMode,
} from '../../services/signudoc';

interface Props {
  documentId?: string | null;
  onClose: () => void;
  onSent: (id: string) => void;
}

const STEPS = ['Document', 'Signers', 'Place fields', 'Review & send'];
const input = 'w-full px-4 py-3 rounded-xl border border-slate-200 focus:ring-2 focus:ring-teal-500 outline-none text-sm font-bold bg-white';
const label = 'block text-[11px] font-black uppercase tracking-widest text-slate-500 mb-1.5';

const blankSigner = (order: number): DraftSigner => ({ id: newId(), name: '', email: '', role_label: '', kind: 'signer', sign_order: order });

const SignuDocEditor: React.FC<Props> = ({ documentId, onClose, onSent }) => {
  const [docId] = useState<string>(documentId ?? newId());
  const [exists, setExists] = useState(!!documentId);
  const [step, setStep] = useState(0);
  const [loading, setLoading] = useState(!!documentId);
  const [busy, setBusy] = useState(false);

  const [title, setTitle] = useState('');
  const [docType, setDocType] = useState<SignuDocType>('mou');
  const [description, setDescription] = useState('');
  const [message, setMessage] = useState('');
  const [mode, setMode] = useState<SigningMode>('sequential');
  const [expires, setExpires] = useState('');
  const [source, setSource] = useState<'upload' | 'editor'>('upload');
  const [content, setContent] = useState('');
  const [signers, setSigners] = useState<DraftSigner[]>([blankSigner(1)]);
  const [fields, setFields] = useState<DraftField[]>([]);

  const [originalPath, setOriginalPath] = useState<string | null>(null);
  const [pendingBlob, setPendingBlob] = useState<Blob | null>(null);
  const [pdfSource, setPdfSource] = useState<PdfSource | null>(null);
  const [pageCount, setPageCount] = useState<number | null>(null);
  const [contentDirty, setContentDirty] = useState(false);

  // load an existing draft
  useEffect(() => {
    if (!documentId) return;
    let cancelled = false;
    (async () => {
      try {
        const b = await loadBundle(documentId);
        if (cancelled) return;
        if (b.document.status !== 'draft') { toast.error('Only drafts can be edited.'); onClose(); return; }
        const d = b.document;
        setTitle(d.title); setDocType(d.doc_type); setDescription(d.description ?? ''); setMessage(d.message ?? '');
        setMode(d.signing_mode); setSource(d.source); setContent(d.content_text ?? '');
        setExpires(d.expires_at ? d.expires_at.slice(0, 10) : ''); setOriginalPath(d.original_path); setPageCount(d.page_count);
        if (b.signers.length) setSigners(b.signers.map((s) => ({ id: s.id, name: s.name, email: s.email, role_label: s.role_label ?? '', kind: s.kind, sign_order: s.sign_order })));
        setFields(b.fields.map((f) => ({ id: f.id, signer_id: f.signer_id, field_type: f.field_type, page: f.page, x: f.x, y: f.y, width: f.width, height: f.height, required: f.required, label: f.label })));
        if (d.original_path) {
          const { url } = await adminAction.download(documentId, 'original');
          if (!cancelled) setPdfSource({ url });
        }
      } catch (e) {
        toast.error(e instanceof Error ? e.message : 'Could not load the draft.');
        onClose();
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [documentId]);

  const setNewPdf = useCallback(async (blob: Blob, pages: number | null) => {
    setPendingBlob(blob);
    setPdfSource({ data: await blob.arrayBuffer() });
    setPageCount(pages);
    setContentDirty(false);
    // fields on pages that no longer exist would be orphaned
    if (pages) setFields((f) => f.filter((x) => x.page <= pages));
  }, []);

  const onPickFile = async (file?: File) => {
    if (!file) return;
    if (file.size > MAX_PDF_BYTES) return void toast.error('The PDF is larger than 25 MB.');
    if (!(await looksLikePdf(file))) return void toast.error('That file is not a valid PDF.');
    await setNewPdf(file, null);
    if (!title.trim()) setTitle(file.name.replace(/\.pdf$/i, ''));
    toast.success('PDF ready. Continue to add signers.');
  };

  const generate = async () => {
    if (!title.trim()) return void toast.error('Give the document a title first.');
    if (!content.trim()) return void toast.error('Write some content first.');
    const { blob, pageCount: pages } = generatePdfFromContent(title.trim(), content);
    await setNewPdf(blob, pages);
    toast.success(`Generated a ${pages}-page PDF.`);
  };

  const signerOnly = useMemo(() => signers.filter((s) => s.kind === 'signer'), [signers]);

  const check = useMemo(
    () => validateDraftForSend(
      { title, original_path: originalPath || pendingBlob ? 'pending' : null },
      signers.map((s) => ({ ...s, status: 'pending' as const })),
      fields.map((f) => ({ id: f.id, signer_id: f.signer_id, field_type: f.field_type, required: f.required })),
    ),
    [title, originalPath, pendingBlob, signers, fields],
  );

  const persist = async (): Promise<boolean> => {
    if (!title.trim()) { toast.error('Title is required.'); return false; }
    if (!pdfSource) { toast.error('Upload a PDF or generate one from the editor first.'); return false; }
    if (source === 'editor' && contentDirty) { toast.error('You changed the text. Generate the PDF again first.'); return false; }
    setBusy(true);
    try {
      return await withTimeout((async () => {
      const { data: auth } = await supabase.auth.getUser();
      const userId = auth.user?.id;
      if (!userId) throw new Error('You are signed out. Please sign in again.');
      let path = originalPath;
      if (pendingBlob) {
        path = await uploadOriginalPdf(userId, pendingBlob);
        setOriginalPath(path);
        setPendingBlob(null);
      }
      const details: DraftDetails = {
        title: title.trim(), doc_type: docType, description: description.trim() || null, message: message.trim() || null,
        source, content_text: source === 'editor' ? content : null, signing_mode: mode,
        expires_at: expires ? new Date(`${expires}T23:59:59`).toISOString() : null,
        original_path: path, page_count: pageCount,
      };
      if (exists) await updateDraft(docId, details);
      else { await createDraft(docId, userId, details); setExists(true); }
      // Skip the blank starter row: the database rejects an empty email.
      const filled = signers.filter((s) => s.email.trim());
      const filledIds = new Set(filled.map((s) => s.id));
      await saveSignersAndFields(
        docId,
        filled.map((s) => ({ ...s, name: s.name.trim(), email: s.email.trim().toLowerCase(), role_label: s.role_label?.trim() || null })),
        fields.filter((f) => filledIds.has(f.signer_id)),
      );
      return true;
      })(), 90_000, 'Saving is taking too long. Check your connection and try again.');
    } catch (e) {
      toast.error(e instanceof Error ? friendlyMessage(e.message) : 'Could not save the draft.', { duration: 9000 });
      return false;
    } finally {
      setBusy(false);
    }
  };

  const saveDraft = async () => { if (await persist()) toast.success('Draft saved.'); };

  const next = async () => {
    if (step === 0) {
      if (!title.trim()) return void toast.error('Title is required.');
      if (!pdfSource) return void toast.error('Upload a PDF or generate one first.');
    }
    if (step === 1) {
      const errs = validateDraftForSend({ title, original_path: 'x' }, signers.map((s) => ({ ...s, status: 'pending' as const })), signerOnly.map((s) => ({ id: `${s.id}-tmp`, signer_id: s.id, field_type: 'signature' as const, required: true })));
      const blocking = errs.errors.filter((e) => !/signature field/.test(e));
      if (blocking.length) return void toast.error(blocking[0]);
    }
    if (step <= 2 && !(await persist())) return;
    setStep((s) => Math.min(3, s + 1));
  };

  const send = async () => {
    if (!check.ok) return void toast.error(check.errors[0]);
    if (!(await persist())) return;
    setBusy(true);
    try {
      const res = await withTimeout(adminAction.send(docId), 90_000, 'Sending is taking too long. The email server may be unreachable; check the SMTP secrets and try again.');
      toast.success(`Sent. Invitation emailed to ${res.notified.join(', ') || 'the first signer'}.`);
      onSent(docId);
    } catch (e) {
      toast.error(e instanceof Error ? friendlyMessage(e.message) : 'Could not send the document.', { duration: 9000 });
    } finally {
      setBusy(false);
    }
  };

  const updateSigner = (id: string, patch: Partial<DraftSigner>) => setSigners((list) => list.map((s) => (s.id === id ? { ...s, ...patch } : s)));
  const removeSigner = (id: string) => {
    setSigners((list) => list.filter((s) => s.id !== id));
    setFields((list) => list.filter((f) => f.signer_id !== id));
  };

  if (loading) return <div className="flex items-center justify-center gap-2 py-24 text-slate-500 font-bold"><Loader2 className="animate-spin" /> Loading draft…</div>;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4 flex-wrap">
        <button onClick={onClose} className="flex items-center gap-2 text-sm font-black text-slate-500 hover:text-slate-900"><ArrowLeft size={16} /> Back to documents</button>
        <div className="flex items-center gap-2">
          {STEPS.map((name, i) => (
            <button key={name} type="button" disabled={i > step} onClick={() => setStep(i)}
              className={`px-3 py-2 rounded-xl text-[11px] font-black uppercase tracking-wide ${i === step ? 'bg-teal-700 text-white' : i < step ? 'bg-teal-50 text-teal-800' : 'bg-slate-100 text-slate-400'}`}>
              {i + 1}. {name}
            </button>
          ))}
        </div>
      </div>

      <div className="bg-white rounded-3xl border border-slate-200 shadow-sm p-6 md:p-8">
        {step === 0 && (
          <div className="grid lg:grid-cols-2 gap-8">
            <div className="space-y-5">
              <div><label className={label}>Title *</label><input className={input} value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} placeholder="e.g. Partnership MOU - City Hospital" /></div>
              <div className="grid sm:grid-cols-2 gap-4">
                <div><label className={label}>Document type</label>
                  <select className={input} value={docType} onChange={(e) => setDocType(e.target.value as SignuDocType)}>
                    {Object.entries(DOC_TYPE_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                  </select></div>
                <div><label className={label}>Signing order</label>
                  <select className={input} value={mode} onChange={(e) => setMode(e.target.value as SigningMode)}>
                    <option value="sequential">Sequential (one after another)</option>
                    <option value="parallel">Parallel (everyone at once)</option>
                  </select></div>
              </div>
              <div><label className={label}>Internal description</label><input className={input} value={description} onChange={(e) => setDescription(e.target.value)} maxLength={300} /></div>
              <div><label className={label}>Message to signers (shown in the email)</label><textarea className={`${input} min-h-[80px]`} value={message} onChange={(e) => setMessage(e.target.value)} maxLength={600} /></div>
              <div><label className={label}>Expires on (optional)</label><input type="date" className={input} value={expires} min={new Date().toISOString().slice(0, 10)} onChange={(e) => setExpires(e.target.value)} /></div>
            </div>

            <div className="space-y-4">
              <div className="flex gap-2">
                <button type="button" onClick={() => setSource('upload')} className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-black ${source === 'upload' ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600'}`}><Upload size={14} /> Upload PDF</button>
                <button type="button" onClick={() => setSource('editor')} className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-black ${source === 'editor' ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600'}`}><FileText size={14} /> Write content</button>
              </div>
              {source === 'upload' ? (
                <label className="flex flex-col items-center justify-center gap-2 border-2 border-dashed border-slate-300 rounded-2xl p-10 text-center cursor-pointer hover:border-teal-500 hover:bg-teal-50/40 transition">
                  <Upload className="text-teal-700" />
                  <span className="font-black text-slate-700">Choose a PDF (max 25 MB)</span>
                  <span className="text-xs text-slate-500">{pdfSource ? 'A PDF is attached. Choose another to replace it.' : 'The file is checked and stored privately.'}</span>
                  <input type="file" accept="application/pdf" className="hidden" onChange={(e) => onPickFile(e.target.files?.[0])} />
                </label>
              ) : (
                <div className="space-y-3">
                  <div className="flex gap-2 flex-wrap">
                    {Object.entries(DOC_STARTERS).map(([k, v]) => (
                      <button key={k} type="button" onClick={() => { setContent(v.text); setContentDirty(true); }} className="px-3 py-1.5 rounded-lg bg-teal-50 text-teal-800 text-[11px] font-black hover:bg-teal-100">Insert: {v.label}</button>
                    ))}
                  </div>
                  <textarea className={`${input} font-mono min-h-[320px] text-xs`} value={content} onChange={(e) => { setContent(e.target.value); setContentDirty(true); }}
                    placeholder={'# Heading\n\nParagraph text...\n\n- Bullet point'} />
                  <p className="text-[11px] text-slate-500"># starts a heading, - starts a bullet, blank lines separate paragraphs. Latin characters only; upload a PDF for other scripts.</p>
                  <button type="button" onClick={generate} className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-teal-700 text-white text-xs font-black hover:bg-teal-800"><Wand2 size={14} /> Generate PDF{contentDirty && pdfSource ? ' (text changed)' : ''}</button>
                </div>
              )}
              {pdfSource && <p className="text-xs font-bold text-emerald-700">PDF attached{pageCount ? ` (${pageCount} pages)` : ''}.</p>}
            </div>
          </div>
        )}

        {step === 1 && (
          <div className="space-y-4">
            <p className="text-sm text-slate-600 font-bold">Add everyone who must sign, and anyone who should only receive the final signed copy (CC). {mode === 'sequential' ? 'Lower numbers sign first; equal numbers sign together.' : 'All signers are invited at once.'}</p>
            {signers.map((s, i) => (
              <div key={s.id} className="grid md:grid-cols-12 gap-3 items-end p-4 rounded-2xl bg-slate-50 border border-slate-200">
                <div className="md:col-span-1 flex items-center gap-2"><span className={`w-3 h-3 rounded-full ${SIGNER_COLORS[i % SIGNER_COLORS.length].dot}`} /><span className="text-xs font-black text-slate-500">#{i + 1}</span></div>
                <div className="md:col-span-3"><label className={label}>Name *</label><input className={input} value={s.name} onChange={(e) => updateSigner(s.id, { name: e.target.value })} maxLength={120} /></div>
                <div className="md:col-span-3"><label className={label}>Email *</label><input type="email" className={input} value={s.email} onChange={(e) => updateSigner(s.id, { email: e.target.value })} /></div>
                <div className="md:col-span-2"><label className={label}>Role</label><input className={input} value={s.role_label ?? ''} onChange={(e) => updateSigner(s.id, { role_label: e.target.value })} placeholder="e.g. Director" /></div>
                <div className="md:col-span-1"><label className={label}>Type</label>
                  <select className={input} value={s.kind} onChange={(e) => updateSigner(s.id, { kind: e.target.value as 'signer' | 'cc' })}><option value="signer">Signer</option><option value="cc">CC</option></select></div>
                <div className="md:col-span-1"><label className={label}>Order</label><input type="number" min={1} className={input} value={s.sign_order} disabled={mode === 'parallel' || s.kind === 'cc'} onChange={(e) => updateSigner(s.id, { sign_order: Math.max(1, parseInt(e.target.value) || 1) })} /></div>
                <div className="md:col-span-1 flex justify-end"><button type="button" aria-label="Remove recipient" onClick={() => removeSigner(s.id)} disabled={signers.length === 1} className="p-3 rounded-xl text-rose-600 hover:bg-rose-50 disabled:opacity-30"><Trash2 size={16} /></button></div>
              </div>
            ))}
            <button type="button" onClick={() => setSigners((l) => [...l, blankSigner(Math.max(0, ...l.map((x) => x.sign_order)) + 1)])} className="flex items-center gap-2 px-4 py-2.5 rounded-xl border-2 border-dashed border-slate-300 text-slate-600 text-xs font-black hover:border-teal-500 hover:text-teal-700"><Plus size={14} /> Add recipient</button>
          </div>
        )}

        {step === 2 && <FieldPlacer source={pdfSource} signers={signerOnly} fields={fields} onChange={setFields} />}

        {step === 3 && (
          <div className="grid lg:grid-cols-2 gap-8">
            <div className="space-y-4">
              <h3 className="text-lg font-black text-slate-900">{title || 'Untitled'}</h3>
              <dl className="text-sm space-y-2">
                <div className="flex justify-between"><dt className="text-slate-500 font-bold">Type</dt><dd className="font-black">{DOC_TYPE_LABELS[docType]}</dd></div>
                <div className="flex justify-between"><dt className="text-slate-500 font-bold">Signing order</dt><dd className="font-black capitalize">{mode}</dd></div>
                <div className="flex justify-between"><dt className="text-slate-500 font-bold">Pages</dt><dd className="font-black">{pageCount ?? 'n/a'}</dd></div>
                <div className="flex justify-between"><dt className="text-slate-500 font-bold">Expires</dt><dd className="font-black">{expires || 'Never'}</dd></div>
              </dl>
              <div className="space-y-2">
                {signers.map((s, i) => (
                  <div key={s.id} className="flex items-center gap-3 p-3 rounded-xl bg-slate-50 border border-slate-200">
                    <span className={`w-3 h-3 rounded-full ${SIGNER_COLORS[i % SIGNER_COLORS.length].dot}`} />
                    <div className="min-w-0 flex-1"><p className="text-sm font-black truncate">{s.name} <span className="text-slate-400 font-bold">{s.role_label ? `· ${s.role_label}` : ''}</span></p><p className="text-xs text-slate-500 truncate">{s.email}</p></div>
                    <span className="text-[10px] font-black uppercase text-slate-500">{s.kind === 'cc' ? 'CC' : `${fields.filter((f) => f.signer_id === s.id).length} fields${mode === 'sequential' ? ` · #${s.sign_order}` : ''}`}</span>
                  </div>
                ))}
              </div>
              {!check.ok && <div className="p-4 rounded-2xl bg-rose-50 text-rose-800 text-sm font-bold space-y-1">{check.errors.map((e) => <p key={e}>• {e}</p>)}</div>}
              <p className="text-xs text-slate-500">After sending, the document and its fields are locked. Each signer receives a private link and must verify a one-time code emailed to them.</p>
            </div>
            <div className="max-h-[560px] overflow-auto rounded-2xl bg-slate-100 p-3"><PdfViewer source={pdfSource} maxWidth={520} renderOverlay={(page) => (
              <>{fields.filter((f) => f.page === page).map((f) => {
                const idx = Math.max(0, signers.findIndex((s) => s.id === f.signer_id));
                return <div key={f.id} className={`absolute border-2 rounded-md ${SIGNER_COLORS[idx % SIGNER_COLORS.length].box}`} style={{ left: `${f.x * 100}%`, top: `${f.y * 100}%`, width: `${f.width * 100}%`, height: `${f.height * 100}%` }} />;
              })}</>
            )} /></div>
          </div>
        )}
      </div>

      <div className="flex items-center justify-between gap-3 flex-wrap">
        <button type="button" onClick={() => setStep((s) => Math.max(0, s - 1))} disabled={step === 0 || busy} className="flex items-center gap-2 px-5 py-3 rounded-xl bg-slate-100 text-slate-700 text-sm font-black disabled:opacity-40"><ArrowLeft size={16} /> Back</button>
        <div className="flex items-center gap-3">
          <button type="button" onClick={saveDraft} disabled={busy} className="flex items-center gap-2 px-5 py-3 rounded-xl border border-slate-300 text-slate-700 text-sm font-black hover:bg-slate-50 disabled:opacity-50">{busy ? <Loader2 className="animate-spin" size={16} /> : <Save size={16} />} Save draft</button>
          {step < 3 ? (
            <button type="button" onClick={next} disabled={busy} className="flex items-center gap-2 px-6 py-3 rounded-xl bg-teal-700 text-white text-sm font-black hover:bg-teal-800 disabled:opacity-50">Next <ArrowRight size={16} /></button>
          ) : (
            <button type="button" onClick={send} disabled={busy || !check.ok} className="flex items-center gap-2 px-6 py-3 rounded-xl bg-emerald-600 text-white text-sm font-black hover:bg-emerald-700 disabled:opacity-50">{busy ? <Loader2 className="animate-spin" size={16} /> : <Send size={16} />} Send for signature</button>
          )}
        </div>
      </div>
    </div>
  );
};

export default SignuDocEditor;