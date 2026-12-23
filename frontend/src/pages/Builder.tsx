import { useCallback, useEffect, useMemo, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import {
  AlertTriangle,
  Braces,
  Clock,
  Copy,
  Eye,
  EyeOff,
  FolderPlus,
  History as HistoryIcon,
  ListTree,
  RefreshCw,
  Send,
  ShieldCheck,
  Trash2,
  Wand2,
  X,
} from "lucide-react";
import {
  api,
  ApiError,
  errorMessage,
  MASK,
  type EndpointDetail,
  type ExecutionResult,
  type HistoryDetail,
  type HistoryItem,
  type SavedRequest,
} from "../lib/api";
import { useAsync, useNow } from "../lib/hooks";
import { formatDuration, hostFromUrl, relativeTime, truncateMiddle } from "../lib/format";
import { copyText } from "../lib/download";
import { safeJsonParse } from "../lib/json";
import {
  draftFromEndpoint,
  draftFromHistory,
  draftFromSaved,
  emptyDraft,
  hasMaskedValues,
  HTTP_METHODS,
  isValidHttpUrl,
  previewUrl,
  toRequestPayload,
  type RequestDraft,
} from "../lib/request";
import { KeyValueEditor } from "../components/KeyValueEditor";
import { MethodBadge, StatusPill } from "../components/MethodBadge";
import { ResponseViewer, responseFromHistory, type ResponseLike } from "../components/ResponseViewer";
import { SaveToCollectionModal } from "../components/SaveToCollectionModal";
import { useToast } from "../components/Toast";
import { Button, ConfirmDialog, ErrorBanner, PageHeader, Panel, PanelHeader, cx } from "../components/ui";

type BuilderLocationState = {
  endpoint?: EndpointDetail;
  saved?: SavedRequest;
  draft?: RequestDraft;
} | null;

type EditorTab = "headers" | "query" | "body" | "auth";

const BODY_TYPES = [
  ["none", "None"],
  ["json", "JSON"],
  ["form", "Form"],
  ["raw", "Raw"],
] as const;

function initialDraft(state: BuilderLocationState): RequestDraft {
  if (state?.endpoint) return draftFromEndpoint(state.endpoint);
  if (state?.saved) return draftFromSaved(state.saved);
  if (state?.draft) return state.draft;
  return emptyDraft();
}

function resultToResponse(result: ExecutionResult): ResponseLike {
  return {
    status_code: result.status_code,
    headers: result.headers,
    body: result.body,
    json_body: result.json_body,
    content_type: result.content_type,
    duration_ms: result.duration_ms,
    size_bytes: result.size_bytes,
    truncated: result.truncated,
    url: result.url,
    received_at: result.received_at,
    history_id: result.history_id,
  };
}

function SecretInput({
  value,
  onChange,
  placeholder,
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
}) {
  const [visible, setVisible] = useState(false);
  return (
    <div className="relative">
      <input
        className="input input-mono pr-10"
        type={visible ? "text" : "password"}
        value={value}
        placeholder={placeholder}
        autoComplete="off"
        spellCheck={false}
        onChange={(event) => onChange(event.target.value)}
      />
      <button
        type="button"
        className="icon-btn absolute top-1/2 right-1 h-7 w-7 -translate-y-1/2"
        onClick={() => setVisible((current) => !current)}
        aria-label={visible ? "Hide value" : "Show value"}
        title={visible ? "Hide value" : "Show value"}
      >
        {visible ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
      </button>
    </div>
  );
}

export default function Builder() {
  const toast = useToast();
  const location = useLocation();
  const navigate = useNavigate();
  const now = useNow(30_000);

  const [draft, setDraft] = useState<RequestDraft>(() => initialDraft(location.state as BuilderLocationState));
  const [tab, setTab] = useState<EditorTab>("headers");
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState<ExecutionResult | null>(null);
  const [failure, setFailure] = useState<{ message: string; code: string } | null>(null);
  const [historyView, setHistoryView] = useState<HistoryDetail | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [copying, setCopying] = useState(false);
  const [copied, setCopied] = useState(false);
  const [saveOpen, setSaveOpen] = useState(false);
  const [clearOpen, setClearOpen] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [loadingHistoryId, setLoadingHistoryId] = useState<number | null>(null);

  const history = useAsync((signal) => api.listHistory(40, 0, signal), []);

  // Load requests handed over from the Explorer or Collections pages.
  useEffect(() => {
    const state = location.state as BuilderLocationState;
    if (!state) return;
    setDraft(initialDraft(state));
    setResult(null);
    setFailure(null);
    setHistoryView(null);
    setFormError(null);
    setTab(state.endpoint || state.saved ? (state.endpoint ? "headers" : "headers") : "headers");
    // Clear the navigation state so a refresh starts clean.
    navigate(location.pathname, { replace: true, state: null });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.key]);

  const patch = useCallback((partial: Partial<RequestDraft>) => {
    setDraft((current) => ({ ...current, ...partial }));
  }, []);

  const masked = useMemo(() => hasMaskedValues(draft), [draft]);
  const response: ResponseLike | null = historyView ? responseFromHistory(historyView) : result ? resultToResponse(result) : null;
  const queryActive = draft.query.filter((row) => row.key.trim() && row.enabled !== false).length;
  const headersActive = draft.headers.filter((row) => row.key.trim() && row.enabled !== false).length;

  const send = async () => {
    setFormError(null);
    if (!draft.url.trim()) {
      setFormError("Enter a request URL, for example https://api.example.com/v1/users.");
      return;
    }
    if (!isValidHttpUrl(draft.url.trim())) {
      setFormError("The URL must be an absolute http:// or https:// address.");
      return;
    }
    setSending(true);
    setFailure(null);
    setHistoryView(null);
    try {
      const payload = toRequestPayload(draft);
      const executed = await api.executeRequest(payload);
      setResult(executed);
      toast.success(`${executed.status_code} · ${formatDuration(executed.duration_ms)}`, `${executed.method} ${truncateMiddle(executed.url, 64)}`);
    } catch (error) {
      const code = error instanceof ApiError ? error.code : "error";
      const message = errorMessage(error);
      setResult(null);
      setFailure({ message, code });
      toast.error("Request failed", message);
    } finally {
      setSending(false);
      history.reload();
    }
  };

  const copyCurl = async () => {
    if (!draft.url.trim()) {
      setFormError("Enter a request URL first.");
      return;
    }
    setCopying(true);
    try {
      const generated = await api.generateCode({
        language: "curl",
        name: draft.name || "request",
        mode: "snippet",
        requests: [toRequestPayload(draft)],
      });
      const ok = await copyText(generated.content.trim());
      if (ok) {
        setCopied(true);
        window.setTimeout(() => setCopied(false), 1600);
        toast.success("cURL command copied", masked ? "Replace masked secrets before running it." : undefined);
      } else {
        toast.error("Clipboard unavailable", "Your browser blocked the copy action.");
      }
    } catch (error) {
      toast.error("Could not generate cURL", errorMessage(error));
    } finally {
      setCopying(false);
    }
  };

  const formatJsonBody = () => {
    const parsed = safeJsonParse(draft.body);
    if (parsed.ok) {
      patch({ body: JSON.stringify(parsed.value, null, 2) });
    } else {
      toast.error("Body is not valid JSON", parsed.error);
    }
  };

  const loadHistory = async (item: HistoryItem) => {
    setLoadingHistoryId(item.id);
    try {
      const detail = await api.getHistory(item.id);
      setDraft(draftFromHistory(detail));
      setHistoryView(detail);
      setResult(null);
      setFailure(null);
      setFormError(null);
      setTab("headers");
    } catch (error) {
      toast.error("Could not load history entry", errorMessage(error));
    } finally {
      setLoadingHistoryId(null);
    }
  };

  const removeHistory = async (item: HistoryItem) => {
    try {
      await api.deleteHistory(item.id);
      if (historyView?.id === item.id) setHistoryView(null);
      toast.success("History entry removed");
      history.reload();
    } catch (error) {
      toast.error("Could not remove history entry", errorMessage(error));
    }
  };

  const clearHistory = async () => {
    setClearing(true);
    try {
      const outcome = await api.clearHistory();
      setClearOpen(false);
      setHistoryView(null);
      toast.success("History cleared", `${outcome.deleted} ${outcome.deleted === 1 ? "entry" : "entries"} removed.`);
      history.reload();
    } catch (error) {
      toast.error("Could not clear history", errorMessage(error));
    } finally {
      setClearing(false);
    }
  };

  const tabButton = (key: EditorTab, label: string, count?: number) => (
    <button
      key={key}
      type="button"
      className={cx("tab", tab === key && "tab-active")}
      onClick={() => setTab(key)}
      role="tab"
      aria-selected={tab === key}
    >
      {label}
      {typeof count === "number" && count > 0 ? (
        <span className="rounded-full bg-ink-750 px-1.5 py-0.5 font-mono text-[10.5px] text-mist-300">{count}</span>
      ) : null}
    </button>
  );

  const targetError = failure ? (
    <div>
      <div className="flex flex-wrap items-center gap-2 border-b border-ink-750/70 px-4 py-3">
        <span className="inline-flex items-center gap-1.5 rounded-md border border-rose-500/30 bg-rose-500/10 px-2 py-0.5 font-mono text-[11px] font-semibold text-rose-300">
          {failure.code}
        </span>
        <span className="text-[12.5px] text-mist-500">The request did not complete.</span>
      </div>
      <div className="p-4">
        <ErrorBanner message={failure.message} />
        {failure.code === "blocked_target" ? (
          <p className="mt-3 text-[12.5px] leading-relaxed text-mist-400">
            APIXTRACT blocks localhost, private and reserved network targets by default. If you own or are authorized to test this host, enable
            private network testing in{" "}
            <a href="/settings" className="link">
              Settings
            </a>
            .
          </p>
        ) : null}
      </div>
    </div>
  ) : null;

  return (
    <div>
      <PageHeader
        title="Request Builder"
        subtitle="Compose HTTP requests, send them through the backend executor and inspect exactly what came back. Every execution is recorded in history with secrets masked."
        actions={
          <>
            <Button icon={Copy} onClick={copyCurl} loading={copying} disabled={!draft.url.trim()}>
              {copied ? "Copied" : "Copy as cURL"}
            </Button>
            <Button icon={FolderPlus} onClick={() => setSaveOpen(true)} disabled={!draft.url.trim()}>
              Save to collection
            </Button>
          </>
        }
      />

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_330px]">
        <div className="min-w-0 space-y-5">
          {/* Request editor */}
          <Panel>
            <div className="p-4 sm:p-5">
              <div className="flex flex-col gap-2.5 sm:flex-row">
                <select
                  className="select w-full font-mono text-[12.5px] font-semibold sm:w-[116px]"
                  value={draft.method}
                  onChange={(event) => patch({ method: event.target.value })}
                  aria-label="HTTP method"
                >
                  {HTTP_METHODS.map((method) => (
                    <option key={method} value={method}>
                      {method}
                    </option>
                  ))}
                </select>
                <div className="relative min-w-0 flex-1">
                  <input
                    className="input input-mono h-11 pr-3 pl-3 text-[13px] sm:h-9"
                    placeholder="https://api.example.com/v1/resource"
                    value={draft.url}
                    spellCheck={false}
                    autoComplete="off"
                    onChange={(event) => patch({ url: event.target.value })}
                    onKeyDown={(event) => {
                      if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) void send();
                    }}
                    aria-label="Request URL"
                  />
                </div>
                <Button variant="primary" className="h-11 sm:h-9 sm:px-5" icon={Send} loading={sending} onClick={send} disabled={!draft.url.trim()}>
                  Send
                </Button>
              </div>

              <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11.5px] text-mist-500">
                <span className="min-w-0 truncate font-mono" title={previewUrl(draft)}>
                  {draft.url.trim() ? `→ ${truncateMiddle(previewUrl(draft), 110)}` : "Enter a URL to begin. Ctrl/⌘ + Enter sends the request."}
                </span>
                {masked ? (
                  <span className="inline-flex items-center gap-1.5 text-amber-300">
                    <AlertTriangle className="h-3.5 w-3.5" />
                    Masked placeholders present
                  </span>
                ) : null}
              </div>

              {masked ? (
                <div className="mt-3 rounded-xl border border-amber-400/25 bg-amber-400/8 px-3.5 py-2.5 text-[12.5px] leading-relaxed text-amber-200">
                  This request carries masked values (<code className="font-mono">{MASK}</code>) restored from storage. APIXTRACT never keeps usable
                  credentials — replace them with real secrets before sending, or the placeholder text will be sent literally.
                </div>
              ) : null}

              {formError ? (
                <div className="mt-3 rounded-xl border border-rose-500/30 bg-rose-500/8 px-3.5 py-2.5 text-[12.5px] text-rose-200">{formError}</div>
              ) : null}
            </div>

            <div className="tabs" role="tablist" aria-label="Request sections">
              {tabButton("headers", "Headers", headersActive)}
              {tabButton("query", "Query params", queryActive)}
              {tabButton("body", "Body")}
              {tabButton("auth", "Authentication")}
            </div>

            <div className="p-4 sm:p-5">
              {tab === "headers" ? (
                <div>
                  <p className="mb-3 text-[12.5px] text-mist-500">
                    Custom headers sent with the request. Uncheck a row to keep it without sending it.
                  </p>
                  <KeyValueEditor
                    rows={draft.headers}
                    onChange={(headers) => patch({ headers })}
                    keyPlaceholder="Header name"
                    valuePlaceholder="Header value"
                    addLabel="Add header"
                    emptyLabel="No headers yet. Content-Type is set automatically for JSON bodies."
                  />
                </div>
              ) : null}

              {tab === "query" ? (
                <div>
                  <p className="mb-3 text-[12.5px] text-mist-500">
                    Query string parameters. APIXTRACT appends enabled rows to the URL when sending, generating code and copying as cURL.
                  </p>
                  <KeyValueEditor
                    rows={draft.query}
                    onChange={(query) => patch({ query })}
                    keyPlaceholder="Parameter"
                    valuePlaceholder="Value"
                    addLabel="Add parameter"
                    emptyLabel="No query parameters yet."
                  />
                </div>
              ) : null}

              {tab === "body" ? (
                <div>
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
                    <div className="inline-flex rounded-lg border border-ink-700/80 bg-ink-925/80 p-0.5" role="group" aria-label="Body type">
                      {BODY_TYPES.map(([value, label]) => (
                        <button
                          key={value}
                          type="button"
                          className={cx(
                            "rounded-md px-3 py-1.5 text-[12px] font-medium transition-colors",
                            draft.bodyType === value ? "bg-ink-750 text-mist-100 shadow-sm" : "text-mist-400 hover:text-mist-200",
                          )}
                          onClick={() => patch({ bodyType: value })}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                    {draft.bodyType === "json" ? (
                      <Button size="sm" variant="ghost" icon={Wand2} onClick={formatJsonBody} disabled={!draft.body.trim()}>
                        Format JSON
                      </Button>
                    ) : null}
                  </div>
                  {draft.bodyType === "none" ? (
                    <p className="rounded-xl border border-dashed border-ink-700 bg-ink-925/40 px-4 py-6 text-center text-[12.5px] text-mist-500">
                      This request will be sent without a body. Choose JSON, Form or Raw to add one.
                    </p>
                  ) : (
                    <>
                      <textarea
                        className="textarea min-h-[190px]"
                        value={draft.body}
                        spellCheck={false}
                        placeholder={
                          draft.bodyType === "json"
                            ? '{\n  "name": "Ada Lovelace",\n  "email": "ada@example.com"\n}'
                            : draft.bodyType === "form"
                              ? "grant_type=client_credentials&scope=read"
                              : "Raw request body"
                        }
                        onChange={(event) => patch({ body: event.target.value })}
                      />
                      <p className="mt-2 text-[11.5px] text-mist-500">
                        {draft.bodyType === "json"
                          ? "Sent with Content-Type: application/json. The backend validates the JSON before sending."
                          : draft.bodyType === "form"
                            ? "Sent as application/x-www-form-urlencoded. Use key=value&key2=value2 or a flat JSON object."
                            : "Sent verbatim as the request body."}
                      </p>
                    </>
                  )}
                </div>
              ) : null}

              {tab === "auth" ? (
                <div className="space-y-4">
                  <div className="grid gap-3 sm:grid-cols-[200px_minmax(0,1fr)] sm:items-start">
                    <label className="block">
                      <span className="label">Auth type</span>
                      <select className="select" value={draft.auth.type} onChange={(event) => patch({ auth: { ...draft.auth, type: event.target.value as RequestDraft["auth"]["type"] } })}>
                        <option value="none">No authentication</option>
                        <option value="bearer">Bearer token</option>
                        <option value="basic">Basic (username / password)</option>
                        <option value="api_key">API key</option>
                      </select>
                    </label>
                    <div className="rounded-xl border border-ink-750/80 bg-ink-925/50 px-4 py-3 text-[12.5px] leading-relaxed text-mist-400">
                      <ShieldCheck className="mb-1 h-4 w-4 text-signal-300" />
                      Credentials entered here are used only for this send, code generation and cURL export. They are never written to the database.
                    </div>
                  </div>

                  {draft.auth.type === "bearer" ? (
                    <label className="block">
                      <span className="label">Token</span>
                      <SecretInput value={draft.auth.token} onChange={(token) => patch({ auth: { ...draft.auth, token } })} placeholder="Paste bearer token — sent as Authorization: Bearer …" />
                    </label>
                  ) : null}

                  {draft.auth.type === "basic" ? (
                    <div className="grid gap-3 sm:grid-cols-2">
                      <label className="block">
                        <span className="label">Username</span>
                        <input className="input input-mono" value={draft.auth.username} autoComplete="off" onChange={(event) => patch({ auth: { ...draft.auth, username: event.target.value } })} />
                      </label>
                      <label className="block">
                        <span className="label">Password</span>
                        <SecretInput value={draft.auth.password} onChange={(password) => patch({ auth: { ...draft.auth, password } })} />
                      </label>
                    </div>
                  ) : null}

                  {draft.auth.type === "api_key" ? (
                    <div className="grid gap-3 sm:grid-cols-[1fr_1.3fr_130px]">
                      <label className="block">
                        <span className="label">Key name</span>
                        <input className="input input-mono" value={draft.auth.api_key_name} onChange={(event) => patch({ auth: { ...draft.auth, api_key_name: event.target.value } })} placeholder="X-API-Key" />
                      </label>
                      <label className="block">
                        <span className="label">Key value</span>
                        <SecretInput value={draft.auth.api_key_value} onChange={(api_key_value) => patch({ auth: { ...draft.auth, api_key_value } })} />
                      </label>
                      <label className="block">
                        <span className="label">Add to</span>
                        <select className="select" value={draft.auth.api_key_in} onChange={(event) => patch({ auth: { ...draft.auth, api_key_in: event.target.value as "header" | "query" } })}>
                          <option value="header">Header</option>
                          <option value="query">Query</option>
                        </select>
                      </label>
                    </div>
                  ) : null}

                  {draft.auth.type === "none" ? (
                    <p className="text-[12.5px] text-mist-500">
                      No authentication will be applied. You can still send Authorization, Cookie or API-key headers manually from the Headers tab.
                    </p>
                  ) : null}
                </div>
              ) : null}
            </div>
          </Panel>

          {/* Response */}
          <Panel>
            <PanelHeader
              title="Response"
              subtitle={
                historyView
                  ? `Stored response from history entry #${historyView.id}`
                  : result
                    ? `${result.method} ${truncateMiddle(result.url, 70)}`
                    : "Results appear here after you send the request"
              }
              icon={Braces}
              actions={
                historyView ? (
                  <Button size="sm" variant="ghost" icon={X} onClick={() => setHistoryView(null)}>
                    Dismiss stored response
                  </Button>
                ) : response && !failure ? (
                  <Button size="sm" variant="ghost" icon={ListTree} onClick={() => navigate("/compare", { state: { left: response.body } })}>
                    Compare response
                  </Button>
                ) : null
              }
            />
            {sending ? (
              <div className="flex items-center gap-3 px-5 py-10 text-[13px] text-mist-400">
                <span className="relative flex h-2.5 w-2.5">
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-signal-400 opacity-60" />
                  <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-signal-400" />
                </span>
                Sending {draft.method} {hostFromUrl(draft.url) || "request"}…
              </div>
            ) : failure ? (
              targetError
            ) : response ? (
              <ResponseViewer response={response} maxHeight="480px" />
            ) : (
              <ResponseViewer
                response={null}
                emptyHint="Set a method and URL above, then press Send (or Ctrl/⌘ + Enter). Status, timing, headers and the parsed body will show up here."
              />
            )}
          </Panel>
        </div>

        {/* History */}
        <aside className="min-w-0">
          <Panel className="xl:sticky xl:top-6">
            <PanelHeader
              title="History"
              subtitle={history.data ? `${history.data.total} recorded ${history.data.total === 1 ? "request" : "requests"}` : "Recent executions"}
              icon={HistoryIcon}
              actions={
                <>
                  <Button size="xs" variant="ghost" icon={RefreshCw} onClick={history.reload} loading={history.loading} aria-label="Refresh history" />
                  <Button size="xs" variant="ghost" icon={Trash2} onClick={() => setClearOpen(true)} disabled={!history.data || history.data.total === 0}>
                    Clear
                  </Button>
                </>
              }
            />
            {history.error ? (
              <div className="p-4">
                <ErrorBanner message={history.error} onRetry={history.reload} />
              </div>
            ) : history.loading && !history.data ? (
              <div className="px-5 py-8 text-center text-[12.5px] text-mist-500">Loading history…</div>
            ) : history.data && history.data.items.length === 0 ? (
              <div className="px-5 py-10 text-center">
                <Clock className="mx-auto mb-2.5 h-5 w-5 text-mist-500" />
                <p className="text-[13px] text-mist-300">No requests yet</p>
                <p className="mt-1 text-[12px] text-mist-500">Sent requests are listed here with masked URLs and timings.</p>
              </div>
            ) : history.data ? (
              <ul className="scroll-thin max-h-[620px] divide-y divide-ink-800/80 overflow-y-auto">
                {history.data.items.map((item) => (
                  <li key={item.id} className={cx("group relative transition-colors hover:bg-ink-850/70", historyView?.id === item.id && "bg-ink-850/80")}>
                    <button
                      type="button"
                      className="block w-full px-4 py-3 pr-11 text-left"
                      onClick={() => void loadHistory(item)}
                      disabled={loadingHistoryId === item.id}
                    >
                      <div className="flex items-center gap-2">
                        <MethodBadge method={item.method} size="sm" />
                        <StatusPill code={item.status_code} />
                        {loadingHistoryId === item.id ? <span className="text-[11.5px] text-mist-500">loading…</span> : null}
                        <span className="ml-auto font-mono text-[11px] text-mist-500">{formatDuration(item.duration_ms)}</span>
                      </div>
                      <p className="mt-1.5 truncate font-mono text-[11.5px] text-mist-300" title={item.url}>
                        {truncateMiddle(item.url.replace(/^https?:\/\//, ""), 46)}
                      </p>
                      <p className="mt-0.5 text-[11px] text-mist-500">
                        {relativeTime(item.created_at, now)}
                        {item.error ? <span className="ml-1.5 text-rose-300">· {item.error.slice(0, 40)}</span> : null}
                      </p>
                    </button>
                    <button
                      type="button"
                      className="icon-btn absolute top-2.5 right-2 h-7 w-7 opacity-70 hover:text-rose-300 group-hover:opacity-100"
                      onClick={() => void removeHistory(item)}
                      aria-label={`Delete history entry ${item.id}`}
                      title="Delete entry"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </li>
                ))}
              </ul>
            ) : null}
          </Panel>
        </aside>
      </div>

      <SaveToCollectionModal
        open={saveOpen}
        onClose={() => setSaveOpen(false)}
        defaultName={draft.name || `${draft.method} ${hostFromUrl(draft.url)}${(() => { try { return new URL(draft.url).pathname; } catch { return ""; } })()}`}
        onSave={async (collectionId, name) => {
          await api.addSavedRequest(collectionId, { ...toRequestPayload(draft), name });
          toast.success("Request saved", `${name} was saved. Secrets are stored masked.`);
        }}
      />

      <ConfirmDialog
        open={clearOpen}
        title="Clear request history?"
        message="Every recorded request and its stored response body will be removed. Collections and endpoints are not affected."
        confirmLabel="Clear history"
        busy={clearing}
        onConfirm={clearHistory}
        onClose={() => setClearOpen(false)}
      />
    </div>
  );
}
