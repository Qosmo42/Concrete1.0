import type { Check } from "@/lib/builder/steps";
import CopyButton from "./CopyButton";

/** A terminal command, an optional note, and the output you should see. */
export default function CommandBlock({ check }: { check: Check }) {
  const isComment = check.cmd.trim().startsWith("#");
  return (
    <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
      <div className="flex items-start gap-3 bg-slate-900 px-4 py-3">
        <pre className={`flex-1 overflow-x-auto font-mono text-[12.5px] leading-relaxed whitespace-pre ${isComment ? "text-slate-400" : "text-emerald-300"}`}>
          {isComment ? check.cmd : `$ ${check.cmd}`}
        </pre>
        {!isComment && <CopyButton text={check.cmd} />}
      </div>
      {check.note && <p className="border-b border-slate-100 px-4 py-2 text-xs text-slate-600">💡 {check.note}</p>}
      {check.expect && (
        <div className="px-4 py-2.5">
          <div className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-slate-400">Expected output</div>
          <pre className="overflow-x-auto font-mono text-[12px] leading-relaxed whitespace-pre text-slate-700">{check.expect}</pre>
        </div>
      )}
    </div>
  );
}
