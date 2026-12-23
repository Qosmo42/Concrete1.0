import { useMemo, useState } from "react";
import { BookOpen, Check, FileCode2, FileText, RefreshCw, Sparkles, Wand2 } from "lucide-react";
import {
  api,
  errorMessage,
  type DocsResult,
  type EndpointList,
  type EndpointSummary,
} from "../lib/api";
import { useAsync } from "../lib/hooks";
import { truncateMiddle } from "../lib/format";
import { CodeBlock } from "../components/CodeBlock";
import { MethodBadge } from "../components/MethodBadge";
import { useToast } from "../components/Toast";
import {
  Button,
  Checkbox,
  EmptyState,
  ErrorBanner,
  Field,
  LoadingBlock,
  PageHeader,
  Panel,
  PanelHeader,
  cx,
} from "../components/ui";

type DocFormat = "openapi" | "markdown";

const FORMATS: { value: DocFormat; label: string; hint: string; icon: typeof FileCode2 }[] = [
  { value: "openapi", label: "OpenAPI 3", hint: "Machine-readable JSON spec importable into other tools.", icon: FileCode2 },
  { value: "markdown", label: "Markdown", hint: "Readable reference document for docs sites and READMEs.", icon: FileText },
];

export default function Docs() {
  const toast = useToast();
  const endpoints = useAsync((signal) => api.listEndpoints({ limit: 200 }, signal), []);

  const [title, setTitle] = useState("MYRIAD APIXTRACT API");
  const [version, setVersion] = useState("1.0.0");
  const [description, setDescription] = useState("");
  const [format, setFormat] = useState<DocFormat>("openapi");
  const [host, setHost] = useState("");
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [filter, setFilter] = useState("");
  const [generating, setGenerating] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [result, setResult] = useState<DocsResult | null>(null);

  const list: EndpointList | null = endpoints.data;
  const allEndpoints: EndpointSummary[] = useMemo(() => list?.items ?? [], [list]);
  const hostFacets = list?.facets.hosts ?? [];

  const filtered = useMemo(() => {
    const needle = filter.trim().toLowerCase();
    if (!needle) return allEndpoints;
    return allEndpoints.filter((endpoint) =>
      `${endpoint.method} ${endpoint.host}${endpoint.path} ${endpoint.summary} ${endpoint.tag}`.toLowerCase().includes(needle),
    );
  }, [allEndpoints, filter]);

  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);
  const visibleSelected = filtered.filter((endpoint) => selectedSet.has(endpoint.id)).length;

  const toggle = (id: number) => {
    setSelectedIds((current) => (current.includes(id) ? current.filter((value) => value !== id) : [...current, id]));
  };

  const selectVisible = () => {
    setSelectedIds((current) => {
      const next = new Set(current);
      for (const endpoint of filtered) next.add(endpoint.id);
      return Array.from(next);
    });
  };

  const generate = async () => {
    setFormError(null);
    if (!title.trim()) {
      setFormError("Give the document a title.");
      return;
    }
    if (!version.trim()) {
      setFormError("Version is required, for example 1.0.0.");
      return;
    }
    setGenerating(true);
    try {
      const generated = await api.generateDocs({
        title: title.trim(),
        version: version.trim(),
        description: description.trim(),
        format,
        host: host || null,
        endpoint_ids: selectedIds.length > 0 ? selectedIds : null,
      });
      setResult(generated);
      toast.success(
        "Documentation generated",
        `${generated.endpoint_count} ${generated.endpoint_count === 1 ? "endpoint" : "endpoints"} · ${generated.filename}`,
      );
    } catch (error) {
      const message = errorMessage(error);
      setFormError(message);
      toast.error("Could not generate documentation", message);
    } finally {
      setGenerating(false);
    }
  };

  return (
    <div>
      <PageHeader
        title="Documentation"
        subtitle="Turn your imported endpoints into an OpenAPI 3 specification or a readable Markdown reference. Pick a subset or document everything in the workspace."
      />

      <div className="grid gap-6 xl:grid-cols-[420px_minmax(0,1fr)]">
        {/* Form */}
        <div className="min-w-0 space-y-6">
          <Panel>
            <PanelHeader title="Document settings" icon={BookOpen} />
            <div className="space-y-4 p-5">
              <Field label="Title">
                <input className="input" value={title} maxLength={120} onChange={(event) => setTitle(event.target.value)} placeholder="e.g. Northwind Pay API" />
              </Field>
              <div className="grid gap-4 sm:grid-cols-[150px_minmax(0,1fr)]">
                <Field label="Version">
                  <input className="input input-mono" value={version} maxLength={30} onChange={(event) => setVersion(event.target.value)} placeholder="1.0.0" />
                </Field>
                <Field label="Host" hint="Which host the spec should describe. Pick “All hosts” to use the workspace default.">
                  <select className="select" value={host} onChange={(event) => setHost(event.target.value)}>
                    <option value="">All hosts</option>
                    {hostFacets.map((facet) => (
                      <option key={facet.value} value={facet.value}>
                        {facet.value} ({facet.count})
                      </option>
                    ))}
                    {host && !hostFacets.some((facet) => facet.value === host) ? <option value={host}>{host}</option> : null}
                  </select>
                </Field>
              </div>
              <Field label="Description" hint="Optional. Appears as the API description in the generated document.">
                <textarea
                  className="textarea min-h-[84px]"
                  value={description}
                  maxLength={1000}
                  placeholder="What does this API do?"
                  onChange={(event) => setDescription(event.target.value)}
                />
              </Field>

              <div>
                <span className="label">Format</span>
                <div className="grid gap-2 sm:grid-cols-2">
                  {FORMATS.map((option) => {
                    const Icon = option.icon;
                    const active = format === option.value;
                    return (
                      <button
                        key={option.value}
                        type="button"
                        onClick={() => setFormat(option.value)}
                        className={cx(
                          "rounded-xl border px-3.5 py-3 text-left transition-colors",
                          active ? "border-signal-400/50 bg-signal-400/8" : "border-ink-750/80 bg-ink-925/60 hover:border-ink-600",
                        )}
                        aria-pressed={active}
                      >
                        <span className="flex items-center gap-2 text-[13px] font-medium text-mist-100">
                          <Icon className={cx("h-4 w-4", active ? "text-signal-300" : "text-mist-400")} />
                          {option.label}
                        </span>
                        <span className="mt-1 block text-[11.5px] leading-relaxed text-mist-500">{option.hint}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {formError ? (
                <p role="alert" className="rounded-xl border border-rose-500/30 bg-rose-500/8 px-3.5 py-2.5 text-[12.5px] text-rose-200">
                  {formError}
                </p>
              ) : null}

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <span className="text-[12px] text-mist-500">
                  {selectedIds.length > 0 ? `${selectedIds.length} selected — others excluded` : "No selection means every endpoint is documented"}
                </span>
                <Button variant="primary" icon={Wand2} loading={generating} onClick={() => void generate()} disabled={allEndpoints.length === 0}>
                  Generate documentation
                </Button>
              </div>
            </div>
          </Panel>

          <Panel>
            <PanelHeader
              title="Endpoints to include"
              subtitle={
                list
                  ? `${allEndpoints.length} ${allEndpoints.length === 1 ? "endpoint" : "endpoints"} in the workspace`
                  : "Imported endpoints"
              }
              icon={Sparkles}
              actions={
                <>
                  <Button size="xs" variant="ghost" onClick={selectVisible} disabled={filtered.length === 0}>
                    Select {filter.trim() ? "matching" : "all"}
                  </Button>
                  <Button size="xs" variant="ghost" onClick={() => setSelectedIds([])} disabled={selectedIds.length === 0}>
                    Clear
                  </Button>
                </>
              }
            />
            {endpoints.error ? (
              <div className="p-4">
                <ErrorBanner message={endpoints.error} onRetry={endpoints.reload} />
              </div>
            ) : endpoints.loading && !list ? (
              <LoadingBlock label="Loading endpoints…" className="py-8" />
            ) : allEndpoints.length === 0 ? (
              <EmptyState
                icon={BookOpen}
                compact
                title="No endpoints to document yet"
                description="Import a HAR file, OpenAPI spec, Postman collection or cURL commands in the Import Center first."
              />
            ) : (
              <>
                <div className="border-b border-ink-800/70 p-3">
                  <input
                    className="input"
                    placeholder="Filter by method, path, host or summary…"
                    value={filter}
                    onChange={(event) => setFilter(event.target.value)}
                    aria-label="Filter endpoints"
                  />
                </div>
                {filtered.length === 0 ? (
                  <p className="px-5 py-8 text-center text-[12.5px] text-mist-500">No endpoints match “{filter.trim()}”.</p>
                ) : (
                  <ul className="scroll-thin max-h-[380px] divide-y divide-ink-800/70 overflow-y-auto">
                    {filtered.map((endpoint) => {
                      const checked = selectedSet.has(endpoint.id);
                      return (
                        <li key={endpoint.id} className={cx("px-4 py-2.5 transition-colors", checked ? "bg-signal-400/6" : "hover:bg-ink-850/50")}>
                          <Checkbox
                            checked={checked}
                            onChange={() => toggle(endpoint.id)}
                            label={
                              <span className="block min-w-0">
                                <span className="flex items-center gap-2">
                                  <MethodBadge method={endpoint.method} size="sm" />
                                  <span className="truncate font-mono text-[12px] text-mist-200" title={`${endpoint.host}${endpoint.path}`}>
                                    {truncateMiddle(endpoint.path || "/", 48)}
                                  </span>
                                  {checked ? <Check className="h-3.5 w-3.5 shrink-0 text-signal-300" /> : null}
                                </span>
                                <span className="mt-0.5 block truncate text-[11px] text-mist-500">
                                  {endpoint.host}
                                  {endpoint.summary ? ` · ${endpoint.summary}` : ""}
                                </span>
                              </span>
                            }
                          />
                        </li>
                      );
                    })}
                  </ul>
                )}
                {filter.trim() && visibleSelected > 0 ? (
                  <p className="border-t border-ink-800/70 px-4 py-2 text-[11.5px] text-mist-500">
                    {visibleSelected} selected {visibleSelected === 1 ? "endpoint matches" : "endpoints match"} this filter.
                  </p>
                ) : null}
              </>
            )}
          </Panel>
        </div>

        {/* Preview */}
        <div className="min-w-0">
          <Panel className="xl:sticky xl:top-6">
            <PanelHeader
              title="Generated document"
              subtitle={
                result
                  ? `${result.filename} · ${result.endpoint_count} ${result.endpoint_count === 1 ? "endpoint" : "endpoints"}`
                  : "Your document appears here after generation"
              }
              icon={FileText}
              actions={
                result ? (
                  <span className="badge font-mono">{result.format === "openapi" ? "openapi 3" : "markdown"}</span>
                ) : null
              }
            />
            {generating ? (
              <LoadingBlock label="Writing documentation…" className="py-20" />
            ) : !result ? (
              <EmptyState
                icon={BookOpen}
                title="No document generated yet"
                description="Choose a format and title on the left, optionally narrow the endpoints, then press “Generate documentation”. The result can be copied or downloaded straight from the preview."
              />
            ) : (
              <div className="space-y-4 p-4 sm:p-5">
                {result.warnings.length > 0 ? (
                  <div className="rounded-xl border border-amber-400/25 bg-amber-400/8 px-4 py-3">
                    <p className="text-[12.5px] font-medium text-amber-200">
                      {result.warnings.length} {result.warnings.length === 1 ? "note" : "notes"} from the generator
                    </p>
                    <ul className="mt-1.5 list-disc space-y-1 pl-5 text-[12px] leading-relaxed text-amber-100/90">
                      {result.warnings.map((warning, index) => (
                        <li key={index}>{warning}</li>
                      ))}
                    </ul>
                  </div>
                ) : null}
                <CodeBlock
                  code={result.content}
                  filename={result.filename}
                  language={result.format === "openapi" ? "json" : "markdown"}
                  maxHeight="640px"
                  actions={
                    <button type="button" className="btn btn-ghost btn-xs" onClick={() => void generate()} disabled={generating} title="Regenerate with current settings">
                      <RefreshCw className="h-3.5 w-3.5" />
                      Regenerate
                    </button>
                  }
                />
              </div>
            )}
          </Panel>
        </div>
      </div>
    </div>
  );
}
