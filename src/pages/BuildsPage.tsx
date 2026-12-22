import {
  CheckCircle2,
  Copy,
  Download,
  Search,
  Terminal,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { StatusIndicator } from '../components/StatusBadge';
import { apiFetch, formatDuration, formatRelativeTime } from '../lib/api';
import type { Build, BuildLogEntry, LogLevel } from '../types';

interface BuildsPageProps {
  builds: Build[];
  initialSelectedBuildId: string | null;
  liveLogs: Record<string, BuildLogEntry[]>;
  onClearSelectedBuild: () => void;
}

const LEVEL_COLORS: Record<LogLevel, string> = {
  info: 'text-slate-300',
  command: 'text-blue-300',
  success: 'text-emerald-400',
  warn: 'text-amber-300',
  error: 'text-red-400',
};

export function BuildsPage({
  builds,
  initialSelectedBuildId,
  liveLogs,
  onClearSelectedBuild,
}: BuildsPageProps) {
  const [selectedId, setSelectedId] = useState<string | null>(
    initialSelectedBuildId || builds[0]?.id || null,
  );
  const [fetchedLogs, setFetchedLogs] = useState<Record<string, BuildLogEntry[]>>({});
  const [search, setSearch] = useState('');
  const [levelFilter, setLevelFilter] = useState<'all' | LogLevel>('all');
  const [stageFilter, setStageFilter] = useState<string>('all');
  const [autoScroll, setAutoScroll] = useState(true);
  const [copied, setCopied] = useState(false);
  const consoleEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (initialSelectedBuildId) {
      setSelectedId(initialSelectedBuildId);
      onClearSelectedBuild();
    }
  }, [initialSelectedBuildId, onClearSelectedBuild]);

  useEffect(() => {
    if (!selectedId && builds[0]) {
      setSelectedId(builds[0].id);
    }
  }, [builds, selectedId]);

  useEffect(() => {
    if (!selectedId) return;
    let cancelled = false;
    apiFetch<{ logs: BuildLogEntry[] }>(`/api/builds/${selectedId}/logs`)
      .then((res) => {
        if (!cancelled) {
          setFetchedLogs((prev) => ({ ...prev, [selectedId]: res.logs }));
        }
      })
      .catch(() => {
        // Ignore transient fetch errors
      });
    return () => {
      cancelled = true;
    };
  }, [selectedId]);

  const activeBuild = builds.find((b) => b.id === selectedId) || null;

  const mergedLogs = useMemo(() => {
    if (!selectedId) return [];
    const seen = new Set<string>();
    const combined: BuildLogEntry[] = [];
    for (const entry of [...(fetchedLogs[selectedId] || []), ...(liveLogs[selectedId] || [])]) {
      if (!seen.has(entry.id)) {
        seen.add(entry.id);
        combined.push(entry);
      }
    }
    return combined.sort(
      (a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime(),
    );
  }, [selectedId, fetchedLogs, liveLogs]);

  const filteredLogs = useMemo(() => {
    return mergedLogs.filter((l) => {
      if (levelFilter !== 'all' && l.level !== levelFilter) return false;
      if (stageFilter !== 'all' && l.stageKey !== stageFilter) return false;
      if (search && !l.message.toLowerCase().includes(search.toLowerCase())) return false;
      return true;
    });
  }, [mergedLogs, levelFilter, stageFilter, search]);

  useEffect(() => {
    if (autoScroll && consoleEndRef.current) {
      consoleEndRef.current.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }
  }, [filteredLogs.length, autoScroll]);

  const handleCopy = async () => {
    const text = filteredLogs
      .map((l) => `[${l.timestamp}] [${l.stageKey}] [${l.level.toUpperCase()}] ${l.message}`)
      .join('\n');
    await navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  const handleDownload = () => {
    if (!activeBuild) return;
    const text = mergedLogs
      .map((l) => `[${l.timestamp}] [${l.stageKey}] [${l.level.toUpperCase()}] ${l.message}`)
      .join('\n');
    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `build-${activeBuild.buildNumber}.log`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-xl font-bold text-slate-950 dark:text-white">
          Build Monitoring & Live Logs
        </h2>
        <p className="text-sm text-slate-600 dark:text-slate-400 mt-0.5">
          Inspect real-time pipeline execution logs, automated test outcomes, and stage durations.
        </p>
      </div>

      {builds.length === 0 ? (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0f172a] p-12 text-center text-sm text-slate-500">
          No build records yet. Trigger a pipeline from Pipeline Builder to stream live logs here.
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Build list */}
          <div className="lg:col-span-4 space-y-2 max-h-[700px] overflow-y-auto custom-scroll pr-1">
            {builds.map((b) => {
              const selected = b.id === selectedId;
              return (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => {
                    setSelectedId(b.id);
                    setStageFilter('all');
                  }}
                  className={`w-full text-left rounded-xl border p-3.5 transition-colors cursor-pointer ${
                    selected
                      ? 'border-blue-600 bg-blue-50/50 dark:bg-blue-950/30'
                      : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0f172a] hover:border-slate-300 dark:hover:border-slate-700'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs font-semibold text-slate-900 dark:text-white tabular-nums">
                      #{b.buildNumber} · {b.projectName}
                    </span>
                    <StatusIndicator status={b.status} />
                  </div>
                  <p className="mt-1 text-xs text-slate-600 dark:text-slate-400 truncate">
                    <span className="font-mono mr-1">{b.commitSha}</span>
                    {b.commitMessage}
                  </p>
                  <div className="mt-2 flex items-center justify-between text-[11px] text-slate-500">
                    <span className="capitalize">
                      {b.triggerType} · {b.branch}
                      {b.isDemo ? ' · Demo' : ''}
                    </span>
                    <span className="font-mono tabular-nums">
                      {formatDuration(b.durationSec)} · {formatRelativeTime(b.createdAt)}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Active Build Log Console */}
          {activeBuild && (
            <div className="lg:col-span-8 space-y-4">
              {/* Summary & Test Results */}
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0f172a] p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-3">
                      <h3 className="font-display text-base font-semibold text-slate-950 dark:text-white">
                        Build #{activeBuild.buildNumber} — {activeBuild.projectName}
                      </h3>
                      <StatusIndicator status={activeBuild.status} />
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                      Branch <code className="font-mono">{activeBuild.branch}</code> · Commit <code className="font-mono">{activeBuild.commitSha}</code> · Mode:{' '}
                      {activeBuild.executionMode === 'github_actions' ? 'GitHub Actions' : 'Demo Simulation'}
                    </p>
                  </div>
                  <div className="text-right text-xs">
                    {activeBuild.testsExecuted ? (
                      <div className="font-mono tabular-nums">
                        <span className="text-emerald-700 dark:text-emerald-400">{activeBuild.testsPassed} passed</span>
                        <span className="mx-1.5 text-slate-400">/</span>
                        <span className={activeBuild.testsFailed > 0 ? 'text-red-700 dark:text-red-400' : 'text-slate-500'}>
                          {activeBuild.testsFailed} failed
                        </span>
                      </div>
                    ) : (
                      <span className="text-slate-500">Tests not yet executed</span>
                    )}
                    <p className="text-slate-500 mt-0.5 tabular-nums">Duration: {formatDuration(activeBuild.durationSec)}</p>
                  </div>
                </div>

                {/* Stage filter buttons */}
                <div className="mt-4 flex flex-wrap items-center gap-1.5 pt-4 border-t border-slate-200 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={() => setStageFilter('all')}
                    className={`rounded-md px-2.5 py-1 text-xs font-medium cursor-pointer transition-colors ${
                      stageFilter === 'all'
                        ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                        : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    All stages
                  </button>
                  {activeBuild.stages.map((st) => (
                    <button
                      key={st.key}
                      type="button"
                      onClick={() => setStageFilter(st.key)}
                      className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium cursor-pointer transition-colors ${
                        stageFilter === st.key
                          ? 'bg-blue-600 text-white'
                          : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                      }`}
                    >
                      <span>{st.name.split(' ')[0]}</span>
                    </button>
                  ))}
                </div>
              </div>

              {/* Log Terminal */}
              <div className="rounded-xl border border-slate-800 bg-[#0b1120] overflow-hidden">
                <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-b border-slate-800 bg-[#0f172a]">
                  <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[200px]">
                    <Terminal className="h-4 w-4 text-slate-400 shrink-0" aria-hidden="true" />
                    <div className="relative flex-1 max-w-xs">
                      <Search className="h-3.5 w-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2" aria-hidden="true" />
                      <input
                        type="text"
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                        placeholder="Search logs..."
                        className="w-full rounded-md border border-slate-700 bg-slate-900 pl-8 pr-2.5 py-1 text-xs text-slate-200 placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
                      />
                    </div>
                    <select
                      value={levelFilter}
                      onChange={(e) => setLevelFilter(e.target.value as 'all' | LogLevel)}
                      aria-label="Filter log level"
                      className="rounded-md border border-slate-700 bg-slate-900 px-2 py-1 text-xs text-slate-200"
                    >
                      <option value="all">All levels</option>
                      <option value="info">Info</option>
                      <option value="command">Command</option>
                      <option value="success">Success</option>
                      <option value="warn">Warning</option>
                      <option value="error">Error</option>
                    </select>
                  </div>

                  <div className="flex items-center gap-2">
                    <label className="inline-flex items-center gap-1.5 text-xs text-slate-300 cursor-pointer whitespace-nowrap">
                      <input
                        type="checkbox"
                        checked={autoScroll}
                        onChange={(e) => setAutoScroll(e.target.checked)}
                        className="rounded border-slate-600"
                      />
                      <span>Auto-scroll</span>
                    </label>
                    <button
                      type="button"
                      onClick={handleCopy}
                      className="inline-flex items-center gap-1 rounded-md border border-slate-700 px-2.5 py-1 text-xs text-slate-200 hover:bg-slate-800 cursor-pointer"
                    >
                      {copied ? <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                      <span>{copied ? 'Copied' : 'Copy'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleDownload}
                      className="inline-flex items-center gap-1 rounded-md border border-slate-700 px-2.5 py-1 text-xs text-slate-200 hover:bg-slate-800 cursor-pointer"
                    >
                      <Download className="h-3.5 w-3.5" />
                      <span>Download</span>
                    </button>
                  </div>
                </div>

                <div className="h-[420px] overflow-y-auto custom-scroll p-4 font-mono text-xs space-y-1.5 leading-relaxed">
                  {filteredLogs.length === 0 ? (
                    <p className="text-slate-500">No log lines match the current filter.</p>
                  ) : (
                    filteredLogs.map((line) => (
                      <div key={line.id} className="flex items-start gap-3">
                        <span className="text-slate-500 shrink-0 tabular-nums">
                          {new Date(line.timestamp).toLocaleTimeString('en-US', { hour12: false })}
                        </span>
                        <span className="text-slate-400 shrink-0 w-16 truncate">[{line.stageKey}]</span>
                        <span className={`${LEVEL_COLORS[line.level]} break-words flex-1`}>
                          {line.message}
                        </span>
                      </div>
                    ))
                  )}
                  <div ref={consoleEndRef} />
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
