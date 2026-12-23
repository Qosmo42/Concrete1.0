import { useEffect, useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import {
  AlertTriangle,
  FolderOpen,
  FolderPlus,
  Pencil,
  Play,
  Plus,
  Send,
  Trash2,
  Wrench,
} from "lucide-react";
import {
  api,
  ApiError,
  errorMessage,
  MASK,
  type Collection,
  type CollectionDetail,
  type ExecutionResult,
  type SavedRequest,
} from "../lib/api";
import { useAsync, useNow } from "../lib/hooks";
import { formatBytes, formatDateTime, formatDuration, hostFromUrl, relativeTime, truncateMiddle } from "../lib/format";
import { draftFromSaved, hasMaskedValues, payloadFromSaved } from "../lib/request";
import { MethodBadge } from "../components/MethodBadge";
import { ResponseViewer, type ResponseLike } from "../components/ResponseViewer";
import { useToast } from "../components/Toast";
import {
  Button,
  ConfirmDialog,
  EmptyState,
  ErrorBanner,
  Field,
  LoadingBlock,
  Modal,
  PageHeader,
  Panel,
  PanelHeader,
  cx,
} from "../components/ui";

type CollectionForm = { name: string; description: string };

type RunState =
  | { phase: "running"; request: SavedRequest }
  | { phase: "done"; request: SavedRequest; result: ExecutionResult }
  | { phase: "failed"; request: SavedRequest; message: string; code: string };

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

export default function Collections() {
  const toast = useToast();
  const navigate = useNavigate();
  const now = useNow(30_000);
  const [searchParams, setSearchParams] = useSearchParams();

  const rawParam = searchParams.get("c");
  const selectedId = rawParam && /^\d+$/.test(rawParam) ? Number(rawParam) : null;

  const collections = useAsync((signal) => api.listCollections(signal), []);
  const detail = useAsync(
    (signal) => api.getCollection(selectedId as number, signal),
    [selectedId],
    { enabled: selectedId !== null },
  );

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Collection | null>(null);
  const [form, setForm] = useState<CollectionForm>({ name: "", description: "" });
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [removeRequest, setRemoveRequest] = useState<SavedRequest | null>(null);
  const [removingRequest, setRemovingRequest] = useState(false);
  const [run, setRun] = useState<RunState | null>(null);

  const items = collections.data?.items ?? [];

  // Pick the first collection when none is selected yet.
  useEffect(() => {
    if (selectedId !== null || !collections.data) return;
    if (collections.data.items.length > 0) {
      setSearchParams({ c: String(collections.data.items[0].id) }, { replace: true });
    }
  }, [selectedId, collections.data, setSearchParams]);

  const selected: CollectionDetail | null = detail.data && detail.data.id === selectedId ? detail.data : null;

  const savedRequests = useMemo(() => selected?.requests ?? [], [selected]);

  const selectCollection = (id: number) => {
    setRun(null);
    setSearchParams({ c: String(id) });
  };

  const openCreate = () => {
    setEditing(null);
    setForm({ name: "", description: "" });
    setFormError(null);
    setFormOpen(true);
  };

  const openEdit = (collection: Collection) => {
    setEditing(collection);
    setForm({ name: collection.name, description: collection.description || "" });
    setFormError(null);
    setFormOpen(true);
  };

  const submitForm = async () => {
    const name = form.name.trim();
    if (!name) {
      setFormError("Give the collection a name.");
      return;
    }
    setSaving(true);
    setFormError(null);
    try {
      if (editing) {
        await api.patchCollection(editing.id, { name, description: form.description.trim() });
        toast.success("Collection updated", name);
        collections.reload();
        if (selectedId === editing.id) detail.reload();
      } else {
        const created = await api.createCollection({ name, description: form.description.trim() });
        toast.success("Collection created", created.name);
        collections.reload();
        setSearchParams({ c: String(created.id) });
      }
      setFormOpen(false);
    } catch (error) {
      setFormError(errorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  const confirmDelete = async () => {
    if (!selected) return;
    setDeleting(true);
    try {
      await api.deleteCollection(selected.id);
      toast.success("Collection deleted", selected.name);
      setDeleteOpen(false);
      setRun(null);
      const remaining = items.filter((item) => item.id !== selected.id);
      if (remaining.length > 0) {
        setSearchParams({ c: String(remaining[0].id) }, { replace: true });
      } else {
        setSearchParams({}, { replace: true });
      }
      collections.reload();
    } catch (error) {
      toast.error("Could not delete collection", errorMessage(error));
    } finally {
      setDeleting(false);
    }
  };

  const confirmRemoveRequest = async () => {
    if (!removeRequest || !selected) return;
    setRemovingRequest(true);
    try {
      await api.deleteSavedRequest(selected.id, removeRequest.id);
      toast.success("Saved request removed", removeRequest.name);
      setRemoveRequest(null);
      if (run?.request.id === removeRequest.id) setRun(null);
      detail.reload();
      collections.reload();
    } catch (error) {
      toast.error("Could not remove saved request", errorMessage(error));
    } finally {
      setRemovingRequest(false);
    }
  };

  const executeSaved = async (saved: SavedRequest) => {
    setRun({ phase: "running", request: saved });
    try {
      const result = await api.executeRequest(payloadFromSaved(saved));
      setRun({ phase: "done", request: saved, result });
      toast.success(`${result.status_code} · ${formatDuration(result.duration_ms)}`, saved.name);
    } catch (error) {
      const code = error instanceof ApiError ? error.code : "error";
      const message = errorMessage(error);
      setRun({ phase: "failed", request: saved, message, code });
      toast.error("Request failed", message);
    }
  };

  const runResponse: ResponseLike | null = run?.phase === "done" ? resultToResponse(run.result) : null;
  const runMasked = run ? hasMaskedValues(draftFromSaved(run.request)) : false;

  return (
    <div>
      <PageHeader
        title="Collections"
        subtitle="Group saved requests into reusable collections. Run them through the backend executor, open them in the Request Builder or clean them up — secrets always stay masked in storage."
        actions={
          <Button variant="primary" icon={Plus} onClick={openCreate}>
            New collection
          </Button>
        }
      />

      <div className="grid gap-6 lg:grid-cols-[300px_minmax(0,1fr)]">
        {/* Collection list */}
        <aside className="min-w-0">
          <Panel className="lg:sticky lg:top-6">
            <PanelHeader
              title="Your collections"
              subtitle={collections.data ? `${items.length} ${items.length === 1 ? "collection" : "collections"}` : "Saved request groups"}
              icon={FolderOpen}
            />
            {collections.error ? (
              <div className="p-4">
                <ErrorBanner message={collections.error} onRetry={collections.reload} />
              </div>
            ) : collections.loading && !collections.data ? (
              <LoadingBlock label="Loading collections…" className="py-8" />
            ) : items.length === 0 ? (
              <div className="px-5 py-9 text-center">
                <FolderPlus className="mx-auto mb-2.5 h-5 w-5 text-mist-500" />
                <p className="text-[13px] text-mist-300">No collections yet</p>
                <p className="mt-1 text-[12px] text-mist-500">Create one to start saving requests from the Explorer or Builder.</p>
                <Button size="sm" className="mt-4" icon={Plus} onClick={openCreate}>
                  New collection
                </Button>
              </div>
            ) : (
              <ul className="scroll-thin max-h-[560px] divide-y divide-ink-800/80 overflow-y-auto">
                {items.map((collection) => (
                  <li key={collection.id}>
                    <button
                      type="button"
                      onClick={() => selectCollection(collection.id)}
                      className={cx(
                        "block w-full px-4 py-3 text-left transition-colors hover:bg-ink-850/70",
                        selectedId === collection.id && "bg-signal-400/8 shadow-[inset_2px_0_0_0_var(--color-signal-400)]",
                      )}
                      aria-current={selectedId === collection.id ? "true" : undefined}
                    >
                      <span className="flex items-center justify-between gap-2">
                        <span className={cx("truncate text-[13px] font-medium", selectedId === collection.id ? "text-signal-200" : "text-mist-100")}>
                          {collection.name}
                        </span>
                        <span className="shrink-0 rounded-full bg-ink-800 px-2 py-0.5 font-mono text-[10.5px] text-mist-300">
                          {collection.request_count}
                        </span>
                      </span>
                      {collection.description ? (
                        <span className="mt-0.5 line-clamp-2 block text-[11.5px] text-mist-500">{collection.description}</span>
                      ) : null}
                      <span className="mt-1 block text-[11px] text-mist-500">Updated {relativeTime(collection.updated_at, now)}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </aside>

        {/* Collection detail */}
        <div className="min-w-0 space-y-6">
          {selectedId === null ? (
            <Panel>
              <EmptyState
                icon={FolderOpen}
                title={items.length === 0 ? "Create your first collection" : "Choose a collection"}
                description={
                  items.length === 0
                    ? "Collections keep related requests together — for example every call behind a checkout flow. You can also save requests from the API Explorer and Request Builder."
                    : "Pick a collection from the list to see its saved requests."
                }
                action={
                  items.length === 0 ? (
                    <>
                      <Button variant="primary" icon={Plus} onClick={openCreate}>
                        New collection
                      </Button>
                      <Button icon={Play} onClick={() => navigate("/explorer")}>
                        Browse endpoints
                      </Button>
                    </>
                  ) : undefined
                }
              />
            </Panel>
          ) : detail.error ? (
            <Panel>
              <div className="p-5">
                <ErrorBanner message={detail.error} onRetry={detail.reload} />
              </div>
            </Panel>
          ) : !selected ? (
            <Panel>
              <LoadingBlock label="Loading collection…" />
            </Panel>
          ) : (
            <>
              <Panel>
                <div className="flex flex-col gap-4 p-5 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0">
                    <h2 className="text-[18px] font-semibold text-mist-100">{selected.name}</h2>
                    {selected.description ? (
                      <p className="mt-1.5 max-w-2xl text-[13px] leading-relaxed text-mist-400">{selected.description}</p>
                    ) : (
                      <p className="mt-1.5 text-[13px] text-mist-500">No description yet.</p>
                    )}
                    <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11.5px] text-mist-500">
                      <span>
                        {savedRequests.length} saved {savedRequests.length === 1 ? "request" : "requests"}
                      </span>
                      <span>Created {formatDateTime(selected.created_at)}</span>
                      <span>Updated {formatDateTime(selected.updated_at)}</span>
                    </div>
                  </div>
                  <div className="flex shrink-0 flex-wrap gap-2">
                    <Button size="sm" icon={Pencil} onClick={() => openEdit(selected)}>
                      Edit
                    </Button>
                    <Button size="sm" variant="danger" icon={Trash2} onClick={() => setDeleteOpen(true)}>
                      Delete
                    </Button>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 border-t border-ink-800/70 px-5 py-3 text-[12px] text-mist-500">
                  <AlertTriangle className="h-3.5 w-3.5 text-amber-300" />
                  Saved requests keep structure, headers and body, but secrets were replaced with{" "}
                  <code className="font-mono text-amber-200">{MASK}</code> before storage. Replace them in the Builder before sending a request that needs
                  real credentials.
                </div>
              </Panel>

              {run ? (
                <Panel>
                  <PanelHeader
                    title={
                      <>
                        <span className="inline-flex items-center gap-2">
                          <MethodBadge method={run.request.method} size="sm" />
                          <span className="truncate">{run.request.name}</span>
                        </span>
                      </>
                    }
                    subtitle={
                      run.phase === "running"
                        ? "Sending request through the backend executor…"
                        : run.phase === "done"
                          ? `${run.result.status_code} · ${formatDuration(run.result.duration_ms)} · ${formatBytes(run.result.size_bytes)}`
                          : "The request did not complete."
                    }
                    icon={Send}
                    actions={
                      <Button size="xs" variant="ghost" onClick={() => setRun(null)}>
                        Dismiss
                      </Button>
                    }
                  />
                  {runMasked && run.phase !== "failed" ? (
                    <div className="mx-4 mt-4 rounded-xl border border-amber-400/25 bg-amber-400/8 px-3.5 py-2.5 text-[12.5px] leading-relaxed text-amber-200">
                      This saved request contains masked placeholders. They were sent literally. To use real credentials, open it in the Request Builder,
                      enter the secrets and send it from there.
                    </div>
                  ) : null}
                  {run.phase === "running" ? (
                    <LoadingBlock label="Sending request…" />
                  ) : run.phase === "failed" ? (
                    <div className="p-4">
                      <ErrorBanner message={run.message} />
                      <div className="mt-3 flex flex-wrap items-center gap-2 text-[12.5px] text-mist-400">
                        <span className="badge font-mono">{run.code}</span>
                        {run.code === "blocked_target" ? (
                          <span>
                            Private and local network targets are blocked by default. Authorized testers can enable them in{" "}
                            <a href="/settings" className="link">
                              Settings
                            </a>
                            .
                          </span>
                        ) : null}
                      </div>
                    </div>
                  ) : runResponse ? (
                    <ResponseViewer response={runResponse} maxHeight="420px" />
                  ) : null}
                </Panel>
              ) : null}

              <Panel>
                <PanelHeader
                  title="Saved requests"
                  subtitle={savedRequests.length > 0 ? "Run, edit in the Builder or remove individual requests" : "Requests you save appear here"}
                  icon={FolderOpen}
                />
                {savedRequests.length === 0 ? (
                  <EmptyState
                    icon={Send}
                    compact
                    title="Nothing saved in this collection yet"
                    description="Find an endpoint in the API Explorer and choose “Save to collection”, or build a request from scratch in the Request Builder."
                    action={
                      <>
                        <Button icon={Play} onClick={() => navigate("/explorer")}>
                          Open API Explorer
                        </Button>
                        <Button variant="primary" icon={Wrench} onClick={() => navigate("/builder")}>
                          Open Request Builder
                        </Button>
                      </>
                    }
                  />
                ) : (
                  <ul className="divide-y divide-ink-800/80">
                    {savedRequests.map((saved) => {
                      const masked = hasMaskedValues(draftFromSaved(saved));
                      const active = run?.request.id === saved.id;
                      return (
                        <li key={saved.id} className={cx("px-4 py-3.5 transition-colors sm:px-5", active ? "bg-ink-850/70" : "hover:bg-ink-850/40")}>
                          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <MethodBadge method={saved.method} size="sm" />
                                <span className="truncate text-[13.5px] font-medium text-mist-100">{saved.name}</span>
                                {masked ? (
                                  <span className="inline-flex items-center gap-1 rounded-md border border-amber-400/25 bg-amber-400/8 px-1.5 py-0.5 text-[10.5px] font-medium text-amber-200">
                                    <AlertTriangle className="h-3 w-3" />
                                    Masked secrets
                                  </span>
                                ) : null}
                              </div>
                              <p className="mt-1.5 truncate font-mono text-[11.5px] text-mist-400" title={saved.url}>
                                {truncateMiddle(saved.url, 90)}
                              </p>
                              <p className="mt-1 text-[11px] text-mist-500">
                                {hostFromUrl(saved.url) || "unknown host"} · saved {relativeTime(saved.created_at, now)}
                                {saved.query.length > 0 ? ` · ${saved.query.length} query ${saved.query.length === 1 ? "param" : "params"}` : ""}
                                {saved.headers.length > 0 ? ` · ${saved.headers.length} ${saved.headers.length === 1 ? "header" : "headers"}` : ""}
                                {saved.body_type !== "none" && saved.body ? ` · ${saved.body_type} body` : ""}
                              </p>
                            </div>
                            <div className="flex shrink-0 flex-wrap items-center gap-2">
                              <Button
                                size="sm"
                                variant="primary"
                                icon={Send}
                                loading={run?.phase === "running" && run.request.id === saved.id}
                                onClick={() => void executeSaved(saved)}
                              >
                                Run
                              </Button>
                              <Button size="sm" icon={Wrench} onClick={() => navigate("/builder", { state: { saved } })}>
                                Open in Builder
                              </Button>
                              <Button
                                size="sm"
                                variant="ghost"
                                icon={Trash2}
                                className="text-rose-300 hover:text-rose-200"
                                onClick={() => setRemoveRequest(saved)}
                                aria-label={`Remove ${saved.name}`}
                              >
                                Remove
                              </Button>
                            </div>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </Panel>
            </>
          )}
        </div>
      </div>

      {/* Create / edit collection */}
      <Modal
        open={formOpen}
        onClose={saving ? () => undefined : () => setFormOpen(false)}
        title={editing ? "Edit collection" : "New collection"}
        description={editing ? "Rename the collection or update its description." : "Collections group related saved requests."}
        footer={
          <>
            <Button variant="ghost" onClick={() => setFormOpen(false)} disabled={saving}>
              Cancel
            </Button>
            <Button variant="primary" onClick={() => void submitForm()} loading={saving} disabled={!form.name.trim()}>
              {editing ? "Save changes" : "Create collection"}
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <Field label="Name" hint="For example: Payments — core flows">
            <input
              className="input"
              value={form.name}
              maxLength={120}
              autoFocus
              placeholder="Collection name"
              onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))}
              onKeyDown={(event) => {
                if (event.key === "Enter") void submitForm();
              }}
            />
          </Field>
          <Field label="Description" hint="Optional. Describe which workflow these requests belong to.">
            <textarea
              className="textarea min-h-[96px]"
              value={form.description}
              maxLength={2000}
              placeholder="What is this collection for?"
              onChange={(event) => setForm((current) => ({ ...current, description: event.target.value }))}
            />
          </Field>
          {formError ? <p className="rounded-lg border border-rose-500/30 bg-rose-500/8 px-3 py-2 text-[12.5px] text-rose-200">{formError}</p> : null}
        </div>
      </Modal>

      <ConfirmDialog
        open={deleteOpen}
        title="Delete this collection?"
        message={
          <>
            <strong className="text-mist-100">{selected?.name}</strong> and its {savedRequests.length} saved{" "}
            {savedRequests.length === 1 ? "request" : "requests"} will be removed permanently. Imported endpoints, request history and other collections are
            not affected.
          </>
        }
        confirmLabel="Delete collection"
        busy={deleting}
        onConfirm={() => void confirmDelete()}
        onClose={() => setDeleteOpen(false)}
      />

      <ConfirmDialog
        open={removeRequest !== null}
        title="Remove saved request?"
        message={
          <>
            <strong className="text-mist-100">{removeRequest?.name}</strong> will be removed from this collection. This cannot be undone.
          </>
        }
        confirmLabel="Remove request"
        busy={removingRequest}
        onConfirm={() => void confirmRemoveRequest()}
        onClose={() => setRemoveRequest(null)}
      />
    </div>
  );
}
