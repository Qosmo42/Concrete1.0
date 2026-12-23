import { Link } from "react-router-dom";
import {
  Activity,
  ArrowUpRight,
  BookOpen,
  Code2,
  Compass,
  FolderKanban,
  GitCompareArrows,
  Globe,
  History,
  KeyRound,
  Layers,
  RefreshCw,
  Send,
  Server,
  ShieldCheck,
  UploadCloud,
} from "lucide-react";
import { api, errorMessage } from "../lib/api";
import { useAsync, useNow } from "../lib/hooks";
import { kindLabel, methodColor, pluralize, relativeTime } from "../lib/format";
import { MethodBadge, StatusPill } from "../components/MethodBadge";
import { Button, EmptyState, ErrorBanner, LoadingBlock, Panel, PanelHeader, PageHeader, cx } from "../components/ui";

function StatCard({
  label,
  value,
  sub,
  icon: Icon,
  to,
  accent = false,
}: {
  label: string;
  value: number | string;
  sub: string;
  icon: typeof Layers;
  to: string;
  accent?: boolean;
}) {
  return (
    <Link
      to={to}
      className={cx(
        "panel group relative overflow-hidden p-5 transition-all duration-200 hover:-translate-y-0.5 hover:border-ink-600",
        accent && "border-signal-400/25",
      )}
    >
      {accent ? <div className="pointer-events-none absolute -top-16 -right-12 h-36 w-36 rounded-full bg-signal-400/10 blur-2xl" /> : null}
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="eyebrow">{label}</p>
          <p className="mt-2.5 text-[30px] leading-none font-semibold tracking-tight text-mist-100 tabular-nums">{value}</p>
        </div>
        <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-ink-700 bg-ink-850 text-mist-300 transition-colors group-hover:border-signal-400/40 group-hover:text-signal-300">
          <Icon className="h-4 w-4" />
        </span>
      </div>
      <p className="mt-3 text-[12px] text-mist-400">{sub}</p>
    </Link>
  );
}

const QUICK_ACTIONS = [
  { to: "/imports", label: "Import a capture", hint: "HAR, Postman, OpenAPI, cURL, JSON", icon: UploadCloud },
  { to: "/explorer", label: "Explore endpoints", hint: "Search, filter, inspect schemas", icon: Compass },
  { to: "/docs", label: "Generate docs", hint: "OpenAPI 3.1 or Markdown", icon: BookOpen },
  { to: "/codegen", label: "Generate a client", hint: "JavaScript, TypeScript, Python, cURL", icon: Code2 },
  { to: "/compare", label: "Compare responses", hint: "Structural JSON diffs", icon: GitCompareArrows },
];

export default function Dashboard() {
  const dashboard = useAsync((signal) => api.dashboard(signal), []);
  const collections = useAsync((signal) => api.listCollections(signal), []);
  const now = useNow(15_000);

  const data = dashboard.data;
  const loading = dashboard.loading && !data;

  const refresh = () => {
    dashboard.reload();
    collections.reload();
  };

  return (
    <div>
      <PageHeader
        title="Dashboard"
        subtitle="A live view of everything APIXTRACT has discovered, stored and sent. Every number comes straight from your local workspace database."
        actions={
          <>
            <Button variant="ghost" icon={RefreshCw} onClick={refresh} loading={dashboard.loading}>
              Refresh
            </Button>
            <Link to="/builder" className="btn">
              <Send className="h-4 w-4" />
              New request
            </Link>
            <Link to="/imports" className="btn btn-primary">
              <UploadCloud className="h-4 w-4" />
              Import capture
            </Link>
          </>
        }
      />

      {dashboard.error && !data ? (
        <ErrorBanner message={dashboard.error} onRetry={dashboard.reload} className="mb-6" />
      ) : null}

      {loading ? (
        <Panel>
          <LoadingBlock label="Reading workspace data…" />
        </Panel>
      ) : null}

      {data ? (
        <div className="space-y-6">
          {!data.has_data ? (
            <Panel className="relative overflow-hidden">
              <div className="grid-noise pointer-events-none absolute inset-0 opacity-40" />
              <div className="relative grid gap-8 p-6 lg:grid-cols-[1.15fr_1fr] lg:p-8">
                <div>
                  <p className="eyebrow text-signal-400">Getting started</p>
                  <h2 className="mt-2 text-2xl font-semibold text-balance text-mist-100">
                    Your workspace is empty. Import real API traffic to begin.
                  </h2>
                  <p className="mt-3 max-w-xl text-[13.5px] leading-relaxed text-mist-400">
                    APIXTRACT turns captured traffic and API specifications into a structured, searchable endpoint catalogue —
                    then helps you test, document and ship against it. Nothing leaves this machine.
                  </p>
                  <div className="mt-6 flex flex-wrap gap-2">
                    <Link to="/imports" className="btn btn-primary">
                      <UploadCloud className="h-4 w-4" />
                      Open Import Center
                    </Link>
                    <button type="button" className="btn" onClick={refresh} disabled={dashboard.loading}>
                      <RefreshCw className="h-4 w-4" />
                      Reload dashboard
                    </button>
                  </div>
                  <p className="mt-4 text-[12px] text-mist-500">
                    Want demo data first? Run <code className="rounded bg-ink-800 px-1.5 py-0.5 text-mist-300">.venv/bin/python scripts/seed_demo.py</code> from the project root, then reload.
                  </p>
                </div>
                <div className="rounded-2xl border border-ink-750/80 bg-ink-925/70 p-5">
                  <p className="eyebrow">Supported inputs</p>
                  <ul className="mt-3 space-y-2.5 text-[13px] text-mist-300">
                    {[
                      ["HAR 1.2", "Browser DevTools / proxy captures"],
                      ["Postman Collection", "v2.0 and v2.1 JSON exports"],
                      ["OpenAPI 3.x / Swagger 2.0", "JSON or YAML specifications"],
                      ["cURL commands", "Paste one or many commands"],
                      ["JSON request lists", "Simple method + URL definitions"],
                    ].map(([name, hint]) => (
                      <li key={name} className="flex items-start gap-2.5">
                        <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-signal-400" />
                        <span>
                          <span className="font-medium text-mist-100">{name}</span>
                          <span className="text-mist-500"> — {hint}</span>
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </Panel>
          ) : null}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard
              label="Discovered endpoints"
              value={data.counts.endpoints}
              sub={`${data.counts.hosts} ${pluralize(data.counts.hosts, "host")} · ${data.counts.saved_endpoints} starred`}
              icon={Layers}
              to="/explorer"
              accent
            />
            <StatCard
              label="Imports"
              value={data.counts.imports}
              sub={data.recent_imports[0] ? `Last: ${data.recent_imports[0].name || kindLabel(data.recent_imports[0].kind)}` : "No captures imported yet"}
              icon={UploadCloud}
              to="/imports"
            />
            <StatCard
              label="Collections"
              value={data.counts.collections}
              sub={`${data.counts.saved_requests} saved ${pluralize(data.counts.saved_requests, "request")}`}
              icon={FolderKanban}
              to="/collections"
            />
            <StatCard
              label="Requests sent"
              value={data.counts.history}
              sub={data.recent_history[0] ? `Last: ${data.recent_history[0].method} ${data.recent_history[0].status_code ?? "error"}` : "No requests sent yet"}
              icon={History}
              to="/builder"
            />
          </div>

          <div className="grid gap-6 xl:grid-cols-3">
            {/* Method distribution */}
            <Panel className="xl:col-span-2">
              <PanelHeader
                title="HTTP method distribution"
                subtitle="Endpoints grouped by method across every import"
                icon={Activity}
              />
              {data.methods.length === 0 ? (
                <EmptyState icon={Activity} title="No endpoints yet" description="Import a capture to see how your API is composed." compact />
              ) : (
                <div className="space-y-4 p-5">
                  {data.methods.map((row) => {
                    const pct = data.counts.endpoints ? Math.round((row.count / data.counts.endpoints) * 100) : 0;
                    return (
                      <div key={row.method} className="grid grid-cols-[64px_1fr_88px] items-center gap-3">
                        <MethodBadge method={row.method} size="sm" />
                        <div className="h-2 overflow-hidden rounded-full bg-ink-800">
                          <div
                            className="h-full rounded-full transition-all duration-500"
                            style={{ width: `${Math.max(pct, 2)}%`, backgroundColor: methodColor(row.method) }}
                          />
                        </div>
                        <div className="text-right font-mono text-[12px] text-mist-300 tabular-nums">
                          {row.count}
                          <span className="ml-1.5 text-mist-500">{pct}%</span>
                        </div>
                      </div>
                    );
                  })}
                  <div className="flex flex-wrap gap-x-6 gap-y-1 border-t border-ink-800/80 pt-4 text-[12px] text-mist-400">
                    <span>
                      <span className="font-mono text-mist-100">{data.counts.endpoints}</span> endpoints total
                    </span>
                    <span>
                      <span className="font-mono text-mist-100">{data.counts.hosts}</span> hosts
                    </span>
                    <span>
                      <span className="font-mono text-mist-100">{data.counts.saved_endpoints}</span> starred for follow-up
                    </span>
                  </div>
                </div>
              )}
            </Panel>

            {/* Backend & security */}
            <Panel>
              <PanelHeader title="Backend & security" subtitle="Local API server status" icon={Server} />
              <div className="space-y-4 p-5">
                <div className="flex items-center gap-3 rounded-xl border border-emerald-400/20 bg-emerald-400/5 px-3.5 py-3">
                  <span className="relative flex h-2.5 w-2.5">
                    <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-50" />
                    <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-emerald-400" />
                  </span>
                  <div>
                    <p className="text-[13px] font-medium text-mist-100">Connected</p>
                    <p className="text-[11.5px] text-mist-500">FastAPI · SQLite · workspace-local</p>
                  </div>
                </div>
                <dl className="space-y-2.5 text-[12.5px]">
                  <div className="flex items-center justify-between gap-3">
                    <dt className="text-mist-500">Request timeout</dt>
                    <dd className="font-mono text-mist-200">{data.settings.request_timeout}s</dd>
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <dt className="text-mist-500">Max response size</dt>
                    <dd className="font-mono text-mist-200">{Math.round(data.settings.max_response_bytes / 1024)} KB</dd>
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <dt className="text-mist-500">Private network testing</dt>
                    <dd
                      className={cx(
                        "inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-[11px] font-semibold",
                        data.settings.allow_private_network
                          ? "border-amber-400/30 bg-amber-400/10 text-amber-300"
                          : "border-emerald-400/25 bg-emerald-400/8 text-emerald-300",
                      )}
                    >
                      {data.settings.allow_private_network ? "Enabled" : "Blocked (safe)"}
                    </dd>
                  </div>
                </dl>
                <Link to="/settings" className="btn btn-sm w-full">
                  <ShieldCheck className="h-3.5 w-3.5" />
                  Security settings
                </Link>
              </div>
            </Panel>
          </div>

          <div className="grid gap-6 xl:grid-cols-3">
            {/* Recent requests */}
            <Panel className="xl:col-span-2">
              <PanelHeader
                title="Recent requests"
                subtitle="Latest executions recorded in history (secrets masked)"
                icon={History}
                actions={
                  <Link to="/builder" className="btn btn-ghost btn-sm">
                    Open Builder
                    <ArrowUpRight className="h-3.5 w-3.5" />
                  </Link>
                }
              />
              {data.recent_history.length === 0 ? (
                <EmptyState
                  icon={Send}
                  title="No requests sent yet"
                  description="Use the Request Builder to send your first request. Responses and timings will appear here."
                  action={
                    <Link to="/builder" className="btn btn-primary btn-sm">
                      <Send className="h-3.5 w-3.5" />
                      Open Request Builder
                    </Link>
                  }
                  compact
                />
              ) : (
                <div className="scroll-thin overflow-x-auto">
                  <table className="table-base">
                    <thead>
                      <tr>
                        <th>Method</th>
                        <th>URL</th>
                        <th>Status</th>
                        <th className="text-right">Time</th>
                        <th className="text-right">When</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.recent_history.map((entry) => (
                        <tr key={entry.id}>
                          <td>
                            <MethodBadge method={entry.method} size="sm" />
                          </td>
                          <td className="max-w-[280px]">
                            <p className="truncate font-mono text-[12px] text-mist-200" title={entry.url}>
                              {entry.url}
                            </p>
                          </td>
                          <td>
                            <StatusPill code={entry.status_code} />
                          </td>
                          <td className="text-right font-mono text-[12px] text-mist-400">{Math.round(entry.duration_ms)} ms</td>
                          <td className="text-right text-[12px] whitespace-nowrap text-mist-500">{relativeTime(entry.created_at, now)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Panel>

            {/* Recent imports */}
            <Panel>
              <PanelHeader
                title="Recent imports"
                subtitle="Sources feeding the catalogue"
                icon={UploadCloud}
                actions={
                  <Link to="/imports" className="btn btn-ghost btn-sm">
                    View all
                  </Link>
                }
              />
              {data.recent_imports.length === 0 ? (
                <EmptyState icon={UploadCloud} title="Nothing imported yet" description="Drop a HAR file or paste a cURL command to get started." compact />
              ) : (
                <ul className="divide-y divide-ink-800/80">
                  {data.recent_imports.map((source) => (
                    <li key={source.id} className="flex items-center gap-3 px-5 py-3">
                      <span className="badge shrink-0">{kindLabel(source.kind)}</span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[13px] font-medium text-mist-100">{source.name || source.filename || `Import #${source.id}`}</p>
                        <p className="text-[11.5px] text-mist-500">
                          {source.item_count} {pluralize(source.item_count, "endpoint")} · {relativeTime(source.imported_at, now)}
                        </p>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
          </div>

          <div className="grid gap-6 xl:grid-cols-3">
            {/* Hosts & auth */}
            <Panel>
              <PanelHeader title="Hosts & authentication" subtitle="Where your endpoints live and how they authenticate" icon={Globe} />
              <div className="space-y-5 p-5">
                <div>
                  <p className="eyebrow mb-2.5">Top hosts</p>
                  {data.hosts.length === 0 ? (
                    <p className="text-[12.5px] text-mist-500">No hosts discovered yet.</p>
                  ) : (
                    <div className="space-y-2.5">
                      {data.hosts.map((row) => {
                        const pct = data.counts.endpoints ? Math.round((row.count / data.counts.endpoints) * 100) : 0;
                        return (
                          <div key={row.host}>
                            <div className="mb-1 flex items-center justify-between gap-3 text-[12px]">
                              <span className="truncate font-mono text-mist-200">{row.host}</span>
                              <span className="font-mono text-mist-500">{row.count}</span>
                            </div>
                            <div className="h-1.5 overflow-hidden rounded-full bg-ink-800">
                              <div className="h-full rounded-full bg-gradient-to-r from-signal-400 to-teal-300" style={{ width: `${Math.max(pct, 3)}%` }} />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
                <div>
                  <p className="eyebrow mb-2.5">Auth detection</p>
                  {data.auth_schemes.length === 0 ? (
                    <p className="text-[12.5px] text-mist-500">Auth schemes are detected on import.</p>
                  ) : (
                    <div className="flex flex-wrap gap-2">
                      {data.auth_schemes.map((row) => (
                        <span key={row.scheme} className="chip">
                          <KeyRound className="h-3 w-3 text-signal-300" />
                          <span className="font-mono">{row.scheme === "none" ? "public" : row.scheme}</span>
                          <span className="text-mist-500">{row.count}</span>
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </Panel>

            {/* Collections */}
            <Panel>
              <PanelHeader
                title="Collections"
                subtitle="Saved requests organised by workflow"
                icon={FolderKanban}
                actions={
                  <Link to="/collections" className="btn btn-ghost btn-sm">
                    Manage
                  </Link>
                }
              />
              {collections.error ? (
                <div className="p-5">
                  <ErrorBanner message={errorMessage(collections.error)} onRetry={collections.reload} />
                </div>
              ) : collections.data && collections.data.items.length > 0 ? (
                <ul className="divide-y divide-ink-800/80">
                  {collections.data.items.slice(0, 5).map((collection) => (
                    <li key={collection.id}>
                      <Link to={`/collections?c=${collection.id}`} className="flex items-center gap-3 px-5 py-3 transition-colors hover:bg-ink-850/60">
                        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-ink-700 bg-ink-850 text-signal-300">
                          <FolderKanban className="h-3.5 w-3.5" />
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-[13px] font-medium text-mist-100">{collection.name}</p>
                          <p className="truncate text-[11.5px] text-mist-500">
                            {collection.request_count} {pluralize(collection.request_count, "request")}
                            {collection.description ? ` · ${collection.description}` : ""}
                          </p>
                        </div>
                        <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-mist-500" />
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : (
                <EmptyState
                  icon={FolderKanban}
                  title="No collections yet"
                  description="Group related requests so you can re-run a workflow in one place."
                  action={
                    <Link to="/collections" className="btn btn-sm">
                      Create a collection
                    </Link>
                  }
                  compact
                />
              )}
            </Panel>

            {/* Quick actions */}
            <Panel>
              <PanelHeader title="Jump back in" subtitle="Common next steps" icon={ArrowUpRight} />
              <ul className="p-3">
                {QUICK_ACTIONS.map((action) => (
                  <li key={action.to}>
                    <Link to={action.to} className="group flex items-center gap-3 rounded-xl px-3 py-2.5 transition-colors hover:bg-ink-850/70">
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-ink-700 bg-ink-850 text-mist-300 transition-colors group-hover:border-signal-400/40 group-hover:text-signal-300">
                        <action.icon className="h-3.5 w-3.5" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-[13px] font-medium text-mist-100">{action.label}</span>
                        <span className="block truncate text-[11.5px] text-mist-500">{action.hint}</span>
                      </span>
                      <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-mist-500 opacity-0 transition-opacity group-hover:opacity-100" />
                    </Link>
                  </li>
                ))}
              </ul>
            </Panel>
          </div>
        </div>
      ) : null}
    </div>
  );
}
