import { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import {
  ArrowLeft,
  ArrowRight,
  BookmarkCheck,
  Compass,
  Copy,
  FolderPlus,
  RefreshCw,
  Save,
  Search,
  Send,
  Star,
  Trash2,
  X,
} from "lucide-react";
import {
  api,
  errorMessage,
  MASK,
  type EndpointSummary,
  type KeyValue,
} from "../lib/api";
import { useAsync, useDebounced } from "../lib/hooks";
import { authLabel, relativeTime, truncateMiddle } from "../lib/format";
import { copyText } from "../lib/download";
import { payloadFromEndpoint } from "../lib/request";
import { MethodBadge, StatusPill } from "../components/MethodBadge";
import { JsonBlock } from "../components/CodeBlock";
import { ShapeView } from "../components/ShapeView";
import { SaveToCollectionModal } from "../components/SaveToCollectionModal";
import { useToast } from "../components/Toast";
import {
  Button,
  ConfirmDialog,
  EmptyState,
  ErrorBanner,
  LoadingBlock,
  Panel,
  PageHeader,
  cx,
} from "../components/ui";

const PAGE_SIZE = 40;

function RowsTable({ rows, emptyLabel }: { rows: KeyValue[]; emptyLabel: string }) {
  if (!rows || rows.length === 0) return <p className="text-[12.5px] text-mist-500">{emptyLabel}</p>;
  return (
    <div className="overflow-hidden rounded-xl border border-ink-750/80">
      <table className="table-base">
        <thead>
          <tr>
            <th>Key</th>
            <th>Value</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => {
            const masked = row.masked || (row.value || "").includes(MASK);
            return (
              <tr key={`${row.key}-${index}`}>
                <td className="font-mono text-[12px] break-all text-mist-100">{row.key || <span className="text-mist-500">(empty)</span>}</td>
                <td className={cx("font-mono text-[12px] break-all", masked ? "text-amber-200" : "text-mist-300")}>
                  {row.value || <span className="text-mist-500">—</span>}
                  {masked ? <span className="ml-2 text-[10.5px] text-amber-300/80">masked</span> : null}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

type DrawerTab = "overview" | "request" | "response" | "schema";

function EndpointDrawer({
  endpointId,
  onClose,
  onChanged,
}: {
  endpointId: number;
  onClose: () => void;
  onChanged: () => void;
}) {
  const toast = useToast();
  const navigate = useNavigate();
  const detailState = useAsync((signal) => api.getEndpoint(endpointId, signal), [endpointId]);
  const detail = detailState.data;

  const [tab, setTab] = useState<DrawerTab>("overview");
  const [summary, setSummary] = useState("");
  const [tag, setTag] = useState("");
  const [description, setDescription] = useState("");
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);
  const [copying, setCopying] = useState(false);
  const [saveOpen, setSaveOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    setTab("overview");
  }, [endpointId]);

  useEffect(() => {
    if (!detail) return;
    setSummary(detail.summary || "");
    setTag(detail.tag || "");
    setDescription(detail.description || "");
    setSaved(detail.saved);
  }, [detail]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !saveOpen && !deleteOpen) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, saveOpen, deleteOpen]);

  const dirty =
    !!detail && (summary.trim() !== (detail.summary || "") || tag.trim() !== (detail.tag || "") || description.trim() !== (detail.description || "") || saved !== detail.saved);

  const patch = async (payload: { saved?: boolean; summary?: string; description?: string; tag?: string }, message: string) => {
    if (!detail) return;
    setSaving(true);
    try {
      const updated = await api.patchEndpoint(detail.id, payload);
      detailState.setData(updated);
      toast.success(message);
      onChanged();
    } catch (error) {
      toast.error("Could not update endpoint", errorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  const copyCurl = async () => {
    if (!detail) return;
    setCopying(true);
    try {
      const result = await api.generateCode({
        language: "curl",
        name: "request",
        mode: "snippet",
        requests: [payloadFromEndpoint(detail)],
      });
      const ok = await copyText(result.content.trim());
      if (ok) toast.success("cURL command copied", "Masked secrets must be replaced before running it.");
      else toast.error("Clipboard unavailable", "Your browser blocked the copy action.");
    } catch (error) {
      toast.error("Could not generate cURL", errorMessage(error));
    } finally {
      setCopying(false);
    }
  };

  const confirmDelete = async () => {
    if (!detail) return;
    setDeleting(true);
    try {
      await api.deleteEndpoint(detail.id);
      toast.success("Endpoint deleted", `${detail.method} ${detail.path}`);
      setDeleteOpen(false);
      onChanged();
      onClose();
    } catch (error) {
      toast.error("Could not delete endpoint", errorMessage(error));
    } finally {
      setDeleting(false);
    }
  };

  const tabs: [DrawerTab, string][] = [
    ["overview", "Overview"],
    ["request", "Request"],
    ["response", "Response"],
    ["schema", "Schema"],
  ];

  return (
    <div className="fixed inset-0 z-40 flex justify-end">
      <div className="absolute inset-0 animate-fade-in bg-ink-950/70 backdrop-blur-sm" onClick={onClose} />
      <aside className="relative flex h-full w-full max-w-[760px] animate-slide-in flex-col border-l border-ink-700/80 bg-ink-900 shadow-pop">
        {detailState.loading && !detail ? (
          <LoadingBlock label="Loading endpoint…" />
        ) : detailState.error && !detail ? (
          <div className="p-6">
            <ErrorBanner message={detailState.error} onRetry={detailState.reload} />
            <Button className="mt-4" variant="ghost" icon={ArrowLeft} onClick={onClose}>
              Back to explorer
            </Button>
          </div>
        ) : detail ? (
          <>
            <header className="border-b border-ink-750/70 px-5 pt-4 pb-0">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2.5">
                    <MethodBadge method={detail.method} />
                    <span className="truncate font-mono text-[14px] font-medium text-mist-100" title={detail.path}>
                      {detail.path}
                    </span>
                  </div>
                  <p className="mt-1.5 truncate font-mono text-[12px] text-mist-500" title={detail.url}>
                    {truncateMiddle(detail.url, 96)}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    className={cx("icon-btn", detail.saved && "text-signal-300")}
                    onClick={() => {
                      setSaved(!saved);
                      void patch({ saved: !saved }, !saved ? "Added to starred endpoints" : "Removed from starred endpoints");
                    }}
                    title={detail.saved ? "Remove star" : "Star endpoint"}
                    aria-label="Toggle star"
                  >
                    {detail.saved ? <Star className="h-4 w-4 fill-current" /> : <Star className="h-4 w-4" />}
                  </button>
                  <button type="button" className="icon-btn" onClick={onClose} aria-label="Close details">
                    <X className="h-4 w-4" />
                  </button>
                </div>
              </div>

              <div className="mt-3 flex flex-wrap items-center gap-2 pb-3">
                <Button
                  size="sm"
                  variant="primary"
                  icon={Send}
                  onClick={() => navigate("/builder", { state: { endpoint: detail } })}
                >
                  Open in Builder
                </Button>
                <Button size="sm" icon={Copy} onClick={copyCurl} loading={copying}>
                  Copy as cURL
                </Button>
                <Button size="sm" icon={FolderPlus} onClick={() => setSaveOpen(true)}>
                  Save to collection
                </Button>
                <Button size="sm" variant="danger" icon={Trash2} onClick={() => setDeleteOpen(true)}>
                  Delete
                </Button>
              </div>

              <div className="tabs -mx-5 px-5">
                {tabs.map(([key, label]) => (
                  <button key={key} type="button" className={cx("tab", tab === key && "tab-active")} onClick={() => setTab(key)}>
                    {label}
                  </button>
                ))}
              </div>
            </header>

            <div className="scroll-thin flex-1 overflow-y-auto p-5">
              {tab === "overview" ? (
                <div className="space-y-6">
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                    {[
                      ["Status", detail.status_code ? String(detail.status_code) : "—"],
                      ["Auth", authLabel(detail.auth_scheme)],
                      ["Seen", `${detail.occurrences}×`],
                      ["Source", detail.source_name || detail.source_kind || "—"],
                    ].map(([label, value]) => (
                      <div key={label} className="rounded-xl border border-ink-750/80 bg-ink-925/60 px-3.5 py-3">
                        <p className="eyebrow">{label}</p>
                        <p className="mt-1 truncate text-[13px] font-medium text-mist-100" title={value}>
                          {value}
                        </p>
                      </div>
                    ))}
                  </div>

                  <div className="rounded-xl border border-ink-750/80 bg-ink-925/50 p-4">
                    <p className="text-[12.5px] leading-relaxed text-mist-300">
                      <span className="font-medium text-mist-100">Authentication: </span>
                      {detail.auth?.description || "No authentication pattern was detected for this endpoint."}
                    </p>
                  </div>

                  <div className="space-y-3">
                    <p className="eyebrow">Edit metadata</p>
                    <div className="grid gap-3 sm:grid-cols-[1.4fr_0.6fr]">
                      <label className="block">
                        <span className="label">Summary</span>
                        <input className="input" value={summary} maxLength={160} onChange={(event) => setSummary(event.target.value)} placeholder="Short human description" />
                      </label>
                      <label className="block">
                        <span className="label">Tag</span>
                        <input className="input" value={tag} maxLength={60} onChange={(event) => setTag(event.target.value)} placeholder="e.g. billing" />
                      </label>
                    </div>
                    <label className="block">
                      <span className="label">Description</span>
                      <textarea
                        className="textarea min-h-[96px]"
                        value={description}
                        maxLength={4000}
                        onChange={(event) => setDescription(event.target.value)}
                        placeholder="Notes about behaviour, edge cases, owners…"
                      />
                    </label>
                    <div className="flex flex-wrap items-center gap-3">
                      <Button
                        variant="primary"
                        icon={Save}
                        disabled={!dirty}
                        loading={saving}
                        onClick={() => patch({ summary: summary.trim(), tag: tag.trim(), description: description.trim() }, "Endpoint updated")}
                      >
                        Save changes
                      </Button>
                      <Button
                        variant="ghost"
                        onClick={() => {
                          setSummary(detail.summary || "");
                          setTag(detail.tag || "");
                          setDescription(detail.description || "");
                          setSaved(detail.saved);
                        }}
                        disabled={!dirty || saving}
                      >
                        Reset
                      </Button>
                      <span className="ml-auto text-[11.5px] text-mist-500">
                        Captured {relativeTime(detail.created_at)} · ID #{detail.id}
                      </span>
                    </div>
                  </div>

                  {detail.request_shape || detail.response_shape ? (
                    <div className="grid gap-3 sm:grid-cols-2">
                      {detail.request_shape ? (
                        <button type="button" onClick={() => setTab("schema")} className="rounded-xl border border-ink-750/80 bg-ink-925/60 px-4 py-3 text-left transition-colors hover:border-ink-600">
                          <p className="eyebrow">Request body schema</p>
                          <p className="mt-1 text-[13px] text-mist-200">Structured fields inferred from the request</p>
                        </button>
                      ) : null}
                      {detail.response_shape ? (
                        <button type="button" onClick={() => setTab("schema")} className="rounded-xl border border-ink-750/80 bg-ink-925/60 px-4 py-3 text-left transition-colors hover:border-ink-600">
                          <p className="eyebrow">Response schema</p>
                          <p className="mt-1 text-[13px] text-mist-200">Structured fields inferred from the response</p>
                        </button>
                      ) : null}
                    </div>
                  ) : null}
                </div>
              ) : null}

              {tab === "request" ? (
                <div className="space-y-6">
                  <section>
                    <h3 className="mb-2.5 text-[13px] font-semibold text-mist-100">Headers</h3>
                    <RowsTable rows={detail.headers} emptyLabel="No request headers were captured." />
                  </section>
                  <section>
                    <h3 className="mb-2.5 text-[13px] font-semibold text-mist-100">Query parameters</h3>
                    <RowsTable rows={detail.query} emptyLabel="This endpoint has no query parameters." />
                  </section>
                  <section>
                    <div className="mb-2.5 flex items-center gap-2">
                      <h3 className="text-[13px] font-semibold text-mist-100">Request body</h3>
                      <span className="badge">{detail.body_type}</span>
                    </div>
                    {detail.request_json !== null && detail.request_json !== undefined ? (
                      <JsonBlock value={detail.request_json} maxHeight="360px" />
                    ) : detail.body ? (
                      <pre className="code-surface scroll-thin m-0 max-h-[360px] overflow-auto p-4 whitespace-pre-wrap">{detail.body}</pre>
                    ) : (
                      <p className="text-[12.5px] text-mist-500">This request has no body.</p>
                    )}
                  </section>
                </div>
              ) : null}

              {tab === "response" ? (
                <div className="space-y-6">
                  <div className="flex flex-wrap items-center gap-3">
                    <StatusPill code={detail.status_code} />
                    {detail.response_content_type ? (
                      <span className="font-mono text-[12px] text-mist-400">{detail.response_content_type}</span>
                    ) : null}
                  </div>
                  <section>
                    <h3 className="mb-2.5 text-[13px] font-semibold text-mist-100">Response body</h3>
                    {detail.response_json !== null && detail.response_json !== undefined ? (
                      <JsonBlock value={detail.response_json} maxHeight="420px" />
                    ) : detail.response_body ? (
                      <pre className="code-surface scroll-thin m-0 max-h-[420px] overflow-auto p-4 whitespace-pre-wrap">{detail.response_body}</pre>
                    ) : (
                      <p className="text-[12.5px] text-mist-500">
                        {detail.status_code === 204 ? "204 No Content — the response body is empty." : "No response body was captured."}
                      </p>
                    )}
                  </section>
                  <section>
                    <h3 className="mb-2.5 text-[13px] font-semibold text-mist-100">Response headers</h3>
                    <RowsTable rows={detail.response_headers} emptyLabel="No response headers were captured." />
                  </section>
                </div>
              ) : null}

              {tab === "schema" ? (
                <div className="space-y-6">
                  <section>
                    <h3 className="mb-2.5 text-[13px] font-semibold text-mist-100">Response schema</h3>
                    <ShapeView shape={detail.response_shape} emptyLabel="No structured response body was captured, so no schema could be inferred." />
                  </section>
                  <section>
                    <h3 className="mb-2.5 text-[13px] font-semibold text-mist-100">Request schema</h3>
                    <ShapeView shape={detail.request_shape} emptyLabel="This request has no structured body." />
                  </section>
                </div>
              ) : null}
            </div>

            <SaveToCollectionModal
              open={saveOpen}
              onClose={() => setSaveOpen(false)}
              defaultName={detail.summary || `${detail.method} ${detail.path}`}
              onSave={async (collectionId, name) => {
                await api.addSavedRequest(collectionId, {
                  ...payloadFromEndpoint(detail),
                  name,
                  from_endpoint_id: detail.id,
                });
                toast.success("Request saved", `${name} was added to the collection.`);
              }}
            />

            <ConfirmDialog
              open={deleteOpen}
              title="Delete this endpoint?"
              message={
                <>
                  <span className="font-mono text-mist-100">
                    {detail.method} {detail.path}
                  </span>{" "}
                  will be removed from the workspace. Collections and history entries that reference it are kept. This cannot be undone.
                </>
              }
              confirmLabel="Delete endpoint"
              busy={deleting}
              onConfirm={confirmDelete}
              onClose={() => setDeleteOpen(false)}
            />
          </>
        ) : null}
      </aside>
    </div>
  );
}

export default function Explorer() {
  const toast = useToast();
  const location = useLocation();
  const initialSearch = (location.state as { search?: string } | null)?.search ?? "";

  const [searchInput, setSearchInput] = useState(initialSearch);
  const search = useDebounced(searchInput, 280);
  const [method, setMethod] = useState("");
  const [host, setHost] = useState("");
  const [auth, setAuth] = useState("");
  const [savedOnly, setSavedOnly] = useState(false);
  const [offset, setOffset] = useState(0);
  const [selectedId, setSelectedId] = useState<number | null>(null);

  useEffect(() => {
    setOffset(0);
  }, [search, method, host, auth, savedOnly]);

  const list = useAsync(
    (signal) =>
      api.listEndpoints(
        {
          search: search.trim() || undefined,
          method: method || undefined,
          host: host || undefined,
          auth: auth || undefined,
          saved: savedOnly ? true : undefined,
          limit: PAGE_SIZE,
          offset,
        },
        signal,
      ),
    [search, method, host, auth, savedOnly, offset],
  );

  const data = list.data;
  const facets = data?.facets;
  const hasFilters = Boolean(search.trim() || method || host || auth || savedOnly);

  const clearFilters = () => {
    setSearchInput("");
    setMethod("");
    setHost("");
    setAuth("");
    setSavedOnly(false);
  };

  const toggleSaved = async (endpoint: EndpointSummary) => {
    try {
      await api.patchEndpoint(endpoint.id, { saved: !endpoint.saved });
      toast.success(endpoint.saved ? "Removed star" : "Starred endpoint", `${endpoint.method} ${endpoint.path}`);
      list.reload();
    } catch (error) {
      toast.error("Could not update endpoint", errorMessage(error));
    }
  };

  const from = data && data.total > 0 ? data.offset + 1 : 0;
  const to = data ? Math.min(data.offset + data.items.length, data.total) : 0;

  return (
    <div>
      <PageHeader
        title="API Explorer"
        subtitle="Every endpoint APIXTRACT discovered, normalised and grouped. Search across paths, summaries and tags, then inspect headers, bodies and inferred schemas."
        actions={
          <Button variant="ghost" icon={RefreshCw} onClick={list.reload} loading={list.loading}>
            Refresh
          </Button>
        }
      />

      <Panel className="mb-5 p-4">
        <div className="grid gap-3 lg:grid-cols-[minmax(0,1.6fr)_repeat(3,minmax(0,0.8fr))_auto]">
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-mist-500" />
            <input
              className="input pl-9"
              placeholder="Search path, summary, description, tag…"
              value={searchInput}
              onChange={(event) => setSearchInput(event.target.value)}
              aria-label="Search endpoints"
            />
          </div>
          <select className="select" value={method} onChange={(event) => setMethod(event.target.value)} aria-label="Filter by method">
            <option value="">All methods</option>
            {(facets?.methods ?? []).map((facet) => (
              <option key={facet.value} value={facet.value}>
                {facet.value} ({facet.count})
              </option>
            ))}
          </select>
          <select className="select" value={host} onChange={(event) => setHost(event.target.value)} aria-label="Filter by host">
            <option value="">All hosts</option>
            {(facets?.hosts ?? []).map((facet) => (
              <option key={facet.value} value={facet.value}>
                {facet.value} ({facet.count})
              </option>
            ))}
          </select>
          <select className="select" value={auth} onChange={(event) => setAuth(event.target.value)} aria-label="Filter by authentication">
            <option value="">Any auth</option>
            {(facets?.auth_schemes ?? []).map((facet) => (
              <option key={facet.value} value={facet.value}>
                {authLabel(facet.value)} ({facet.count})
              </option>
            ))}
          </select>
          <div className="flex items-center gap-2">
            <button
              type="button"
              className={cx("chip h-9 px-3", savedOnly && "chip-active")}
              onClick={() => setSavedOnly((value) => !value)}
              aria-pressed={savedOnly}
            >
              <BookmarkCheck className="h-3.5 w-3.5" />
              Starred
            </button>
            {hasFilters ? (
              <Button variant="ghost" size="sm" icon={X} onClick={clearFilters}>
                Clear
              </Button>
            ) : null}
          </div>
        </div>
      </Panel>

      {list.error && !data ? <ErrorBanner message={list.error} onRetry={list.reload} className="mb-5" /> : null}
      {list.error && data ? <ErrorBanner message={list.error} onRetry={list.reload} className="mb-5" /> : null}

      <Panel>
        {list.loading && !data ? (
          <LoadingBlock label="Loading endpoints…" />
        ) : data && data.items.length === 0 ? (
          hasFilters ? (
            <EmptyState
              icon={Search}
              title="No endpoints match these filters"
              description="Try a different search term or clear the filters to see the full catalogue."
              action={
                <Button size="sm" onClick={clearFilters}>
                  Clear filters
                </Button>
              }
            />
          ) : (
            <EmptyState
              icon={Compass}
              title="No endpoints discovered yet"
              description="Import a HAR file, Postman collection, OpenAPI specification or cURL command from the Import Center to populate the explorer."
              action={
                <a href="/imports" className="btn btn-primary btn-sm">
                  Open Import Center
                </a>
              }
            />
          )
        ) : data ? (
          <>
            <div className="scroll-thin overflow-x-auto">
              <table className="table-base">
                <thead>
                  <tr>
                    <th className="w-[84px]">Method</th>
                    <th>Endpoint</th>
                    <th className="hidden md:table-cell">Host</th>
                    <th className="hidden lg:table-cell">Auth</th>
                    <th className="hidden sm:table-cell">Status</th>
                    <th className="w-[52px] text-right">
                      <span className="sr-only">Star</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {data.items.map((endpoint) => (
                    <tr
                      key={endpoint.id}
                      className={cx("cursor-pointer", selectedId === endpoint.id && "bg-ink-850/80")}
                      onClick={() => setSelectedId(endpoint.id)}
                    >
                      <td>
                        <MethodBadge method={endpoint.method} size="sm" />
                      </td>
                      <td className="max-w-[420px]">
                        <p className="truncate font-mono text-[12.5px] text-mist-100" title={endpoint.path}>
                          {endpoint.path}
                        </p>
                        <p className="mt-0.5 truncate text-[12px] text-mist-500" title={endpoint.summary}>
                          {endpoint.summary || "No summary"}
                          {endpoint.tag ? <span className="ml-2 rounded bg-ink-800 px-1.5 py-0.5 font-mono text-[10.5px] text-mist-400">{endpoint.tag}</span> : null}
                        </p>
                      </td>
                      <td className="hidden max-w-[200px] truncate font-mono text-[12px] text-mist-400 md:table-cell" title={endpoint.host}>
                        {endpoint.host}
                      </td>
                      <td className="hidden lg:table-cell">
                        <span className={cx("badge normal-case", endpoint.auth_scheme === "none" && "text-mist-500")}>
                          {authLabel(endpoint.auth_scheme)}
                        </span>
                      </td>
                      <td className="hidden sm:table-cell">
                        <StatusPill code={endpoint.status_code} />
                      </td>
                      <td className="text-right">
                        <button
                          type="button"
                          className={cx("icon-btn h-7 w-7", endpoint.saved ? "text-signal-300" : "text-mist-500")}
                          title={endpoint.saved ? "Remove star" : "Star endpoint"}
                          aria-label={endpoint.saved ? "Remove star" : "Star endpoint"}
                          onClick={(event) => {
                            event.stopPropagation();
                            void toggleSaved(endpoint);
                          }}
                        >
                          <Star className={cx("h-3.5 w-3.5", endpoint.saved && "fill-current")} />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-ink-750/70 px-5 py-3 text-[12.5px] text-mist-400">
              <span>
                Showing <span className="font-mono text-mist-100">{from}</span>–<span className="font-mono text-mist-100">{to}</span> of{" "}
                <span className="font-mono text-mist-100">{data.total}</span> endpoints
                {list.loading ? <span className="ml-2 text-mist-500">updating…</span> : null}
              </span>
              <div className="flex items-center gap-2">
                <Button size="sm" icon={ArrowLeft} disabled={data.offset === 0 || list.loading} onClick={() => setOffset(Math.max(0, offset - PAGE_SIZE))}>
                  Previous
                </Button>
                <Button size="sm" disabled={to >= data.total || list.loading} onClick={() => setOffset(offset + PAGE_SIZE)}>
                  Next
                  <ArrowRight className="h-3.5 w-3.5" />
                </Button>
              </div>
            </div>
          </>
        ) : null}
      </Panel>

      {selectedId !== null ? (
        <EndpointDrawer
          endpointId={selectedId}
          onClose={() => setSelectedId(null)}
          onChanged={list.reload}
        />
      ) : null}
    </div>
  );
}
