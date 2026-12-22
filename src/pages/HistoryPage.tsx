import { ExternalLink, RefreshCw, RotateCcw, Search, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { StatusIndicator } from '../components/StatusBadge';
import { apiFetch, formatDuration, formatRelativeTime } from '../lib/api';
import type { Deployment, Project, StageStatus } from '../types';

interface HistoryPageProps {
  deployments: Deployment[];
  projects: Project[];
  onRefresh: () => void;
}

export function HistoryPage({ deployments, projects, onRefresh }: HistoryPageProps) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | StageStatus>('all');
  const [projectFilter, setProjectFilter] = useState<string>('all');
  const [selected, setSelected] = useState<Deployment | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const filtered = useMemo(() => {
    return deployments.filter((d) => {
      if (statusFilter !== 'all' && d.status !== statusFilter) return false;
      if (projectFilter !== 'all' && d.projectId !== projectFilter) return false;
      if (
        search &&
        !`${d.id} ${d.projectName} ${d.commitSha} ${d.branch} ${d.provider}`
          .toLowerCase()
          .includes(search.toLowerCase())
      ) {
        return false;
      }
      return true;
    });
  }, [deployments, statusFilter, projectFilter, search]);

  const handleAction = async (id: string, kind: 'rollback' | 'retry') => {
    setMessage(null);
    try {
      await apiFetch(`/api/deployments/${id}/${kind}`, { method: 'POST' });
      setMessage(`Deployment ${kind} completed.`);
      onRefresh();
    } catch (err) {
      setMessage(err instanceof Error ? err.message : `Unable to ${kind} deployment.`);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-xl font-bold text-slate-950 dark:text-white">
          Deployment History
        </h2>
        <p className="text-sm text-slate-600 dark:text-slate-400 mt-0.5">
          Search, filter, inspect, retry, or roll back historical deployments across all connected projects.
        </p>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px] max-w-sm">
          <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by project, commit, or ID..."
            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 pl-9 pr-3 py-2 text-sm"
          />
        </div>
        <select
          value={projectFilter}
          onChange={(e) => setProjectFilter(e.target.value)}
          aria-label="Filter by project"
          className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm"
        >
          <option value="all">All projects</option>
          {projects.map((p) => (
            <option key={p.id} value={p.id}>{p.name}</option>
          ))}
        </select>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as 'all' | StageStatus)}
          aria-label="Filter by status"
          className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm"
        >
          <option value="all">All statuses</option>
          <option value="successful">Successful</option>
          <option value="running">Running</option>
          <option value="failed">Failed</option>
          <option value="pending">Pending</option>
        </select>
      </div>

      {message && (
        <p role="status" className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-4 py-2.5 text-xs text-slate-700 dark:text-slate-300">
          {message}
        </p>
      )}

      {/* Data Table */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0f172a] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-left text-xs font-medium text-slate-500 dark:text-slate-400">
                <th className="px-5 py-3">Deployment ID</th>
                <th className="px-3 py-3">Project</th>
                <th className="px-3 py-3">Branch / Commit</th>
                <th className="px-3 py-3">Environment</th>
                <th className="px-3 py-3">Status</th>
                <th className="px-3 py-3 text-right">Duration</th>
                <th className="px-3 py-3 text-right">Date</th>
                <th className="px-5 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-5 py-10 text-center text-sm text-slate-500">
                    No deployments match your filters.
                  </td>
                </tr>
              ) : (
                filtered.map((dep) => (
                  <tr key={dep.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="px-5 py-3 font-mono text-xs text-slate-700 dark:text-slate-300">
                      <button
                        type="button"
                        onClick={() => setSelected(dep)}
                        className="hover:text-blue-600 hover:underline cursor-pointer"
                      >
                        {dep.id.slice(0, 14)}
                      </button>
                    </td>
                    <td className="px-3 py-3 font-medium text-slate-900 dark:text-white whitespace-nowrap">
                      {dep.projectName}
                      {dep.isDemo && <span className="ml-1.5 text-xs font-normal text-amber-600 dark:text-amber-400">Demo</span>}
                    </td>
                    <td className="px-3 py-3 font-mono text-xs text-slate-600 dark:text-slate-400">
                      {dep.branch} · {dep.commitSha}
                    </td>
                    <td className="px-3 py-3 text-xs capitalize text-slate-600 dark:text-slate-400">
                      {dep.environment} · {dep.provider}
                    </td>
                    <td className="px-3 py-3">
                      <StatusIndicator status={dep.status} />
                    </td>
                    <td className="px-3 py-3 text-right font-mono text-xs text-slate-500 tabular-nums">
                      {formatDuration(dep.durationSec)}
                    </td>
                    <td className="px-3 py-3 text-right text-xs text-slate-500 whitespace-nowrap tabular-nums">
                      {formatRelativeTime(dep.createdAt)}
                    </td>
                    <td className="px-5 py-3 text-right whitespace-nowrap space-x-2">
                      {dep.status === 'successful' && (
                        <button
                          type="button"
                          onClick={() => handleAction(dep.id, 'rollback')}
                          className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                        >
                          <RotateCcw className="h-3 w-3" aria-hidden="true" />
                          <span>Rollback</span>
                        </button>
                      )}
                      {dep.status === 'failed' && (
                        <button
                          type="button"
                          onClick={() => handleAction(dep.id, 'retry')}
                          className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                        >
                          <RefreshCw className="h-3 w-3" aria-hidden="true" />
                          <span>Retry</span>
                        </button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Details Modal */}
      {selected && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <div className="w-full max-w-lg rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0f172a] p-6 space-y-4">
            <div className="flex items-start justify-between">
              <div>
                <h3 className="font-display text-base font-semibold text-slate-950 dark:text-white">
                  Deployment Details
                </h3>
                <p className="font-mono text-xs text-slate-500 mt-0.5">{selected.id}</p>
              </div>
              <button
                type="button"
                onClick={() => setSelected(null)}
                className="rounded-lg p-1 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                aria-label="Close deployment details"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <dl className="grid grid-cols-2 gap-3 text-xs border-y border-slate-200 dark:border-slate-800 py-4">
              <div><dt className="text-slate-500">Project</dt><dd className="font-medium mt-0.5">{selected.projectName}</dd></div>
              <div><dt className="text-slate-500">Status</dt><dd className="mt-0.5"><StatusIndicator status={selected.status} /></dd></div>
              <div><dt className="text-slate-500">Provider</dt><dd className="font-medium capitalize mt-0.5">{selected.provider}</dd></div>
              <div><dt className="text-slate-500">Environment</dt><dd className="font-medium capitalize mt-0.5">{selected.environment}</dd></div>
              <div><dt className="text-slate-500">Commit</dt><dd className="font-mono mt-0.5">{selected.commitSha}</dd></div>
              <div><dt className="text-slate-500">Execution Mode</dt><dd className="mt-0.5">{selected.isDemo ? 'Demo Record' : 'Provider API'}</dd></div>
            </dl>
            {selected.note && <p className="text-xs text-slate-600 dark:text-slate-400">{selected.note}</p>}
            {selected.deploymentUrl && !selected.isDemo && (
              <a
                href={selected.deploymentUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 text-sm font-medium text-blue-600 hover:underline"
              >
                <span>{selected.deploymentUrl}</span>
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
