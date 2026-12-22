"use client";

import { useState } from "react";
import { Bot, Send, X } from "lucide-react";
import { api } from "@/lib/api";

interface Msg {
  role: "user" | "assistant";
  text: string;
  provider?: string;
}

const PROMPTS = [
  "Which pincodes cause most failures?",
  "What if 3 riders call in sick?",
  "Why was a high-risk order routed last?",
  "Show the cost breakdown per delivery",
];

export function OpsCopilot({ onDisruptionApplied }: { onDisruptionApplied?: () => void }) {
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [msgs, setMsgs] = useState<Msg[]>([
    {
      role: "assistant",
      text: "Ask me anything grounded in your active simulation — e.g. pincode hotspots, order routing reasons, fairness cost, or live what-if disruptions.",
      provider: "deterministic",
    },
  ]);

  const send = async (q: string) => {
    const trimmed = q.trim();
    if (!trimmed || busy) return;
    setMsgs((m) => [...m, { role: "user", text: trimmed }]);
    setInput("");
    setBusy(true);
    try {
      const res = await api.askCopilot(trimmed);
      setMsgs((m) => [...m, { role: "assistant", text: res.answer, provider: res.provider }]);
      if (res.intent === "what_if_disruption" && onDisruptionApplied) {
        onDisruptionApplied();
      }
    } catch (e) {
      setMsgs((m) => [
        ...m,
        { role: "assistant", text: `Error querying live state: ${(e as Error).message}` },
      ]);
    } finally {
      setBusy(false);
    }
  };

  if (!open) {
    return (
      <button
        onClick={() => setOpen(true)}
        className="fixed bottom-5 right-5 z-40 inline-flex items-center gap-2 rounded-full bg-[#0B3D91] hover:bg-[#082d6e] text-white px-5 py-3.5 text-sm font-extrabold shadow-2xl border-2 border-amber-400 transition"
      >
        <Bot className="w-5 h-5 text-amber-300" />
        Ask Ops Copilot
      </button>
    );
  }

  return (
    <div className="fixed bottom-5 right-5 z-40 w-[360px] max-w-[calc(100vw-2rem)] h-[460px] rounded-2xl border border-border bg-surface shadow-2xl flex flex-col overflow-hidden">
      <div className="flex items-center justify-between px-4 py-3 border-b border-border bg-surface-2">
        <div className="flex items-center gap-2">
          <Bot className="w-4 h-4 text-accent" />
          <div>
            <div className="text-sm font-semibold text-ink">Ops Copilot</div>
            <div className="text-[10px] text-muted">Grounded strictly in computed simulation data</div>
          </div>
        </div>
        <button onClick={() => setOpen(false)} className="p-1 rounded-lg hover:bg-surface text-muted">
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-3 space-y-2.5 text-xs">
        {msgs.map((m, i) => (
          <div
            key={i}
            className={`rounded-xl px-3 py-2 whitespace-pre-wrap leading-relaxed ${
              m.role === "user"
                ? "ml-8 bg-teal-600 text-white"
                : "mr-4 bg-surface-2 text-ink border border-border"
            }`}
          >
            {m.text}
            {m.provider && (
              <div className="mt-1 text-[10px] text-muted font-mono">source: {m.provider}</div>
            )}
          </div>
        ))}
        {busy && <div className="text-muted text-[11px] italic px-1">Computing from live run state…</div>}
      </div>

      <div className="px-3 pb-2 flex flex-wrap gap-1">
        {PROMPTS.map((p) => (
          <button
            key={p}
            onClick={() => send(p)}
            disabled={busy}
            className="rounded-lg border border-border bg-surface-2 hover:border-accent/50 px-2 py-1 text-[10px] text-muted hover:text-ink transition"
          >
            {p}
          </button>
        ))}
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          send(input);
        }}
        className="p-2.5 border-t border-border flex items-center gap-2"
      >
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Ask about failures, routes, or what-ifs…"
          className="flex-1 rounded-xl border border-border bg-surface-2 px-3 py-2 text-xs text-ink focus:outline-none focus:border-accent"
        />
        <button
          type="submit"
          disabled={busy || !input.trim()}
          className="rounded-xl bg-teal-600 hover:bg-teal-500 disabled:opacity-40 p-2 text-white"
        >
          <Send className="w-3.5 h-3.5" />
        </button>
      </form>
    </div>
  );
}
