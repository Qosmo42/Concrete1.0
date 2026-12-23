import { useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import {
  ArrowLeftRight,
  CheckCircle2,
  Eraser,
  FileDiff,
  GitCompareArrows,
  History as HistoryIcon,
  Play,
} from "lucide-react";
import { api, errorMessage, type CompareResult, type DiffKind, type HistoryItem } from "../lib/api";
import { useAsync } from "../lib/hooks";
import { formatDateTime, relativeTime, truncateMiddle } from "../lib/format";
import { formatDiffValue } from "../lib/json";
import { MethodBadge, StatusPill } from "../components/MethodBadge";
import { useToast } from "../components/Toast";
import { Button, EmptyState, ErrorBanner, PageHeader, Panel, PanelHeader, cx } from "../components/ui";

type CompareLocationState = { left?: string; right?: string } | null;

const KIND_STYLE: Record<DiffKind, { label: string; className: string }> = {
  added: { label: "added", className: "border-emerald-400/30 bg-emerald-400/10 text-emerald-200" },
  removed: { label: "removed", className: "border-rose-400/30 bg-rose-400/10 text-rose-200" },
  changed: { label: "changed", className: "border-amber-400/30 bg-amber-400/10 text-amber-200" },
  type_changed: { label: "type changed", className: "border-violet-400/30 bg-violet-400/10 text-violet-200" },
};

function lineClass(line: string): string {
  if (line.startsWith("+++") || line.startsWith("---")) return "text-mist-400";
  if (line.startsWith("+")) return "bg-emerald-400/8 text-emerald-200";
  if (line.startsWith("-")) return "bg-rose-400/8 text-rose-200";
  if (line.startsWith("@@")) return "text-signal-300";
  return "text-mist-300";
}

export default function Compare() {
  const toast = useToast();
  const location = useLocation();
  const navigate = useNavigate();
  const consumed = useRef(false);
  const initial = location.state as CompareLocationState;

  const [left, setLeft] = useState(initial?.left ?? "");
  const [right, setRight] = useState(initial?.right ?? "");
  const [leftNote, setLeftNote] = useState<string | null>(initial?.left ? "Response from Request Builder" : null);
  const [rightNote, setRightNote] = useState<string | null>(null);
  const [loadingSide, setLoadingSide] = useState<"left" | "right" | null>(null);
  const [comparing, setComparing] = useState(false);
  const [result, setResult] = useState<CompareResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  const history = useAsync((signal) => api.listHistory(30, 0, signal), []);

  // Consume the hand-off state once so a reload starts clean.
  useEffect(() => {
    if (consumed.current || !location.state) return;
    consumed.current = true;
    navigate(location.pathname, { replace: true, state: null });
  }, [location.state, location.pathname, navigate]);

  const historyItems: HistoryItem[] = useMemo(() => history.data?.items ?? [], [history.data]);

  const loadFromHistory = async (side: "left" | "right", historyId: number) => {
    setLoadingSide(side);
    try {
      const detail = await api.getHistory(historyId);
      if (side === "left") {
        setLeft(detail.response_body || "");
        setLeftNote(`#${detail.id} · ${detail.method} ${truncateMiddle(detail.url.replace(/^https?:\/\//, ""), 48)}`);
      } else {
        setRight(detail.response_body || "");
        setRightNote(`#${detail.id} · ${detail.method} ${truncateMiddle(detail.url.replace(/^https?:\/\//, ""), 48)}`);
      }
      setResult(null);
      setError(null);
    } catch (err) {
      toast.error("Could not load history entry", errorMessage(err));
    } finally {
      setLoadingSide(null);
    }
  };

  const swap = () => {
    setLeft(right);
    setRight(left);
    setLeftNote(rightNote);
    setRightNote(leftNote);
    setResult(null);
  };

  const clear = () => {
    setLeft("");
    setRight("");
    setLeftNote(null);
    setRightNote(null);
    setResult(null);
    setError(null);
  };

  const compare = async () => {
    setError(null);
    if (!left.trim() && !right.trim()) {
      setError("Add some content to at least one side before comparing.");
      return;
    }
    setComparing(true);
    try {
      const outcome = await api.compare({ left, right });
      setResult(outcome);
      toast.success(
        outcome.identical ? "Bodies are identical" : `${outcome.summary.total} ${outcome.summary.total === 1 ? "difference" : "differences"} found`,
        outcome.mode === "json" ? "Compared as structured JSON" : "Compared as plain text",
      );
    } catch (err) {
      const message = errorMessage(err);
      setError(message);
      toast.error("Comparison failed", message);
    } finally {
      setComparing(false);
    }
  };

  const panel = (side: "left" | "right") => {
    const value = side === "left" ? left : right;
    const note = side === "left" ? leftNote : rightNote;
    const setValue = side === "left" ? setLeft : setRight;
    const setNote = side === "left" ? setLeftNote : setRightNote;
    return (
      <Panel>
        <PanelHeader
          title={side === "left" ? "Left (baseline)" : "Right (candidate)"}
          subtitle={note ?? "Paste a response body or load one from history"}
          icon={side === "left" ? FileDiff : GitCompareArrows}
          actions={
            value ? (
              <Button
                size="xs"
                variant="ghost"
                onClick={() => {
                  setValue("");
                  setNote(null);
                  setResult(null);
                }}
              >
                Clear
              </Button>
            ) : null
          }
        />
        <div className="space-y-3 p-4">
          <div className="flex flex-wrap items-center gap-2">
            <label className="flex min-w-0 flex-1 items-center gap-2">
              <HistoryIcon className="h-3.5 w-3.5 shrink-0 text-mist-500" />
              <select
                className="select min-w-0 flex-1 text-[12px]"
                value=""
                disabled={history.loading || historyItems.length === 0 || loadingSide !== null}
                onChange={(event) => {
                  const id = Number(event.target.value);
                  if (id) void loadFromHistory(side, id);
                }}
                aria-label={`Load ${side} body from request history`}
              >
                <option value="">
                  {history.loading
                    ? "Loading history…"
                    : historyItems.length === 0
                      ? "No request history yet"
                      : loadingSide === side
                        ? "Loading stored response…"
                        : "Load response from history…"}
                </option>
                {historyItems.map((item) => (
                  <option key={item.id} value={item.id}>
                    #{item.id} · {item.method} {truncateMiddle(item.url.replace(/^https?:\/\//, ""), 38)} · {item.status_code ?? "error"} ·{" "}
                    {relativeTime(item.created_at)}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <textarea
            className="textarea min-h-[260px] font-mono text-[12px] leading-relaxed"
            spellCheck={false}
            value={value}
            placeholder={
              side === "left"
                ? '{\n  "id": 1042,\n  "status": "pending",\n  "total": 49.9\n}'
                : '{\n  "id": 1042,\n  "status": "paid",\n  "total": 49.9,\n  "paid_at": "2026-01-04T10:12:00Z"\n}'
            }
            onChange={(event) => {
              setValue(event.target.value);
              setNote(null);
              if (result) setResult(null);
            }}
            aria-label={side === "left" ? "Left body" : "Right body"}
          />
          <div className="flex items-center justify-between text-[11.5px] text-mist-500">
            <span>
              {value.length.toLocaleString()} {value.length === 1 ? "character" : "characters"}
            </span>
            <span>{value.trim() ? "Ready" : "Empty"}</span>
          </div>
        </div>
      </Panel>
    );
  };

  const summaryItems: { label: string; value: number; className: string }[] = result
    ? [
        { label: "Total", value: result.summary.total, className: "border-ink-700 bg-ink-850 text-mist-100" },
        { label: "Added", value: result.summary.added, className: "border-emerald-400/30 bg-emerald-400/10 text-emerald-200" },
        { label: "Removed", value: result.summary.removed, className: "border-rose-400/30 bg-rose-400/10 text-rose-200" },
        { label: "Changed", value: result.summary.changed, className: "border-amber-400/30 bg-amber-400/10 text-amber-200" },
        { label: "Type changed", value: result.summary.type_changed, className: "border-violet-400/30 bg-violet-400/10 text-violet-200" },
      ]
    : [];

  const unifiedLines = result?.unified_diff ? result.unified_diff.split("\n") : [];

  return (
    <div>
      <PageHeader
        title="API Comparison"
        subtitle="Compare two response bodies — for example before and after an API change, or two environments. JSON is diffed by path; anything else falls back to a line-by-line text diff."
        actions={
          <>
            <Button icon={ArrowLeftRight} onClick={swap} disabled={comparing || (!left && !right)}>
              Swap sides
            </Button>
            <Button icon={Eraser} onClick={clear} disabled={comparing || (!left && !right && !result)}>
              Clear both
            </Button>
            <Button variant="primary" icon={Play} loading={comparing} onClick={() => void compare()}>
              Compare
            </Button>
          </>
        }
      />

      <div className="grid gap-5 lg:grid-cols-2">
        {panel("left")}
        {panel("right")}
      </div>

      {error ? (
        <div className="mt-5">
          <ErrorBanner message={error} onRetry={() => void compare()} />
        </div>
      ) : null}

      <div className="mt-6">
        <Panel>
          <PanelHeader
            title="Comparison result"
            subtitle={
              result
                ? `${result.left_type} → ${result.right_type} · compared as ${result.mode === "json" ? "structured JSON" : "plain text"}`
                : "Run a comparison to see the differences"
            }
            icon={GitCompareArrows}
          />
          {comparing ? (
            <div className="flex items-center gap-3 px-5 py-12 text-[13px] text-mist-400">
              <span className="relative flex h-2.5 w-2.5">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-signal-400 opacity-60" />
                <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-signal-400" />
              </span>
              Comparing bodies…
            </div>
          ) : !result ? (
            <EmptyState
              icon={FileDiff}
              title="Nothing to show yet"
              description="Paste two response bodies above (or load them from request history) and press Compare. Identical bodies, added or removed fields, changed values and type changes are all highlighted."
            />
          ) : (
            <div className="space-y-5 p-4 sm:p-5">
              {result.identical ? (
                <div className="flex items-start gap-3 rounded-xl border border-emerald-400/30 bg-emerald-400/8 px-4 py-3.5">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-300" />
                  <div>
                    <p className="text-[13.5px] font-medium text-emerald-100">The two bodies are identical</p>
                    <p className="mt-0.5 text-[12.5px] leading-relaxed text-emerald-100/80">
                      No structural or textual differences were found. Both sides were interpreted as {result.left_type}.
                    </p>
                  </div>
                </div>
              ) : (
                <>
                  <div className="flex flex-wrap gap-2">
                    {summaryItems.map((item) => (
                      <span key={item.label} className={cx("inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[12px] font-medium", item.className)}>
                        {item.label}
                        <span className="font-mono">{item.value}</span>
                      </span>
                    ))}
                  </div>

                  {result.note ? (
                    <p className="rounded-xl border border-amber-400/25 bg-amber-400/8 px-3.5 py-2.5 text-[12.5px] leading-relaxed text-amber-200">{result.note}</p>
                  ) : null}
                  {result.truncated ? (
                    <p className="rounded-xl border border-amber-400/25 bg-amber-400/8 px-3.5 py-2.5 text-[12.5px] leading-relaxed text-amber-200">
                      The diff was truncated because the bodies are very large. Only the first differences are listed below.
                    </p>
                  ) : null}

                  {result.diffs.length > 0 ? (
                    <div className="overflow-hidden rounded-xl border border-ink-750/80">
                      <div className="scroll-thin max-h-[380px] overflow-auto">
                        <table className="table-base min-w-[640px]">
                          <thead>
                            <tr>
                              <th className="w-[26%]">Path</th>
                              <th className="w-[110px]">Kind</th>
                              <th>Left</th>
                              <th>Right</th>
                            </tr>
                          </thead>
                          <tbody>
                            {result.diffs.map((diff, index) => {
                              const style = KIND_STYLE[diff.kind] ?? KIND_STYLE.changed;
                              return (
                                <tr key={`${diff.path}-${diff.kind}-${index}`}>
                                  <td className="align-top font-mono text-[12px] text-mist-100">
                                    <span className="break-all">{diff.path}</span>
                                  </td>
                                  <td className="align-top">
                                    <span className={cx("inline-flex rounded-md border px-1.5 py-0.5 text-[10.5px] font-medium whitespace-nowrap", style.className)}>
                                      {style.label}
                                    </span>
                                  </td>
                                  <td className="align-top">
                                    <code className="block max-w-[260px] font-mono text-[11.5px] break-words whitespace-pre-wrap text-rose-200/90">
                                      {formatDiffValue(diff.left)}
                                    </code>
                                  </td>
                                  <td className="align-top">
                                    <code className="block max-w-[260px] font-mono text-[11.5px] break-words whitespace-pre-wrap text-emerald-200/90">
                                      {formatDiffValue(diff.right)}
                                    </code>
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  ) : null}
                </>
              )}

              {unifiedLines.length > 0 ? (
                <div>
                  <div className="mb-2 flex items-center justify-between">
                    <h3 className="text-[12.5px] font-semibold tracking-wide text-mist-300 uppercase">Unified diff</h3>
                    <span className="text-[11.5px] text-mist-500">Lines starting with + were added, − removed</span>
                  </div>
                  <pre className="code-surface scroll-thin max-h-[360px] overflow-auto p-0 font-mono text-[11.5px] leading-[1.65]">
                    <code className="block">
                      {unifiedLines.map((line, index) => (
                        <span key={index} className={cx("block px-4", lineClass(line))}>
                          {line || " "}
                        </span>
                      ))}
                    </code>
                  </pre>
                </div>
              ) : null}

              {result.left_type && result.mode === "json" && !result.identical ? (
                <p className="text-[11.5px] text-mist-500">
                  JSON paths use dot notation for objects and [index] for arrays — for example <code className="font-mono">items[0].price</code>.
                </p>
              ) : null}
            </div>
          )}
        </Panel>
      </div>

      {historyItems.length > 0 ? (
        <p className="mt-4 text-center text-[11.5px] text-mist-500">
          History entries store responses with secrets masked. Oldest shown: {formatDateTime(historyItems[historyItems.length - 1]?.created_at)} ·{" "}
          <span className="inline-flex items-center gap-1">
            <MethodBadge method={historyItems[0].method} size="sm" />
            <StatusPill code={historyItems[0].status_code} />
          </span>{" "}
          latest request
        </p>
      ) : null}
    </div>
  );
}
