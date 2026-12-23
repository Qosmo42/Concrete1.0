import { useEffect, useMemo, useState } from "react";
import { Clock, FileText, Inbox, TriangleAlert } from "lucide-react";
import type { KeyValue } from "../lib/api";
import { MASK } from "../lib/api";
import { formatBytes, formatDuration, formatDateTime } from "../lib/format";
import { formatMaybeJson, safeJsonParse } from "../lib/json";
import { JsonBlock } from "./CodeBlock";
import { StatusPill } from "./MethodBadge";
import { cx, EmptyState } from "./ui";

export interface ResponseLike {
  status_code: number | null;
  headers: KeyValue[];
  body: string;
  json_body?: unknown;
  content_type?: string;
  duration_ms?: number;
  size_bytes?: number;
  truncated?: boolean;
  error?: string | null;
  url?: string;
  received_at?: string;
  history_id?: number | null;
}

type Tab = "body" | "headers" | "raw";

function isJsonText(text: string): boolean {
  const trimmed = (text || "").trim();
  return trimmed.startsWith("{") || trimmed.startsWith("[");
}

export function ResponseViewer({
  response,
  emptyHint = "Send a request to see the response here.",
  maxHeight = "460px",
  compact = false,
}: {
  response: ResponseLike | null;
  emptyHint?: string;
  maxHeight?: string;
  compact?: boolean;
}) {
  const [tab, setTab] = useState<Tab>("body");

  useEffect(() => {
    setTab("body");
  }, [response]);

  const parsed = useMemo(() => {
    if (!response) return { json: null as unknown, looksJson: false };
    if (response.json_body !== undefined && response.json_body !== null) {
      return { json: response.json_body, looksJson: true };
    }
    if (isJsonText(response.body)) {
      const result = safeJsonParse(response.body);
      if (result.ok) return { json: result.value, looksJson: true };
    }
    return { json: null as unknown, looksJson: false };
  }, [response]);

  if (!response) {
    return (
      <EmptyState
        icon={Inbox}
        title="No response yet"
        description={emptyHint}
        compact
      />
    );
  }

  const headers = response.headers || [];
  const hasBody = (response.body || "").length > 0;
  const contentType = response.content_type || headers.find((h) => h.key.toLowerCase() === "content-type")?.value || "";

  return (
    <div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-ink-750/70 px-4 py-3">
        {response.error ? (
          <span className="inline-flex items-center gap-1.5 rounded-md border border-rose-500/30 bg-rose-500/10 px-2 py-0.5 text-[11.5px] font-semibold text-rose-300">
            <TriangleAlert className="h-3.5 w-3.5" />
            Request failed
          </span>
        ) : (
          <StatusPill code={response.status_code} />
        )}
        {typeof response.duration_ms === "number" && response.duration_ms > 0 ? (
          <span className="inline-flex items-center gap-1.5 font-mono text-[12px] text-mist-300">
            <Clock className="h-3.5 w-3.5 text-mist-500" />
            {formatDuration(response.duration_ms)}
          </span>
        ) : null}
        {typeof response.size_bytes === "number" && response.size_bytes > 0 ? (
          <span className="font-mono text-[12px] text-mist-300">{formatBytes(response.size_bytes)}</span>
        ) : null}
        {contentType ? (
          <span className="truncate font-mono text-[11.5px] text-mist-500">{contentType.split(";")[0]}</span>
        ) : null}
        {response.received_at ? (
          <span className="ml-auto text-[11.5px] text-mist-500" title={response.received_at}>
            {formatDateTime(response.received_at)}
          </span>
        ) : null}
      </div>

      {response.error ? (
        <div className="mx-4 mt-4 rounded-xl border border-rose-500/30 bg-rose-500/8 px-4 py-3 text-[13px] break-words text-rose-200">
          {response.error}
        </div>
      ) : null}

      {response.truncated ? (
        <div className="mx-4 mt-4 rounded-xl border border-amber-400/25 bg-amber-400/8 px-4 py-2.5 text-[12.5px] text-amber-200">
          The response was larger than the configured size limit and has been truncated.
        </div>
      ) : null}

      <div className={cx("flex items-center gap-1 px-3", compact ? "pt-2" : "pt-2")}>
        {(
          [
            ["body", "Body"],
            ["headers", `Headers (${headers.length})`],
            ["raw", "Raw"],
          ] as [Tab, string][]
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={cx(
              "rounded-md px-2.5 py-1.5 text-[12px] font-medium transition-colors",
              tab === key ? "bg-ink-750 text-mist-100" : "text-mist-400 hover:bg-ink-800 hover:text-mist-200",
            )}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="p-4">
        {tab === "body" ? (
          parsed.looksJson ? (
            <JsonBlock value={parsed.json} maxHeight={maxHeight} emptyLabel="Response body is empty." />
          ) : hasBody ? (
            <pre
              className="code-surface scroll-thin m-0 overflow-auto p-4 whitespace-pre-wrap text-mist-200"
              style={{ maxHeight }}
            >
              {response.body}
            </pre>
          ) : (
            <div className="code-surface flex items-center justify-center p-6 text-[12.5px] text-mist-500">
              {response.status_code === 204 ? "204 No Content — the server returned an empty body." : "Response body is empty."}
            </div>
          )
        ) : null}

        {tab === "headers" ? (
          headers.length === 0 ? (
            <p className="text-[12.5px] text-mist-500">No response headers were recorded.</p>
          ) : (
            <div className="scroll-thin overflow-auto rounded-xl border border-ink-750/80" style={{ maxHeight }}>
              <table className="table-base">
                <thead>
                  <tr>
                    <th>Header</th>
                    <th>Value</th>
                  </tr>
                </thead>
                <tbody>
                  {headers.map((header, index) => (
                    <tr key={`${header.key}-${index}`}>
                      <td className="font-mono text-[12px] break-all text-mist-100">{header.key}</td>
                      <td className={cx("font-mono text-[12px] break-all", header.masked || (header.value || "").includes(MASK) ? "text-amber-200" : "text-mist-300")}>
                        {header.value}
                        {header.masked || (header.value || "").includes(MASK) ? (
                          <span className="ml-2 text-[10.5px] text-amber-300/80">masked</span>
                        ) : null}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        ) : null}

        {tab === "raw" ? (
          <pre
            className="code-surface scroll-thin m-0 overflow-auto p-4 whitespace-pre-wrap text-mist-200"
            style={{ maxHeight }}
          >
            {hasBody ? formatMaybeJson(response.body) : "Response body is empty."}
          </pre>
        ) : null}
      </div>
    </div>
  );
}

export function responseFromHistory(detail: {
  status_code: number | null;
  duration_ms: number;
  size_bytes: number;
  error: string | null;
  response_headers: KeyValue[];
  response_body: string;
  response_content_type: string;
  created_at: string;
  url: string;
}): ResponseLike {
  return {
    status_code: detail.status_code,
    headers: detail.response_headers || [],
    body: detail.response_body || "",
    content_type: detail.response_content_type || "",
    duration_ms: detail.duration_ms,
    size_bytes: detail.size_bytes,
    error: detail.error,
    received_at: detail.created_at,
    url: detail.url,
  };
}

export function InlineMeta({ icon: Icon, children }: { icon: typeof FileText; children: React.ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-[12px] text-mist-400">
      <Icon className="h-3.5 w-3.5" />
      {children}
    </span>
  );
}
