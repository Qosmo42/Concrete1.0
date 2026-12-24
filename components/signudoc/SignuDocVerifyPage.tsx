import React, { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, FileSignature, Loader2, Search, ShieldAlert, ShieldCheck, XCircle } from 'lucide-react';
import { Toaster } from 'sonner';
import { DOC_TYPE_LABELS, STATUS_LABELS, sha256OfBlob, verifyApi, type VerifyResult } from '../../services/signudoc';

type FileCheck = { name: string; hash: string; match: 'final' | 'original' | 'none' };

const SignuDocVerifyPage: React.FC<{ initialCode?: string }> = ({ initialCode = '' }) => {
  const [code, setCode] = useState(initialCode.toUpperCase());
  const [result, setResult] = useState<VerifyResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fileCheck, setFileCheck] = useState<FileCheck | null>(null);

  const run = useCallback(async (value: string) => {
    setLoading(true); setError(null); setResult(null); setFileCheck(null);
    try { setResult(await verifyApi(value.trim().toUpperCase())); }
    catch (e) { setError(e instanceof Error ? e.message : 'Verification failed.'); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { if (initialCode) void run(initialCode); }, [initialCode, run]);

  const onFile = async (file?: File) => {
    if (!file || !result?.found) return;
    const hash = await sha256OfBlob(file); // computed locally, the file is never uploaded
    setFileCheck({ name: file.name, hash, match: hash === result.finalSha256 ? 'final' : hash === result.originalSha256 ? 'original' : 'none' });
  };

  return (
    <div className="h-screen overflow-y-auto bg-slate-100">
      <Toaster richColors position="top-center" />
      <header className="bg-teal-800 text-white"><div className="max-w-3xl mx-auto px-5 py-4 flex items-center gap-3 font-black tracking-wide"><FileSignature size={20} /> WaruWenJo · SignuDoc verification</div></header>
      <main className="max-w-3xl mx-auto px-4 py-8 space-y-5">
        <form onSubmit={(e) => { e.preventDefault(); void run(code); }} className="bg-white rounded-3xl border border-slate-200 p-6 space-y-3">
          <label htmlFor="vcode" className="text-[11px] font-black uppercase tracking-widest text-slate-500">Verification code</label>
          <div className="flex gap-3">
            <input id="vcode" value={code} onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-F0-9]/g, '').slice(0, 12))} placeholder="12-character code" className="flex-1 px-4 py-3 rounded-xl border border-slate-200 font-mono font-black tracking-widest outline-none focus:ring-2 focus:ring-teal-500" />
            <button disabled={loading || code.length !== 12} className="px-6 py-3 rounded-xl bg-teal-700 text-white font-black disabled:opacity-50 flex items-center gap-2">{loading ? <Loader2 size={16} className="animate-spin" /> : <Search size={16} />} Verify</button>
          </div>
          <p className="text-xs text-slate-500">The code is printed on the certificate page of every signed document and in the completion email.</p>
        </form>

        {error && <div className="p-4 rounded-2xl bg-rose-50 text-rose-800 font-bold text-sm">{error}</div>}
        {result && !result.found && <div className="p-6 rounded-3xl bg-white border border-slate-200 text-center"><XCircle className="mx-auto text-rose-500 mb-2" /><p className="font-black">No document found for that code.</p></div>}

        {result?.found && (
          <div className="bg-white rounded-3xl border border-slate-200 p-6 space-y-5">
            <div className="flex items-start gap-3">
              {result.status === 'completed' ? <ShieldCheck className="text-emerald-600 shrink-0" size={28} /> : <ShieldAlert className="text-amber-600 shrink-0" size={28} />}
              <div><h1 className="text-xl font-black text-slate-900">{result.title}</h1>
                <p className="text-sm text-slate-500 font-bold">{result.docType ? DOC_TYPE_LABELS[result.docType] : ''} · {result.status ? STATUS_LABELS[result.status] : ''}{result.completedAt ? ` · completed ${new Date(result.completedAt).toLocaleString()}` : ''}</p></div>
            </div>
            <div className={`p-4 rounded-2xl text-sm font-bold ${result.auditChain?.valid ? 'bg-emerald-50 text-emerald-800' : 'bg-rose-50 text-rose-800'}`}>
              {result.auditChain?.valid ? `Audit trail intact: ${result.auditChain.events} recorded events, none altered or removed.` : 'The audit trail failed its integrity check. Do not rely on this document.'}
            </div>
            <div className="divide-y divide-slate-100">
              {result.signers?.map((s, i) => (
                <div key={i} className="py-3 flex items-center justify-between gap-3">
                  <div><p className="text-sm font-black">{s.name}</p><p className="text-xs text-slate-500">{s.roleLabel ?? ''}</p></div>
                  <div className="text-right text-xs font-bold">{s.status === 'signed' ? <span className="text-emerald-700 flex items-center gap-1 justify-end"><CheckCircle2 size={14} /> Signed {s.signedAt ? new Date(s.signedAt).toLocaleString() : ''}</span> : <span className="text-slate-500 capitalize">{s.status}</span>}</div>
                </div>
              ))}
            </div>
            <div className="space-y-2 text-xs">
              {result.finalSha256 && <div><p className="font-black uppercase tracking-widest text-slate-400">Signed PDF SHA-256</p><p className="font-mono break-all text-slate-700">{result.finalSha256}</p></div>}
              {result.originalSha256 && <div><p className="font-black uppercase tracking-widest text-slate-400">Original PDF SHA-256</p><p className="font-mono break-all text-slate-700">{result.originalSha256}</p></div>}
            </div>
            <div className="rounded-2xl border-2 border-dashed border-slate-300 p-5 space-y-2">
              <p className="text-sm font-black text-slate-800">Check a file you were given</p>
              <p className="text-xs text-slate-500">Choose the PDF. Its fingerprint is calculated in your browser and compared with the record. The file is not uploaded.</p>
              <input type="file" accept="application/pdf" onChange={(e) => onFile(e.target.files?.[0])} className="text-sm file:mr-3 file:px-4 file:py-2 file:rounded-xl file:border-0 file:bg-slate-900 file:text-white file:font-bold" />
              {fileCheck && (
                <div className={`p-3 rounded-xl text-sm font-bold ${fileCheck.match === 'none' ? 'bg-rose-50 text-rose-800' : 'bg-emerald-50 text-emerald-800'}`}>
                  {fileCheck.match === 'final' && `✓ ${fileCheck.name} is exactly the signed document on record.`}
                  {fileCheck.match === 'original' && `✓ ${fileCheck.name} matches the original, unsigned document that was sent for signature.`}
                  {fileCheck.match === 'none' && `✗ ${fileCheck.name} does NOT match this record. It has been modified or is a different file.`}
                </div>
              )}
            </div>
          </div>
        )}
      </main>
    </div>
  );
};

export default SignuDocVerifyPage;