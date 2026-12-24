import React, { useState } from 'react';
import { AlertTriangle, Check, CheckCircle2, Copy, Loader2, RefreshCw, ShieldAlert } from 'lucide-react';
import type { SetupStatus } from '../../services/signudoc';

interface Props {
  status: SetupStatus;
  checking: boolean;
  onRecheck: () => void;
}

const CopyBlock: React.FC<{ text: string }> = ({ text }) => {
  const [done, setDone] = useState(false);
  return (
    <div className="flex items-start gap-2 bg-slate-900 text-slate-100 rounded-xl px-4 py-3 font-mono text-xs">
      <code className="flex-1 whitespace-pre-wrap break-all">{text}</code>
      <button type="button" aria-label="Copy" onClick={() => { void navigator.clipboard?.writeText(text); setDone(true); setTimeout(() => setDone(false), 1500); }}
        className="shrink-0 p-1.5 rounded-lg hover:bg-white/10">{done ? <Check size={14} className="text-emerald-400" /> : <Copy size={14} />}</button>
    </div>
  );
};

const Step: React.FC<{ n: number; ok: boolean; title: string; children: React.ReactNode }> = ({ n, ok, title, children }) => (
  <li className={`rounded-2xl border p-5 space-y-3 ${ok ? 'border-emerald-200 bg-emerald-50/50' : 'border-amber-300 bg-amber-50/60'}`}>
    <div className="flex items-center gap-3">
      <span className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-black ${ok ? 'bg-emerald-600 text-white' : 'bg-amber-500 text-white'}`}>{ok ? <Check size={14} /> : n}</span>
      <h3 className="font-black text-slate-900">{title}</h3>
      <span className={`ml-auto text-[10px] font-black uppercase tracking-wide ${ok ? 'text-emerald-700' : 'text-amber-700'}`}>{ok ? 'Done' : 'Needed'}</span>
    </div>
    {!ok && <div className="text-sm text-slate-700 space-y-3">{children}</div>}
  </li>
);

/** Explains exactly which part of the SignuDoc backend is missing and how to install it. */
const SetupRequired: React.FC<Props> = ({ status, checking, onRecheck }) => {
  if (!status.access && status.database && status.functions) {
    return (
      <div className="bg-white rounded-3xl border border-slate-200 p-10 text-center space-y-3 max-w-xl mx-auto">
        <ShieldAlert className="mx-auto text-amber-600" size={36} />
        <h2 className="text-xl font-black">SignuDoc is not enabled for your role</h2>
        <p className="text-sm text-slate-600">Ask a CRM admin to grant access. Admin, Super Admin and BDM roles have it by default; any other role needs <b>Finance (read/write)</b> or <b>signudoc.write</b> ticked in its permissions.</p>
      </div>
    );
  }
  return (
    <div className="bg-white rounded-3xl border border-slate-200 shadow-sm p-6 md:p-8 space-y-6 max-w-3xl mx-auto">
      <div className="flex items-start gap-3">
        <AlertTriangle className="text-amber-500 shrink-0 mt-1" />
        <div>
          <h2 className="text-xl font-black text-slate-900">Finish setting up SignuDoc</h2>
          <p className="text-sm text-slate-600 mt-1">The SignuDoc screens are installed, but the backend is not in your Supabase project yet. This takes about five minutes and only needs to be done once.</p>
        </div>
      </div>
      <ol className="space-y-4">
        <Step n={1} ok={status.database} title="Install the database (tables, security rules, private storage bucket)">
          <p>Supabase Dashboard &rarr; <b>SQL Editor</b> &rarr; <b>New query</b>. Open the file below from the CRM project folder, paste <b>all</b> of it, and press <b>Run</b>. It is safe to run twice.</p>
          <CopyBlock text="supabase/SIGNUDOC_SETUP.sql" />
        </Step>
        <Step n={2} ok={status.functions} title="Deploy the three SignuDoc server functions and set the email secrets">
          <p>In a terminal opened in the CRM project folder (Windows PowerShell):</p>
          <CopyBlock text="powershell -ExecutionPolicy Bypass -File scripts\signudoc-deploy.ps1" />
          <p>macOS / Linux: <code className="bg-slate-100 px-1.5 py-0.5 rounded">bash scripts/signudoc-deploy.sh</code>. It signs in to Supabase, deploys <b>signudoc-admin</b>, <b>signudoc-sign</b>, <b>signudoc-verify</b>, and asks for your SMTP details (the password is typed hidden and never saved to a file).</p>
        </Step>
      </ol>
      <div className="flex items-center gap-3 flex-wrap">
        <button type="button" onClick={onRecheck} disabled={checking} className="flex items-center gap-2 px-5 py-3 rounded-xl bg-teal-700 text-white text-sm font-black hover:bg-teal-800 disabled:opacity-60">
          {checking ? <Loader2 size={16} className="animate-spin" /> : <RefreshCw size={16} />} Check again
        </button>
        {status.database && status.functions && <span className="flex items-center gap-1.5 text-sm font-black text-emerald-700"><CheckCircle2 size={16} /> Everything is installed</span>}
      </div>
    </div>
  );
};

export default SetupRequired;
