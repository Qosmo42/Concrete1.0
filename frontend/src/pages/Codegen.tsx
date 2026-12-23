import { useEffect, useMemo, useState } from "react";
import { Code2, FileCode2, FolderOpen, Layers, ListChecks, Terminal, X } from "lucide-react";
import {
  api,
  errorMessage,
  type CodeLanguage,
  type CodegenResult,
  type Collection,
  type CollectionDetail,
  type EndpointSummary,
  type RequestPayload,
  type SavedRequest,
} from "../lib/api";
import { useAsync } from "../lib/hooks";
import { truncateMiddle } from "../lib/format";
import { payloadFromEndpoint, payloadFromSaved } from "../lib/request";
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

const LANGUAGES: { value: CodeLanguage; label: string }[] = [
  { value: "javascript", label: "JavaScript" },
  { value: "typescript", label: "TypeScript" },
  { value: "python", label: "Python" },
  { value: "curl", label: "cURL" },
];

const MODES: { value: "snippet" | "client"; label: string; hint: string }[] = [
  { value: "client", label: "Client", hint: "A reusable client with one function per request." },
  { value: "snippet", label: "Snippet", hint: "Standalone code for each selected request." },
];

type SourceTab = "endpoints" | "saved";

export default function Codegen() {
  const toast = useToast();

  const endpoints = useAsync((signal) => api.listEndpoints({ limit: 200 }, signal), []);
  const collections = useAsync((signal) => api.listCollections(signal), []);

  const [sourceTab, setSourceTab] = useState<SourceTab>("endpoints");
  const [filter, setFilter] = useState("");
  const [collectionId, setCollectionId] = useState<number | null>(null);
  const collectionDetail = useAsync(
    (signal) => api.getCollection(collectionId as number, signal),
    [collectionId],
    { enabled: collectionId !== null },
  );

  const [pickedEndpoints, setPickedEndpoints] = useState<EndpointSummary[]>([]);
  const [pickedSaved, setPickedSaved] = useState<SavedRequest[]>([]);

  const [language, setLanguage] = useState<CodeLanguage>("javascript");
  const [mode, setMode] = useState<"snippet" | "client">("client");
  const [clientName, setClientName] = useState("apiClient");

  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<CodegenResult | null>(null);

  const endpointItems: EndpointSummary[] = useMemo(() => endpoints.data?.items ?? [], [endpoints.data]);
  const collectionItems: Collection[] = collections.data?.items ?? [];

  // Select the first collection once the list arrives.
  useEffect(() => {
    if (collectionId !== null || !collections.data) return;
    if (collections.data.items.length > 0) setCollectionId(collections.data.items[0].id);
  }, [collectionId, collections.data]);

  const collection: CollectionDetail | null = collectionDetail.data && collectionDetail.data.id === collectionId ? collectionDetail.data : null;

  const filteredEndpoints = useMemo(() => {
    const needle = filter.trim().toLowerCase();
    if (!needle) return endpointItems;
    return endpointItems.filter((endpoint) =>
      `${endpoint.method} ${endpoint.host}${endpoint.path} ${endpoint.summary} ${endpoint.tag}`.toLowerCase().includes(needle),
    );
  }, [endpointItems, filter]);

  const pickedEndpointIds = useMemo(() => new Set(pickedEndpoints.map((endpoint) => endpoint.id)), [pickedEndpoints]);
  const pickedSavedIds = useMemo(() => new Set(pickedSaved.map((request) => request.id)), [pickedSaved]);
  const totalPicked = pickedEndpoints.length + pickedSaved.length;

  const toggleEndpoint = (endpoint: EndpointSummary) => {
    setPickedEndpoints((current) =>
      current.some((item) => item.id === endpoint.id) ? current.filter((item) => item.id !== endpoint.id) : [...current, endpoint],
    );
  };

  const toggleSaved = (saved: SavedRequest) => {
    setPickedSaved((current) =>
      current.some((item) => item.id === saved.id) ? current.filter((item) => item.id !== saved.id) : [...current, saved],
    );
  };

  const clearPicked = () => {
    setPickedEndpoints([]);
    setPickedSaved([]);
  };

  const generate = async () => {
    setError(null);
    if (totalPicked === 0) {
      setError("Pick at least one endpoint or saved request to generate code for.");
      return;
    }
    const name = clientName.trim();
    if (!name) {
      setError("Give the generated client a name, for example apiClient.");
      return;
    }
    setGenerating(true);
    try {
      const payloads: RequestPayload[] = [];
      if (pickedEndpoints.length > 0) {
        const details = await Promise.all(pickedEndpoints.map((endpoint) => api.getEndpoint(endpoint.id)));
        payloads.push(...details.map(payloadFromEndpoint));
      }
      payloads.push(...pickedSaved.map(payloadFromSaved));

      const generated = await api.generateCode({ language, name, mode, requests: payloads });
      setResult(generated);
      toast.success("Code generated", `${generated.filename} · ${payloads.length} ${payloads.length === 1 ? "request" : "requests"}`);
    } catch (err) {
      const message = errorMessage(err);
      setError(message);
      toast.error("Could not generate code", message);
    } finally {
      setGenerating(false);
    }
  };

  return (
    <div>
      <PageHeader
        title="Code Generator"
        subtitle="Generate ready-to-run JavaScript, TypeScript, Python or cURL code from your endpoints and saved requests. Secrets stay masked, so replace placeholders before running anything."
      />

      <div className="grid gap-6 xl:grid-cols-[420px_minmax(0,1fr)]">
        {/* Source + options */}
        <div className="min-w-0 space-y-6">
          <Panel>
            <PanelHeader
              title="1 · Choose requests"
              subtitle={`${totalPicked} selected`}
              icon={ListChecks}
              actions={
                <Button size="xs" variant="ghost" onClick={clearPicked} disabled={totalPicked === 0}>
                  Clear selection
                </Button>
              }
            />
            <div className="tabs" role="tablist" aria-label="Request source">
              <button
                type="button"
                role="tab"
                aria-selected={sourceTab === "endpoints"}
                className={cx("tab", sourceTab === "endpoints" && "tab-active")}
                onClick={() => setSourceTab("endpoints")}
              >
                API endpoints
                {pickedEndpoints.length > 0 ? (
                  <span className="rounded-full bg-ink-750 px-1.5 py-0.5 font-mono text-[10.5px] text-mist-300">{pickedEndpoints.length}</span>
                ) : null}
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={sourceTab === "saved"}
                className={cx("tab", sourceTab === "saved" && "tab-active")}
                onClick={() => setSourceTab("saved")}
              >
                Saved requests
                {pickedSaved.length > 0 ? (
                  <span className="rounded-full bg-ink-750 px-1.5 py-0.5 font-mono text-[10.5px] text-mist-300">{pickedSaved.length}</span>
                ) : null}
              </button>
            </div>

            {sourceTab === "endpoints" ? (
              endpoints.error ? (
                <div className="p-4">
                  <ErrorBanner message={endpoints.error} onRetry={endpoints.reload} />
                </div>
              ) : endpoints.loading && !endpoints.data ? (
                <LoadingBlock label="Loading endpoints…" className="py-8" />
              ) : endpointItems.length === 0 ? (
                <EmptyState
                  icon={FileCode2}
                  compact
                  title="No endpoints available"
                  description="Import an API description in the Import Center and its endpoints will be selectable here."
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
                  {filteredEndpoints.length === 0 ? (
                    <p className="px-5 py-8 text-center text-[12.5px] text-mist-500">No endpoints match “{filter.trim()}”.</p>
                  ) : (
                    <ul className="scroll-thin max-h-[360px] divide-y divide-ink-800/70 overflow-y-auto">
                      {filteredEndpoints.map((endpoint) => {
                        const checked = pickedEndpointIds.has(endpoint.id);
                        return (
                          <li key={endpoint.id} className={cx("px-4 py-2.5 transition-colors", checked ? "bg-signal-400/6" : "hover:bg-ink-850/50")}>
                            <Checkbox
                              checked={checked}
                              onChange={() => toggleEndpoint(endpoint)}
                              label={
                                <span className="block min-w-0">
                                  <span className="flex items-center gap-2">
                                    <MethodBadge method={endpoint.method} size="sm" />
                                    <span className="truncate font-mono text-[12px] text-mist-200" title={`${endpoint.host}${endpoint.path}`}>
                                      {truncateMiddle(endpoint.path || "/", 48)}
                                    </span>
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
                </>
              )
            ) : collections.error ? (
              <div className="p-4">
                <ErrorBanner message={collections.error} onRetry={collections.reload} />
              </div>
            ) : collections.loading && !collections.data ? (
              <LoadingBlock label="Loading collections…" className="py-8" />
            ) : collectionItems.length === 0 ? (
              <EmptyState
                icon={FolderOpen}
                compact
                title="No saved requests yet"
                description="Save requests from the API Explorer or Request Builder into a collection, then generate code for them here."
              />
            ) : (
              <>
                <div className="border-b border-ink-800/70 p-3">
                  <label className="block">
                    <span className="label">Collection</span>
                    <select
                      className="select"
                      value={collectionId ?? ""}
                      onChange={(event) => setCollectionId(event.target.value ? Number(event.target.value) : null)}
                    >
                      {collectionItems.map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.name} ({item.request_count})
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
                {collectionDetail.error ? (
                  <div className="p-4">
                    <ErrorBanner message={collectionDetail.error} onRetry={collectionDetail.reload} />
                  </div>
                ) : collectionDetail.loading && !collection ? (
                  <LoadingBlock label="Loading saved requests…" className="py-8" />
                ) : collection && collection.requests.length === 0 ? (
                  <p className="px-5 py-8 text-center text-[12.5px] text-mist-500">This collection has no saved requests yet.</p>
                ) : collection ? (
                  <ul className="scroll-thin max-h-[360px] divide-y divide-ink-800/70 overflow-y-auto">
                    {collection.requests.map((saved) => {
                      const checked = pickedSavedIds.has(saved.id);
                      return (
                        <li key={saved.id} className={cx("px-4 py-2.5 transition-colors", checked ? "bg-signal-400/6" : "hover:bg-ink-850/50")}>
                          <Checkbox
                            checked={checked}
                            onChange={() => toggleSaved(saved)}
                            label={
                              <span className="block min-w-0">
                                <span className="flex items-center gap-2">
                                  <MethodBadge method={saved.method} size="sm" />
                                  <span className="truncate text-[12.5px] text-mist-200">{saved.name}</span>
                                </span>
                                <span className="mt-0.5 block truncate font-mono text-[11px] text-mist-500" title={saved.url}>
                                  {truncateMiddle(saved.url, 52)}
                                </span>
                              </span>
                            }
                          />
                        </li>
                      );
                    })}
                  </ul>
                ) : null}
              </>
            )}

            {totalPicked > 0 ? (
              <div className="flex flex-wrap gap-1.5 border-t border-ink-800/70 px-4 py-3">
                {pickedEndpoints.map((endpoint) => (
                  <button
                    key={`ep-${endpoint.id}`}
                    type="button"
                    className="chip chip-active"
                    onClick={() => toggleEndpoint(endpoint)}
                    title="Remove from selection"
                  >
                    <span className="font-mono">{endpoint.method}</span> {truncateMiddle(endpoint.path || "/", 26)}
                    <X className="h-3 w-3" />
                  </button>
                ))}
                {pickedSaved.map((saved) => (
                  <button
                    key={`sr-${saved.id}`}
                    type="button"
                    className="chip chip-active"
                    onClick={() => toggleSaved(saved)}
                    title="Remove from selection"
                  >
                    <span className="font-mono">{saved.method}</span> {truncateMiddle(saved.name, 26)}
                    <X className="h-3 w-3" />
                  </button>
                ))}
              </div>
            ) : null}
          </Panel>

          <Panel>
            <PanelHeader title="2 · Output options" icon={Layers} />
            <div className="space-y-4 p-5">
              <div>
                <span className="label">Language</span>
                <div className="inline-flex w-full flex-wrap rounded-lg border border-ink-700/80 bg-ink-925/80 p-0.5" role="group" aria-label="Language">
                  {LANGUAGES.map((option) => (
                    <button
                      key={option.value}
                      type="button"
                      className={cx(
                        "flex-1 rounded-md px-3 py-1.5 text-[12px] font-medium transition-colors",
                        language === option.value ? "bg-ink-750 text-mist-100 shadow-sm" : "text-mist-400 hover:text-mist-200",
                      )}
                      onClick={() => setLanguage(option.value)}
                      aria-pressed={language === option.value}
                    >
                      {option.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <span className="label">Mode</span>
                <div className="grid gap-2 sm:grid-cols-2">
                  {MODES.map((option) => {
                    const active = mode === option.value;
                    return (
                      <button
                        key={option.value}
                        type="button"
                        onClick={() => setMode(option.value)}
                        className={cx(
                          "rounded-xl border px-3.5 py-2.5 text-left transition-colors",
                          active ? "border-signal-400/50 bg-signal-400/8" : "border-ink-750/80 bg-ink-925/60 hover:border-ink-600",
                        )}
                        aria-pressed={active}
                      >
                        <span className="block text-[13px] font-medium text-mist-100">{option.label}</span>
                        <span className="mt-0.5 block text-[11.5px] leading-relaxed text-mist-500">{option.hint}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <Field label="Client / function name" hint="Used for the generated client identifier and export filename.">
                <input
                  className="input input-mono"
                  value={clientName}
                  maxLength={60}
                  spellCheck={false}
                  onChange={(event) => setClientName(event.target.value)}
                  placeholder="apiClient"
                />
              </Field>

              {error ? (
                <p role="alert" className="rounded-xl border border-rose-500/30 bg-rose-500/8 px-3.5 py-2.5 text-[12.5px] text-rose-200">
                  {error}
                </p>
              ) : null}

              <Button variant="primary" className="w-full" icon={Code2} loading={generating} onClick={() => void generate()} disabled={totalPicked === 0}>
                Generate {LANGUAGES.find((item) => item.value === language)?.label} code
              </Button>
            </div>
          </Panel>
        </div>

        {/* Result */}
        <div className="min-w-0">
          <Panel className="xl:sticky xl:top-6">
            <PanelHeader
              title="Generated code"
              subtitle={
                result
                  ? `${result.filename} · ${MODES.find((item) => item.value === result.mode)?.label ?? result.mode} · ${result.language}`
                  : "Output appears here after generation"
              }
              icon={Terminal}
            />
            {generating ? (
              <LoadingBlock label="Generating code…" className="py-20" />
            ) : !result ? (
              <EmptyState
                icon={Code2}
                title="Nothing generated yet"
                description="Select endpoints or saved requests on the left, choose a language and mode, then press “Generate code”. You can copy the result or download it as a file."
              />
            ) : (
              <div className="p-4 sm:p-5">
                <CodeBlock code={result.content} filename={result.filename} language={result.language} maxHeight="660px" />
                <p className="mt-3 text-[12px] leading-relaxed text-mist-500">
                  Placeholders such as <code className="font-mono text-amber-200">••••••••</code> or{" "}
                  <code className="font-mono text-amber-200">&lt;YOUR_API_KEY&gt;</code> mark where secrets belonged. APIXTRACT never stores usable
                  credentials, so fill these in from your own secret manager before running the code.
                </p>
              </div>
            )}
          </Panel>
        </div>
      </div>
    </div>
  );
}
