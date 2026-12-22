"use client";

import { useEffect, useRef, useState } from "react";
import { streamChat } from "@/lib/api";
import type { AgentEvent, AssistantTurn, Settings, Turn } from "@/lib/types";
import AssistantMessage from "./AssistantMessage";
import { TokenLegend } from "./TokenStream";

const EXAMPLES = [
  "What is 20% off $150?",
  "What courses do you offer?",
  "Explain proof of stake.",
  "How much does Smart Contract Security cost with a 25% discount?",
  "How do I prevent reentrancy attacks?",
  "Tell me about Kubernetes.",
];

// Apply one streamed event to the assistant turn being built.
function reduce(turn: AssistantTurn, e: AgentEvent): AssistantTurn {
  const timeline = [...turn.timeline];
  switch (e.type) {
    case "phase_start":
      timeline.push({ kind: "generation", phase: e.phase, promptTokens: e.prompt_tokens, tokens: [] });
      break;
    case "token": {
      const idx = timeline.findLastIndex((t) => t.kind === "generation");
      const gen = timeline[idx];
      if (gen && gen.kind === "generation")
        timeline[idx] = { ...gen, tokens: [...gen.tokens, { id: e.id, text: e.text, prob: e.prob }] };
      break;
    }
    case "tool_call":
      timeline.push({ kind: "tool_call", raw: e.raw, name: e.name, arguments: e.arguments, valid: e.valid });
      break;
    case "tool_result":
      timeline.push({ kind: "tool_result", name: e.name, result: e.result });
      break;
    case "error":
      timeline.push({ kind: "error", stage: e.stage, message: e.message });
      break;
    case "warning":
      timeline.push({ kind: "warning", message: e.message });
      break;
    case "final":
      return { ...turn, timeline, content: e.content };
    case "done":
      return { ...turn, timeline, status: "done" };
  }
  return { ...turn, timeline };
}

export default function ChatPanel({ settings, modelReady }: { settings: Settings; modelReady: boolean }) {
  const [turns, setTurns] = useState<Turn[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const bottom = useRef<HTMLDivElement>(null);
  const abort = useRef<AbortController | null>(null);

  // Braces matter: the effect must return nothing (or a cleanup function).
  // scrollIntoView() returns a Promise in newer browsers, so an expression-body
  // arrow would hand that Promise to React.
  useEffect(() => {
    bottom.current?.scrollIntoView({ behavior: "smooth" });
  }, [turns]);

  async function send(text: string) {
    const content = text.trim();
    if (!content || busy) return;
    setError(null);
    setInput("");
    const history = [...turns, { role: "user", content } as Turn];
    // only user text and final assistant answers are sent back as context
    const messages = history
      .filter((t) => t.content)
      .map((t) => ({ role: t.role, content: t.content }));
    const started = performance.now();
    setTurns([...history, { role: "assistant", content: "", timeline: [], status: "streaming" }]);
    setBusy(true);
    abort.current = new AbortController();

    const update = (fn: (t: AssistantTurn) => AssistantTurn) =>
      setTurns((prev) => {
        const copy = [...prev];
        const last = copy[copy.length - 1] as AssistantTurn;
        copy[copy.length - 1] = fn(last);
        return copy;
      });

    try {
      await streamChat(messages, settings, (e) => update((t) => reduce(t, e)), abort.current.signal);
      update((t) => ({ ...t, status: "done", seconds: (performance.now() - started) / 1000 }));
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setError(msg);
      update((t) => ({ ...t, status: "error", content: t.content || "⚠️ " + msg }));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex h-full flex-col">
      <div className="flex-1 space-y-5 overflow-y-auto p-6 scrollbar-thin">
        {turns.length === 0 && (
          <div className="mx-auto mt-10 max-w-xl text-center">
            <h2 className="text-xl font-semibold">Talk to a model you trained yourself</h2>
            <p className="mt-2 text-sm text-slate-500">
              Every answer is generated token by token by a tiny Transformer that started from random weights.
              Try one of these:
            </p>
            <div className="mt-5 flex flex-wrap justify-center gap-2">
              {EXAMPLES.map((ex) => (
                <button
                  key={ex}
                  onClick={() => send(ex)}
                  disabled={!modelReady || busy}
                  className="rounded-full border border-slate-300 bg-white px-3 py-1.5 text-xs hover:border-slate-900 disabled:opacity-40"
                >
                  {ex}
                </button>
              ))}
            </div>
          </div>
        )}
        {turns.map((t, i) =>
          t.role === "user" ? (
            <div key={i} className="flex justify-end">
              <div className="max-w-[80%] rounded-2xl rounded-tr-sm bg-slate-900 px-4 py-2.5 text-sm text-white whitespace-pre-wrap">
                {t.content}
              </div>
            </div>
          ) : (
            <AssistantMessage key={i} turn={t} showTokens={settings.showTokens} />
          ),
        )}
        <div ref={bottom} />
      </div>

      <div className="border-t border-slate-200 bg-white p-4">
        {settings.showTokens && (
          <div className="mb-2">
            <TokenLegend />
          </div>
        )}
        {error && <p className="mb-2 text-xs text-rose-600">{error}</p>}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            send(input);
          }}
          className="flex gap-2"
        >
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={modelReady ? "Ask about blockchain, courses or prices…" : "Train a model first (left panel)"}
            disabled={!modelReady}
            maxLength={2000}
            className="flex-1 rounded-xl border border-slate-300 px-4 py-2.5 text-sm outline-none focus:border-slate-900 disabled:bg-slate-100"
          />
          {busy ? (
            <button type="button" onClick={() => abort.current?.abort()} className="rounded-xl bg-rose-600 px-4 text-sm text-white">
              Stop
            </button>
          ) : (
            <button disabled={!modelReady || !input.trim()} className="rounded-xl bg-slate-900 px-5 text-sm text-white disabled:opacity-40">
              Send
            </button>
          )}
          <button type="button" onClick={() => setTurns([])} disabled={busy} className="rounded-xl border border-slate-300 px-3 text-sm text-slate-600">
            Clear
          </button>
        </form>
      </div>
    </div>
  );
}
