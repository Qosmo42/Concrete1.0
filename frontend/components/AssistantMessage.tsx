import type { AssistantTurn, TimelineItem } from "@/lib/types";
import TokenStream from "./TokenStream";

function pretty(v: unknown) {
  return JSON.stringify(v, null, 2);
}

function liveText(item: Extract<TimelineItem, { kind: "generation" }>) {
  return item.tokens
    .filter((t) => !/^<\|.*\|>$/.test(t.text))
    .map((t) => t.text)
    .join("");
}

function TimelineEntry({ item, showTokens }: { item: TimelineItem; showTokens: boolean }) {
  switch (item.kind) {
    case "generation": {
      const isCall = item.tokens[0]?.text === "<|tool_call|>";
      return (
        <div className="rounded-lg border border-slate-200 bg-white p-3">
          <div className="mb-2 flex items-center justify-between text-[11px] uppercase tracking-wide text-slate-400">
            <span>
              Generation {item.phase + 1} · {isCall ? "tool call" : "text"}
            </span>
            <span>
              prompt {item.promptTokens} tok → +{item.tokens.length} tok
            </span>
          </div>
          {showTokens ? (
            <TokenStream tokens={item.tokens} />
          ) : (
            <p className="font-mono text-xs whitespace-pre-wrap text-slate-600">{liveText(item) || "…"}</p>
          )}
        </div>
      );
    }
    case "tool_call":
      return (
        <div className={`rounded-lg border p-3 ${item.valid === false ? "border-rose-300 bg-rose-50" : "border-indigo-200 bg-indigo-50"}`}>
          <div className="mb-1 flex items-center gap-2 text-xs font-semibold text-indigo-900">
            <span>🔧 Tool call</span>
            <code className="rounded bg-white/70 px-1.5 py-0.5">{item.name ?? "unparsed"}</code>
            <span
              className={`ml-auto rounded-full px-2 py-0.5 text-[10px] ${
                item.valid === false ? "bg-rose-200 text-rose-800" : "bg-emerald-200 text-emerald-800"
              }`}
            >
              {item.valid === false ? "rejected" : "validated"}
            </span>
          </div>
          {item.arguments && (
            <pre className="overflow-x-auto rounded bg-white/70 p-2 text-[11px] text-slate-700">{pretty(item.arguments)}</pre>
          )}
          <p className="mt-1 truncate font-mono text-[10px] text-slate-500" title={item.raw}>
            raw model output: {item.raw}
          </p>
        </div>
      );
    case "tool_result":
      return (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3">
          <div className="mb-1 text-xs font-semibold text-emerald-900">
            📦 Tool result from <code>{item.name}</code> → injected into the prompt
          </div>
          <pre className="max-h-48 overflow-auto rounded bg-white/70 p-2 text-[11px] text-slate-700">{pretty(item.result)}</pre>
        </div>
      );
    case "error":
      return (
        <div className="rounded-lg border border-rose-300 bg-rose-50 p-3 text-xs text-rose-800">
          <b>Error ({item.stage}):</b> {item.message}
        </div>
      );
    case "warning":
      return <div className="rounded-lg border border-amber-300 bg-amber-50 p-2 text-xs text-amber-800">⚠️ {item.message}</div>;
  }
}

export default function AssistantMessage({ turn, showTokens }: { turn: AssistantTurn; showTokens: boolean }) {
  const hasTools = turn.timeline.some((t) => t.kind === "tool_call");
  return (
    <div className="flex gap-3">
      <div className="mt-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-slate-900 text-xs font-bold text-white">
        AI
      </div>
      <div className="min-w-0 flex-1 space-y-2">
        {(showTokens || hasTools || turn.status === "streaming") && (
          <details open={turn.status === "streaming" || showTokens || hasTools} className="group">
            <summary className="cursor-pointer text-[11px] text-slate-400 select-none">
              Inside the model {turn.seconds !== undefined && `· ${turn.seconds.toFixed(2)}s`}
            </summary>
            <div className="mt-2 space-y-2">
              {turn.timeline.map((item, i) => (
                <TimelineEntry key={i} item={item} showTokens={showTokens} />
              ))}
            </div>
          </details>
        )}
        {turn.content && (
          <div className="rounded-2xl rounded-tl-sm bg-white px-4 py-3 text-sm shadow-sm ring-1 ring-slate-200 whitespace-pre-wrap">
            {turn.content}
          </div>
        )}
        {turn.status === "streaming" && !turn.content && (
          <div className="text-xs text-slate-400 animate-pulse">generating…</div>
        )}
      </div>
    </div>
  );
}
