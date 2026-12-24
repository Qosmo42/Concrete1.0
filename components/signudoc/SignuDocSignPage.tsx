import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, Clock, Download, FileSignature, Loader2, Lock, MailCheck, PenLine, XCircle } from 'lucide-react';
import { Toaster, toast } from 'sonner';
import PdfViewer from './PdfViewer';
import SignaturePad, { type SignatureValue } from './SignaturePad';
import { SignuDocApiError, signApi, type SignPageData } from '../../services/signudoc';
import { maskEmail } from '../../supabase/functions/_shared/signudoc-core';

const shell = (children: React.ReactNode) => (
  <div className="h-screen overflow-y-auto bg-slate-100">
    <Toaster richColors position="top-center" />
    <header className="bg-teal-800 text-white"><div className="max-w-5xl mx-auto px-5 py-4 flex items-center gap-3 font-black tracking-wide"><FileSignature size={20} /> WaruWenJo · SignuDoc</div></header>
    <main className="max-w-5xl mx-auto px-4 py-8">{children}</main>
  </div>
);

const Card: React.FC<{ icon: React.ReactNode; title: string; tone?: string; children?: React.ReactNode }> = ({ icon, title, tone = 'text-slate-700', children }) => (
  <div className="max-w-xl mx-auto bg-white rounded-3xl shadow-sm border border-slate-200 p-8 text-center space-y-3">
    <div className={`mx-auto w-14 h-14 rounded-2xl bg-slate-50 flex items-center justify-center ${tone}`}>{icon}</div>
    <h1 className="text-xl font-black text-slate-900">{title}</h1>
    <div className="text-sm text-slate-600 font-medium space-y-3">{children}</div>
  </div>
);

const today = () => new Date().toISOString().slice(0, 10);

const SignuDocSignPage: React.FC<{ token: string }> = ({ token }) => {
  const [data, setData] = useState<SignPageData | null>(null);
  const [invalid, setInvalid] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [code, setCode] = useState('');
  const [codeSent, setCodeSent] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [signature, setSignature] = useState<SignatureValue | null>(null);
  const [padOpen, setPadOpen] = useState(false);
  const [draftSig, setDraftSig] = useState<SignatureValue | null>(null);
  const [values, setValues] = useState<Record<string, string>>({});
  const [consent, setConsent] = useState(false);
  const [declining, setDeclining] = useState(false);
  const [reason, setReason] = useState('');
  const [done, setDone] = useState<null | { completed: boolean } | { declined: true }>(null);

  const load = useCallback(async () => {
    try {
      const d = await signApi.open(token);
      setData(d);
      setValues((prev) => {
        const next = { ...prev };
        for (const f of d.fields ?? []) {
          if (f.type !== 'signature' && next[f.id] === undefined) next[f.id] = f.type === 'name' ? d.signer.name : f.type === 'date' ? today() : '';
        }
        return next;
      });
    } catch (e) {
      setInvalid(e instanceof Error ? e.message : 'This signing link is not valid.');
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  const sendCode = async () => {
    setBusy(true);
    try { await signApi.requestOtp(token); setCodeSent(true); setCooldown(60); toast.success('Code sent. Check your inbox.'); }
    catch (e) {
      if (e instanceof SignuDocApiError && e.retryAfterSeconds) setCooldown(e.retryAfterSeconds);
      toast.error(e instanceof Error ? e.message : 'Could not send the code.');
    } finally { setBusy(false); }
  };
  const verify = async () => {
    setBusy(true);
    try { await signApi.verifyOtp(token, code.trim()); setCode(''); await load(); }
    catch (e) { toast.error(e instanceof Error ? e.message : 'Verification failed.'); }
    finally { setBusy(false); }
  };

  const fields = data?.fields ?? [];
  const missing = useMemo(() => {
    const m: string[] = [];
    if (fields.some((f) => f.type === 'signature') && !signature) m.push('Add your signature');
    for (const f of fields) if (f.type !== 'signature' && f.required && !(values[f.id] ?? '').trim()) m.push(`Fill the ${f.type} field`);
    return m;
  }, [fields, signature, values]);

  const submit = async () => {
    if (!signature) return void toast.error('Add your signature first.');
    if (!consent) return void toast.error('Please agree to sign electronically.');
    if (missing.length) return void toast.error(missing[0]);
    setBusy(true);
    try {
      const res = await signApi.submit(token, { signatureType: signature.kind, signatureDataUrl: signature.dataUrl, fieldValues: values, consent: true });
      setDone({ completed: res.completed });
    } catch (e) { toast.error(e instanceof Error ? e.message : 'Could not submit your signature.'); }
    finally { setBusy(false); }
  };
  const decline = async () => {
    setBusy(true);
    try { await signApi.decline(token, reason); setDone({ declined: true }); }
    catch (e) { toast.error(e instanceof Error ? e.message : 'Could not decline.'); }
    finally { setBusy(false); }
  };

  if (loading) return shell(<div className="flex items-center justify-center gap-2 py-24 text-slate-500 font-bold"><Loader2 className="animate-spin" /> Opening secure signing page…</div>);
  if (invalid || !data) return shell(<Card icon={<AlertTriangle />} tone="text-amber-600" title="Link not available"><p>{invalid ?? 'This signing link is invalid, expired or no longer active.'}</p><p>If you expected to sign a document, ask the sender to send you a new invitation.</p></Card>);

  if (done) {
    return shell('declined' in done
      ? <Card icon={<XCircle />} tone="text-rose-600" title="You declined to sign"><p>The sender has been notified. You can close this page.</p></Card>
      : <Card icon={<CheckCircle2 />} tone="text-emerald-600" title="Thank you, your signature is recorded"><p>{done.completed ? 'Everyone has now signed. The fully signed copy is being emailed to all parties.' : 'We will notify the remaining signers. You will receive the signed copy by email once everyone has signed.'}</p></Card>);
  }

  const title = data.document.title;
  switch (data.state) {
    case 'expired': return shell(<Card icon={<Clock />} tone="text-orange-600" title="This request has expired"><p><b>{title}</b> can no longer be signed. Please contact the sender for a new request.</p></Card>);
    case 'closed': return shell(<Card icon={<XCircle />} tone="text-rose-600" title="This document was closed"><p>Another signer declined, so <b>{title}</b> is no longer open for signing.</p></Card>);
    case 'declined': return shell(<Card icon={<XCircle />} tone="text-rose-600" title="You declined this document"><p>No further action is needed.</p></Card>);
    case 'waiting': return shell(<Card icon={<Clock />} tone="text-sky-600" title="Not your turn yet"><p><b>{title}</b> is signed in order. You will receive an email as soon as it is your turn.</p></Card>);
    case 'signed': return shell(<Card icon={<CheckCircle2 />} tone="text-emerald-600" title="You have already signed"><p>Your signature on <b>{title}</b> is recorded. Once every party has signed, the final copy will be emailed to you.</p></Card>);
    default: break;
  }

  const needsCode = data.state === 'verify' || (data.state === 'completed' && !data.pdfUrl);
  if (needsCode) {
    return shell(
      <Card icon={data.state === 'completed' ? <Download /> : <Lock />} tone="text-teal-700" title={data.state === 'completed' ? 'Get the signed copy' : 'Verify your email to open the document'}>
        <p><b>{title}</b>{data.document.message ? <><br /><span className="italic text-slate-500">“{data.document.message}”</span></> : null}</p>
        <p>We will email a 6-digit code to <b>{maskEmail(data.signer.email)}</b>. This confirms it is really you.</p>
        {!codeSent ? (
          <button onClick={sendCode} disabled={busy || cooldown > 0} className="px-6 py-3 rounded-xl bg-teal-700 text-white font-black disabled:opacity-50 flex items-center gap-2 mx-auto">{busy ? <Loader2 size={16} className="animate-spin" /> : <MailCheck size={16} />} Email me a code</button>
        ) : (
          <div className="space-y-3">
            <input inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} placeholder="000000" aria-label="6-digit code"
              className="w-48 mx-auto block text-center text-3xl tracking-[0.4em] font-black px-4 py-3 rounded-xl border-2 border-slate-200 focus:border-teal-600 outline-none" />
            <button onClick={verify} disabled={busy || code.length !== 6} className="px-6 py-3 rounded-xl bg-teal-700 text-white font-black disabled:opacity-50">{busy ? 'Checking…' : 'Verify and continue'}</button>
            <p className="text-xs text-slate-400">Didn’t get it? <button onClick={sendCode} disabled={busy || cooldown > 0} className="underline font-bold disabled:no-underline disabled:opacity-60">{cooldown > 0 ? `Resend in ${cooldown}s` : 'Send a new code'}</button></p>
          </div>
        )}
      </Card>,
    );
  }

  if (data.state === 'completed') {
    return shell(<Card icon={<CheckCircle2 />} tone="text-emerald-600" title="Fully signed"><p><b>{title}</b> has been signed by all parties.</p>{data.pdfUrl && <a href={data.pdfUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-emerald-600 text-white font-black"><Download size={16} /> Download signed PDF</a>}</Card>);
  }

  // state === 'ready'
  return shell(
    <div className="space-y-5 pb-40">
      <div className="bg-white rounded-3xl border border-slate-200 p-6">
        <h1 className="text-xl font-black text-slate-900">{title}</h1>
        <p className="text-sm text-slate-500 font-bold mt-1">Signing as {data.signer.name}{data.signer.roleLabel ? ` (${data.signer.roleLabel})` : ''}. Read the document, then complete the highlighted fields.</p>
        {data.document.message && <p className="mt-3 text-sm italic text-slate-600 border-l-4 border-teal-600 pl-3">{data.document.message}</p>}
      </div>

      <PdfViewer source={data.pdfUrl ? { url: data.pdfUrl } : null} onError={(m) => toast.error(m)} renderOverlay={(page) => (
        <>{fields.filter((f) => f.page === page).map((f) => {
          const style = { left: `${f.x * 100}%`, top: `${f.y * 100}%`, width: `${f.width * 100}%`, height: `${f.height * 100}%` };
          if (f.type === 'signature') {
            return (
              <button key={f.id} type="button" data-signudoc-field="signature" onClick={() => { setDraftSig(signature); setPadOpen(true); }} style={style}
                className={`absolute rounded-md border-2 flex items-center justify-center overflow-hidden transition ${signature ? 'border-emerald-500 bg-emerald-50/40' : 'border-teal-600 bg-teal-100/60 animate-pulse'}`}>
                {signature ? <img src={signature.dataUrl} alt="Your signature" className="max-h-full max-w-full object-contain" /> : <span className="flex items-center gap-1 text-[10px] font-black uppercase text-teal-800"><PenLine size={12} /> Sign here</span>}
              </button>
            );
          }
          return (
            <input key={f.id} style={style} value={values[f.id] ?? ''} readOnly={f.type === 'date'} maxLength={500}
              onChange={(e) => setValues((v) => ({ ...v, [f.id]: e.target.value }))} aria-label={f.label || f.type}
              placeholder={f.type === 'text' ? f.label || 'Type here' : f.type}
              className="absolute rounded-md border-2 border-teal-600 bg-teal-50/70 px-1 text-[11px] font-bold text-slate-900 outline-none focus:bg-white" />
          );
        })}</>
      )} />

      <div className="fixed bottom-0 inset-x-0 bg-white border-t border-slate-200 shadow-2xl">
        <div className="max-w-5xl mx-auto px-4 py-4 flex flex-wrap items-center gap-4">
          <label className="flex items-start gap-3 text-xs font-bold text-slate-700 flex-1 min-w-[260px] cursor-pointer">
            <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="mt-0.5 w-4 h-4 accent-teal-700" />
            I agree to use an electronic signature and that it has the same effect as my handwritten signature on this document.
          </label>
          <button onClick={() => setDeclining(true)} disabled={busy} className="px-4 py-3 rounded-xl text-xs font-black text-rose-700 hover:bg-rose-50">Decline</button>
          <button onClick={submit} disabled={busy} className="px-7 py-3.5 rounded-xl bg-emerald-600 text-white font-black disabled:opacity-50 flex items-center gap-2">{busy ? <Loader2 size={16} className="animate-spin" /> : <CheckCircle2 size={16} />} Finish &amp; sign</button>
          {missing.length > 0 && (
            <p className="w-full text-[11px] font-bold text-amber-700">
              To do: {[...new Set(missing)].join(' · ')}{' '}
              <button type="button" className="underline" onClick={() => document.querySelector('[data-signudoc-field]')?.scrollIntoView({ behavior: 'smooth', block: 'center' })}>Go to signature</button>
            </p>
          )}
        </div>
      </div>

      {padOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-label="Add your signature">
          <div className="bg-white rounded-3xl p-6 w-full max-w-lg space-y-4">
            <h2 className="text-lg font-black">Add your signature</h2>
            <SignaturePad defaultName={data.signer.name} onChange={setDraftSig} />
            <div className="flex justify-end gap-2">
              <button onClick={() => setPadOpen(false)} className="px-4 py-2.5 rounded-xl bg-slate-100 text-sm font-black">Cancel</button>
              <button onClick={() => { if (draftSig) { setSignature(draftSig); setPadOpen(false); } else toast.error('Create a signature first.'); }} className="px-5 py-2.5 rounded-xl bg-teal-700 text-white text-sm font-black">Use this signature</button>
            </div>
          </div>
        </div>
      )}
      {declining && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4" role="dialog" aria-modal="true">
          <div className="bg-white rounded-3xl p-6 w-full max-w-md space-y-4">
            <h2 className="text-lg font-black">Decline to sign?</h2>
            <p className="text-sm text-slate-600">The document will be closed for everyone and the sender will be told.</p>
            <textarea value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} placeholder="Reason (optional)" className="w-full px-4 py-3 rounded-xl border border-slate-200 text-sm" />
            <div className="flex justify-end gap-2">
              <button onClick={() => setDeclining(false)} className="px-4 py-2.5 rounded-xl bg-slate-100 text-sm font-black">Go back</button>
              <button onClick={decline} disabled={busy} className="px-4 py-2.5 rounded-xl bg-rose-600 text-white text-sm font-black">Decline</button>
            </div>
          </div>
        </div>
      )}
    </div>,
  );
};

export default SignuDocSignPage;