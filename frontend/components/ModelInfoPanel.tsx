import { Fragment } from "react";
import type { ModelInfo } from "@/lib/types";

export default function ModelInfoPanel({ info, offline }: { info: ModelInfo | null; offline: boolean }) {
  if (offline)
    return (
      <section className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-xs text-rose-800">
        Cannot reach the API. Start it with <code className="font-mono">uvicorn api.main:app --port 8000</code>.
      </section>
    );
  if (!info) return <section className="rounded-xl border border-slate-200 bg-white p-4 text-xs text-slate-400">loading…</section>;

  const c = info.config;
  return (
    <section className="rounded-xl border border-slate-200 bg-white p-4">
      <h3 className="text-sm font-semibold">Model</h3>
      {!info.loaded ? (
        <p className="mt-2 text-xs text-slate-500">No trained model yet. Click “Train from random weights”.</p>
      ) : (
        <div className="mt-2 space-y-3 text-xs">
          <div className="text-2xl font-semibold tracking-tight">
            {((info.num_parameters ?? 0) / 1e6).toFixed(2)}M <span className="text-sm font-normal text-slate-500">parameters</span>
          </div>
          <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-slate-600">
            <span>layers</span><span className="text-right font-mono">{String(c?.n_layer)}</span>
            <span>heads</span><span className="text-right font-mono">{String(c?.n_head)}</span>
            <span>embedding dim</span><span className="text-right font-mono">{String(c?.n_embd)}</span>
            <span>context</span><span className="text-right font-mono">{String(c?.block_size)} tokens</span>
            <span>vocabulary</span><span className="text-right font-mono">{info.vocab_size?.toLocaleString()}</span>
            <span>trained steps</span><span className="text-right font-mono">{info.checkpoint?.step}</span>
            <span>val loss</span><span className="text-right font-mono">{info.checkpoint?.val_loss?.toFixed(3)}</span>
            <span>device</span><span className="text-right font-mono">{info.device}</span>
            <span>pretrained weights</span><span className="text-right font-mono text-emerald-700">none</span>
          </div>
          {info.parameter_breakdown && (
            <details>
              <summary className="cursor-pointer text-slate-500">Where are the parameters?</summary>
              <div className="mt-1 grid grid-cols-2 gap-x-3 font-mono text-[11px] text-slate-600">
                {Object.entries(info.parameter_breakdown).map(([k, v]) => (
                  <Fragment key={k}><span>{k}</span><span className="text-right">{v.toLocaleString()}</span></Fragment>
                ))}
              </div>
            </details>
          )}
        </div>
      )}
      <details className="mt-3 text-xs">
        <summary className="cursor-pointer text-slate-500">Registered tools ({info.tools.length})</summary>
        <ul className="mt-1 space-y-1">
          {info.tools.map((t) => (
            <li key={t.name}>
              <code className="font-mono text-indigo-700">
                {t.name}({Object.keys(t.parameters.properties).join(", ")})
              </code>
              <span className="text-slate-500"> — {t.description}</span>
            </li>
          ))}
        </ul>
      </details>
    </section>
  );
}
