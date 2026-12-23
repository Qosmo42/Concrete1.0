import { useMemo, useRef, useState, type DragEvent } from "react";
import { useNavigate } from "react-router-dom";
import {
  AlertTriangle,
  CheckCircle2,
  Compass,
  FileUp,
  Globe,
  History as HistoryIcon,
  RefreshCw,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { api, errorMessage, type ImportKind, type ImportResult, type Source } from "../lib/api";
import { useAsync, useNow } from "../lib/hooks";
import { formatDateTime, kindLabel, relativeTime, truncateMiddle } from "../lib/format";
import { useToast } from "../components/Toast";
import {
  Button,
  ConfirmDialog,
  EmptyState,
  ErrorBanner,
  Field,
  LoadingBlock,
  PageHeader,
  Panel,
  PanelHeader,
  cx,
} from "../components/ui";

const KINDS: { value: ImportKind; label: string; hint: string }[] = [
  { value: "auto", label: "Auto-detect", hint: "Let APIXTRACT work out the format from the content." },
  { value: "har", label: "HAR", hint: "Browser DevTools HTTP Archive (.har)." },
  { value: "postman", label: "Postman", hint: "Postman collection v2.x JSON." },
  { value: "openapi", label: "OpenAPI / Swagger", hint: "OpenAPI 3 or Swagger 2 JSON or YAML." },
  { value: "curl", label: "cURL", hint: "One or more cURL commands, one per line." },
  { value: "json", label: "Request JSON", hint: "A list of request objects (APIXTRACT requests.json)." },
];

function kindTone(kind: string): string {
  switch (kind) {
    case "har":
      return "border-sky-400/30 bg-sky-400/10 text-sky-200";
    case "postman":
      return "border-orange-400/30 bg-orange-400/10 text-orange-200";
    case "openapi":
      return "border-emerald-400/30 bg-emerald-400/10 text-emerald-200";
    case "curl":
      return "border-violet-400/30 bg-violet-400/10 text-violet-200";
    case "json":
      return "border-amber-400/30 bg-amber-400/10 text-amber-200";
    default:
      return "border-ink-600 bg-ink-800 text-mist-300";
  }
}

export default function Imports() {
  const toast = useToast();
  const navigate = useNavigate();
  const now = useNow(30_000);
  const fileInput = useRef<HTMLInputElement | null>(null);

  const sources = useAsync((signal) => api.listImports(signal), []);

  const [kind, setKind] = useState<ImportKind>("auto");
  const [filename, setFilename] = useState("");
  const [content, setContent] = useState("");
  const [dragging, setDragging] = useState(false);
  const [importing, setImporting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [removing, setRemoving] = useState<Source | null>(null);
  const [deleting, setDeleting] = useState(false);

  const items: Source[] = useMemo(() => sources.data?.items ?? [], [sources.data]);
  const contentChars = content.length;
  const looksLikeJson = useMemo(() => {
    const trimmed = content.trim();
    return trimmed.startsWith("{") || trimmed.startsWith("[");
  }, [content]);

  const readFile = async (file: File) => {
    setError(null);
    if (file.size > 15 * 1024 * 1024) {
      setError(`“${file.name}” is ${(file.size / 1024 / 1024).toFixed(1)} MB. Imports are limited to 15 MB per file — split large HAR exports before importing.`);
      return;
    }
    try {
      const text = await file.text();
      setFilename(file.name);
      setContent(text);
      setResult(null);
      toast.success("File loaded", `${file.name} · ${text.length.toLocaleString()} characters ready to import.`);
    } catch {
      setError(`Could not read “${file.name}”. Try again or paste the content into the text area instead.`);
    }
  };

  const onDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragging(false);
    const file = event.dataTransfer.files?.[0];
    if (file) void readFile(file);
  };

  const reset = () => {
    setFilename("");
    setContent("");
    setError(null);
    if (fileInput.current) fileInput.current.value = "";
  };

  const submit = async () => {
    setError(null);
    const trimmed = content.trim();
    if (!trimmed) {
      setError("Choose a file or paste some content first.");
      return;
    }
    setImporting(true);
    try {
      const outcome = await api.createImport({
        kind,
        filename: filename.trim() || "pasted-import.txt",
        content,
      });
      setResult(outcome);
      toast.success(
        `Imported ${outcome.imported} ${outcome.imported === 1 ? "endpoint" : "endpoints"}`,
        `${outcome.source.name} · ${kindLabel(outcome.source.kind)}`,
      );
      sources.reload();
    } catch (err) {
      const message = errorMessage(err);
      setError(message);
      toast.error("Import failed", message);
    } finally {
      setImporting(false);
    }
  };

  const confirmDelete = async () => {
    if (!removing) return;
    setDeleting(true);
    try {
      const outcome = await api.deleteImport(removing.id);
      toast.success("Import removed", `${outcome.deleted_endpoints} ${outcome.deleted_endpoints === 1 ? "endpoint" : "endpoints"} from “${removing.name}” were deleted.`);
      if (result?.source.id === removing.id) setResult(null);
      setRemoving(null);
      sources.reload();
    } catch (err) {
      toast.error("Could not remove import", errorMessage(err));
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div>
      <PageHeader
        title="Import Center"
        subtitle="Bring APIs into the workspace from HAR captures, Postman collections, OpenAPI specs, cURL commands or request JSON. Secrets in the imported data are masked before anything is stored."
        actions={
          <Button icon={HistoryIcon} onClick={sources.reload} loading={sources.loading}>
            Refresh sources
          </Button>
        }
      />

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
        {/* Import form */}
        <div className="min-w-0 space-y-6">
          <Panel>
            <PanelHeader title="New import" subtitle="Drop a file, choose one, or paste raw content" icon={FileUp} />
            <div className="space-y-4 p-5">
              <div
                className={cx(
                  "rounded-2xl border-2 border-dashed px-5 py-8 text-center transition-colors",
                  dragging ? "border-signal-400/70 bg-signal-400/8" : "border-ink-700 bg-ink-925/40 hover:border-ink-600",
                )}
                onDragOver={(event) => {
                  event.preventDefault();
                  setDragging(true);
                }}
                onDragLeave={() => setDragging(false)}
                onDrop={onDrop}
              >
                <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-2xl border border-ink-700 bg-ink-850 text-signal-300">
                  <Upload className="h-5 w-5" />
                </div>
                <p className="text-[13.5px] font-medium text-mist-100">
                  {dragging ? "Drop the file to load it" : "Drag & drop an API file here"}
                </p>
                <p className="mt-1 text-[12px] text-mist-500">.har · .json · .yaml / .yml · .txt (cURL commands) — up to 15 MB</p>
                <div className="mt-4">
                  <input
                    ref={fileInput}
                    type="file"
                    className="hidden"
                    accept=".har,.json,.yaml,.yml,.txt,.curl,application/json,text/plain"
                    onChange={(event) => {
                      const file = event.target.files?.[0];
                      if (file) void readFile(file);
                    }}
                  />
                  <Button size="sm" icon={FileUp} onClick={() => fileInput.current?.click()} disabled={importing}>
                    Choose file
                  </Button>
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_200px]">
                <Field label="Filename" hint="Stored with the import so you can recognise it later.">
                  <div className="flex gap-2">
                    <input
                      className="input input-mono"
                      value={filename}
                      spellCheck={false}
                      placeholder="e.g. checkout-flow.har"
                      onChange={(event) => setFilename(event.target.value)}
                    />
                    {filename || content ? (
                      <Button variant="ghost" icon={X} onClick={reset} disabled={importing} aria-label="Clear file and content">
                        Clear
                      </Button>
                    ) : null}
                  </div>
                </Field>
                <Field label="Format">
                  <select className="select" value={kind} onChange={(event) => setKind(event.target.value as ImportKind)} disabled={importing}>
                    {KINDS.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </Field>
              </div>
              <p className="-mt-1 text-[11.5px] text-mist-500">{KINDS.find((option) => option.value === kind)?.hint}</p>

              <Field
                label="Or paste content"
                hint={
                  contentChars > 0
                    ? `${contentChars.toLocaleString()} characters loaded${looksLikeJson ? " · looks like JSON" : ""}. Edit it here before importing if needed.`
                    : "Paste a HAR, OpenAPI document, Postman collection, cURL commands or request JSON directly."
                }
              >
                <textarea
                  className="textarea scroll-thin min-h-[190px] font-mono text-[12px] leading-relaxed"
                  spellCheck={false}
                  value={content}
                  placeholder={'curl -X POST "https://api.example.com/v1/payments" \\\n  -H "Content-Type: application/json" \\\n  -d \'{"amount": 49.9, "currency": "EUR"}\''}
                  onChange={(event) => {
                    setContent(event.target.value);
                    if (result) setResult(null);
                  }}
                />
              </Field>

              {error ? (
                <div role="alert" className="flex items-start gap-2.5 rounded-xl border border-rose-500/30 bg-rose-500/8 px-3.5 py-2.5 text-[12.5px] leading-relaxed text-rose-200">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{error}</span>
                </div>
              ) : null}

              <div className="flex flex-wrap items-center justify-between gap-3">
                <span className="text-[12px] text-mist-500">Secrets such as API keys and bearer tokens are masked during import.</span>
                <Button variant="primary" icon={Upload} loading={importing} onClick={() => void submit()} disabled={!content.trim()}>
                  {importing ? "Importing…" : "Import API"}
                </Button>
              </div>
            </div>
          </Panel>

          {/* Result */}
          {result ? (
            <Panel>
              <PanelHeader
                title="Import complete"
                subtitle={`${result.imported} ${result.imported === 1 ? "endpoint" : "endpoints"} from ${result.source.filename}`}
                icon={CheckCircle2}
                actions={
                  <>
                    <Button size="sm" icon={Compass} onClick={() => navigate("/explorer")}>
                      Open API Explorer
                    </Button>
                    <Button size="sm" variant="ghost" icon={X} onClick={() => setResult(null)} aria-label="Dismiss import result" />
                  </>
                }
              />
              <div className="space-y-4 p-5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className={cx("inline-flex rounded-md border px-2 py-0.5 text-[11px] font-semibold tracking-wide uppercase", kindTone(result.kind))}>
                    {kindLabel(result.kind)}
                  </span>
                  <span className="text-[13px] font-medium text-mist-100">{result.source.name}</span>
                  <span className="font-mono text-[11.5px] text-mist-500">{result.source.filename}</span>
                </div>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <Stat label="Endpoints" value={result.imported} />
                  <Stat label="Requests" value={result.requests} />
                  <Stat label="Sources" value={1} />
                  <Stat label="Warnings" value={result.warnings.length} tone={result.warnings.length > 0 ? "warn" : "ok"} />
                </div>
                {result.hosts.length > 0 ? (
                  <div>
                    <p className="label flex items-center gap-1.5">
                      <Globe className="h-3.5 w-3.5 text-mist-500" />
                      Hosts discovered
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {result.hosts.map((host) => (
                        <span key={host} className="chip cursor-default font-mono">
                          {host}
                        </span>
                      ))}
                    </div>
                  </div>
                ) : null}
                {result.warnings.length > 0 ? (
                  <div className="rounded-xl border border-amber-400/25 bg-amber-400/8 px-4 py-3">
                    <p className="text-[12.5px] font-medium text-amber-200">
                      {result.warnings.length} {result.warnings.length === 1 ? "item needs" : "items need"} attention
                    </p>
                    <ul className="mt-1.5 list-disc space-y-1 pl-5 text-[12px] leading-relaxed text-amber-100/90">
                      {result.warnings.map((warning, index) => (
                        <li key={index}>{warning}</li>
                      ))}
                    </ul>
                  </div>
                ) : null}
              </div>
            </Panel>
          ) : (
            <Panel>
              <EmptyState
                icon={FileUp}
                compact
                title="How imports work"
                description={
                  <>
                    APIXTRACT parses the file, extracts each request (method, URL, headers, query, body and response where available) and masks credentials
                    before storing anything. Duplicate requests already in the workspace are merged instead of duplicated. Try one of the bundled samples in
                    the <code className="font-mono text-mist-300">examples/</code> folder.
                  </>
                }
              />
            </Panel>
          )}
        </div>

        {/* Source history */}
        <div className="min-w-0">
          <Panel className="xl:sticky xl:top-6">
            <PanelHeader
              title="Imported sources"
              subtitle={sources.data ? `${items.length} ${items.length === 1 ? "source" : "sources"} in this workspace` : "Every import is listed here"}
              icon={HistoryIcon}
              actions={
                <Button size="xs" variant="ghost" icon={RefreshCw} onClick={sources.reload} loading={sources.loading} aria-label="Refresh imports" />
              }
            />
            {sources.error ? (
              <div className="p-4">
                <ErrorBanner message={sources.error} onRetry={sources.reload} />
              </div>
            ) : sources.loading && !sources.data ? (
              <LoadingBlock label="Loading sources…" className="py-10" />
            ) : items.length === 0 ? (
              <EmptyState
                icon={FileUp}
                compact
                title="No imports yet"
                description="Imported files will appear here with their endpoint counts, so you can review or remove them later."
              />
            ) : (
              <ul className="scroll-thin max-h-[620px] divide-y divide-ink-800/80 overflow-y-auto">
                {items.map((source) => (
                  <li key={source.id} className={cx("group relative px-4 py-3.5 pr-12 transition-colors hover:bg-ink-850/50", result?.source.id === source.id && "bg-signal-400/6")}>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={cx("inline-flex rounded-md border px-1.5 py-0.5 text-[10.5px] font-semibold tracking-wide uppercase", kindTone(source.kind))}>
                        {kindLabel(source.kind)}
                      </span>
                      <span className="min-w-0 truncate text-[13px] font-medium text-mist-100">{source.name}</span>
                    </div>
                    <p className="mt-1 truncate font-mono text-[11.5px] text-mist-400" title={source.filename}>
                      {truncateMiddle(source.filename, 56)}
                    </p>
                    <p className="mt-1 text-[11px] text-mist-500">
                      {source.item_count} {source.item_count === 1 ? "endpoint" : "endpoints"} · imported {relativeTime(source.imported_at, now)} ·{" "}
                      {formatDateTime(source.imported_at)}
                    </p>
                    <button
                      type="button"
                      className="icon-btn absolute top-3 right-2.5 h-7 w-7 opacity-70 hover:text-rose-300 group-hover:opacity-100"
                      onClick={() => setRemoving(source)}
                      aria-label={`Remove import ${source.name}`}
                      title="Remove import and its endpoints"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>
      </div>

      <ConfirmDialog
        open={removing !== null}
        title="Remove this import?"
        message={
          <>
            <strong className="text-mist-100">{removing?.name}</strong> and the {removing?.item_count ?? 0} endpoints that came from it will be deleted.
            Collections, saved requests and history are kept. Endpoints that were also found in other imports stay in the workspace.
          </>
        }
        confirmLabel="Remove import"
        busy={deleting}
        onConfirm={() => void confirmDelete()}
        onClose={() => setRemoving(null)}
      />
    </div>
  );
}

function Stat({ label, value, tone = "default" }: { label: string; value: number; tone?: "default" | "ok" | "warn" }) {
  return (
    <div
      className={cx(
        "rounded-xl border px-3.5 py-2.5",
        tone === "warn" ? "border-amber-400/30 bg-amber-400/8" : tone === "ok" ? "border-emerald-400/25 bg-emerald-400/6" : "border-ink-750/80 bg-ink-925/60",
      )}
    >
      <p className="font-mono text-[20px] leading-tight font-semibold text-mist-100">{value}</p>
      <p className="mt-0.5 text-[11.5px] text-mist-500">{label}</p>
    </div>
  );
}
