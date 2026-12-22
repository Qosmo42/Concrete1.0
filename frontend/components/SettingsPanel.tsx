import type { Settings } from "@/lib/types";

export default function SettingsPanel({ value, onChange }: { value: Settings; onChange: (s: Settings) => void }) {
  const set = <K extends keyof Settings>(k: K, v: Settings[K]) => onChange({ ...value, [k]: v });
  return (
    <section className="rounded-xl border border-slate-200 bg-white p-4 text-xs">
      <h3 className="text-sm font-semibold">Generation</h3>
      <label className="mt-3 block text-slate-600">
        temperature <span className="float-right font-mono">{value.temperature.toFixed(2)}</span>
        <input type="range" min={0} max={1.5} step={0.05} value={value.temperature}
          onChange={(e) => set("temperature", Number(e.target.value))} className="w-full accent-slate-900" />
        <span className="text-[10px] text-slate-400">0 = always the most likely token (greedy)</span>
      </label>
      <label className="mt-2 block text-slate-600">
        top-k <span className="float-right font-mono">{value.top_k ?? "off"}</span>
        <input type="range" min={0} max={100} step={1} value={value.top_k ?? 0}
          onChange={(e) => set("top_k", Number(e.target.value) || null)} className="w-full accent-slate-900" />
        <span className="text-[10px] text-slate-400">sample only among the k most likely tokens</span>
      </label>
      <label className="mt-2 block text-slate-600">
        max new tokens <span className="float-right font-mono">{value.max_new_tokens}</span>
        <input type="range" min={16} max={256} step={8} value={value.max_new_tokens}
          onChange={(e) => set("max_new_tokens", Number(e.target.value))} className="w-full accent-slate-900" />
      </label>
      <label className="mt-3 flex items-center gap-2 text-slate-600">
        <input type="checkbox" checked={value.use_tools} onChange={(e) => set("use_tools", e.target.checked)} />
        execute tool calls
      </label>
      <label className="mt-1 flex items-center gap-2 text-slate-600">
        <input type="checkbox" checked={value.showTokens} onChange={(e) => set("showTokens", e.target.checked)} />
        show individual tokens &amp; probabilities
      </label>
    </section>
  );
}
