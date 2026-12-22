import { ArrowRight, ExternalLink, Plus, Terminal } from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { StatusIndicator } from '../components/StatusBadge';
import { formatDuration, formatRelativeTime } from '../lib/api';
import type {
  AnalyticsData,
  Build,
  Deployment,
  PageRoute,
  Pipeline,
  Project,
} from '../types';

interface DashboardPageProps {
  analytics: AnalyticsData | null;
  projects: Project[];
  pipelines: Pipeline[];
  builds: Build[];
  deployments: Deployment[];
  darkMode: boolean;
  onNavigate: (route: PageRoute) => void;
  onSelectBuild: (buildId: string) => void;
  onTriggerPipeline: (pipelineId: string) => void;
}

export function DashboardPage({
  analytics,
  projects,
  pipelines,
  builds,
  deployments,
  darkMode,
  onNavigate,
  onSelectBuild,
  onTriggerPipeline,
}: DashboardPageProps) {
  const kpis = analytics?.kpis;
  const gridColor = darkMode ? '#1e293b' : '#e2e8f0';
  const tickColor = darkMode ? '#94a3b8' : '#64748b';
  const tooltipStyle = {
    backgroundColor: darkMode ? '#0f172a' : '#ffffff',
    border: `1px solid ${gridColor}`,
    borderRadius: '8px',
    color: darkMode ? '#f8fafc' : '#0f172a',
    fontSize: '12px',
  };

  const kpiCards = [
    { label: 'Total Projects', value: kpis?.totalProjects ?? projects.length, detail: 'Connected repositories' },
    { label: 'Total Deployments', value: kpis?.totalDeployments ?? deployments.length, detail: 'All environments' },
    { label: 'Successful Builds', value: kpis?.successfulBuilds ?? builds.filter((b) => b.status === 'successful').length, detail: 'Verified passes' },
    { label: 'Failed Builds', value: kpis?.failedBuilds ?? builds.filter((b) => b.status === 'failed').length, detail: 'Blocked deploys' },
    { label: 'Active Pipelines', value: kpis?.activePipelines ?? pipelines.filter((p) => p.enabled).length, detail: `of ${kpis?.totalPipelines ?? pipelines.length} configured` },
    { label: 'Success Rate', value: `${kpis?.successRate ?? 0}%`, detail: `Avg build ${formatDuration(kpis?.avgBuildDurationSec ?? 0)}` },
  ];

  const recentProjects = projects.slice(0, 4);
  const recentDeployments = deployments.slice(0, 5);
  const recentBuilds = builds.slice(0, 5);

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-xl font-bold text-slate-950 dark:text-white">
            Overview
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-0.5">
            All metrics are calculated directly from your stored project, build, and deployment records.
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => onNavigate('projects')}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>New Project</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('pipelines')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-4 py-2 text-sm font-medium text-slate-900 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <span>Pipelines</span>
          </button>
        </div>
      </div>

      {/* 6 KPI Cards */}
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-4">
        {kpiCards.map((card) => (
          <div
            key={card.label}
            className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0f172a] p-4"
          >
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">{card.label}</p>
            <p className="mt-2 font-display text-2xl font-bold tracking-tight text-slate-950 dark:text-white tabular-nums">
              {card.value}
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-500">{card.detail}</p>
          </div>
        ))}
      </div>

      {/* Interactive Charts Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0f172a] p-5">
          <div className="flex items-center justify-between mb-4">
            <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
              Daily Deployments (Last 7 Days)
            </h3>
            <span className="text-xs text-slate-500 dark:text-slate-400">Count</span>
          </div>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={analytics?.dailyTrends || []}>
                <defs>
                  <linearGradient id="deployGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#2563eb" stopOpacity={0.25} />
                    <stop offset="95%" stopColor="#2563eb" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
                <XAxis dataKey="label" tick={{ fill: tickColor, fontSize: 12 }} axisLine={false} tickLine={false} />
                <YAxis allowDecimals={false} tick={{ fill: tickColor, fontSize: 12 }} axisLine={false} tickLine={false} width={28} />
                <Tooltip contentStyle={tooltipStyle} />
                <Area type="monotone" dataKey="deployments" stroke="#2563eb" strokeWidth={2} fill="url(#deployGrad)" name="Deployments" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0f172a] p-5">
          <div className="flex items-center justify-between mb-4">
            <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
              Successful vs Failed Builds
            </h3>
            <span className="text-xs text-slate-500 dark:text-slate-400">7-day breakdown</span>
          </div>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={analytics?.dailyTrends || []}>
                <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
                <XAxis dataKey="label" tick={{ fill: tickColor, fontSize: 12 }} axisLine={false} tickLine={false} />
                <YAxis allowDecimals={false} tick={{ fill: tickColor, fontSize: 12 }} axisLine={false} tickLine={false} width={28} />
                <Tooltip contentStyle={tooltipStyle} />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Bar dataKey="successful" fill="#16a34a" radius={[4, 4, 0, 0]} name="Successful" />
                <Bar dataKey="failed" fill="#dc2626" radius={[4, 4, 0, 0]} name="Failed" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0f172a] p-5">
          <div className="flex items-center justify-between mb-4">
            <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
              Build Duration Trend
            </h3>
            <span className="text-xs text-slate-500 dark:text-slate-400">Seconds (avg)</span>
          </div>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={analytics?.dailyTrends || []}>
                <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
                <XAxis dataKey="label" tick={{ fill: tickColor, fontSize: 12 }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fill: tickColor, fontSize: 12 }} axisLine={false} tickLine={false} width={34} />
                <Tooltip contentStyle={tooltipStyle} />
                <Line type="monotone" dataKey="avgDuration" stroke="#6366f1" strokeWidth={2} dot={{ r: 3 }} name="Avg duration (s)" />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0f172a] p-5">
          <div className="flex items-center justify-between mb-4">
            <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
              Project Deployment Activity
            </h3>
            <span className="text-xs text-slate-500 dark:text-slate-400">By repository</span>
          </div>
          <div className="h-56">
            {analytics?.projectActivity && analytics.projectActivity.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={analytics.projectActivity} layout="vertical" margin={{ left: 10 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke={gridColor} horizontal={false} />
                  <XAxis type="number" allowDecimals={false} tick={{ fill: tickColor, fontSize: 12 }} axisLine={false} tickLine={false} />
                  <YAxis type="category" dataKey="name" width={115} tick={{ fill: tickColor, fontSize: 11 }} axisLine={false} tickLine={false} />
                  <Tooltip contentStyle={tooltipStyle} />
                  <Bar dataKey="builds" fill="#2563eb" radius={[0, 4, 4, 0]} name="Builds" />
                  <Bar dataKey="deployments" fill="#6366f1" radius={[0, 4, 4, 0]} name="Deployments" />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-full flex items-center justify-center text-sm text-slate-500 dark:text-slate-400">
                Add a project to view activity breakdown.
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Recent Projects & Recent Deployments */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0f172a]">
          <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-slate-800">
            <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
              Recent Projects
            </h3>
            <button
              type="button"
              onClick={() => onNavigate('projects')}
              className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
            >
              <span>View all</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
          {recentProjects.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
              No projects added yet. Connect a GitHub repository or create a project to get started.
            </div>
          ) : (
            <div className="divide-y divide-slate-200 dark:divide-slate-800">
              {recentProjects.map((project) => {
                const pip = pipelines.find((p) => p.projectId === project.id);
                return (
                  <div key={project.id} className="px-5 py-3.5 flex items-center justify-between gap-4 hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors">
                    <div className="min-w-0">
                      <p className="font-medium text-sm text-slate-900 dark:text-white truncate">
                        {project.name}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                        {project.repoFullName} · {project.framework} · {project.defaultBranch}
                        {project.isDemo ? ' · Demo' : ''}
                      </p>
                    </div>
                    {pip && (
                      <button
                        type="button"
                        onClick={() => onTriggerPipeline(pip.id)}
                        className="rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        Run pipeline
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0f172a]">
          <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-slate-800">
            <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
              Recent Deployments
            </h3>
            <button
              type="button"
              onClick={() => onNavigate('history')}
              className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
            >
              <span>History</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
          {recentDeployments.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
              No deployments recorded yet. Run a passing build to deploy.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {recentDeployments.map((dep) => (
                    <tr key={dep.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors">
                      <td className="px-5 py-3">
                        <p className="font-medium text-slate-900 dark:text-white whitespace-nowrap">{dep.projectName}</p>
                        <p className="text-xs text-slate-500 dark:text-slate-400 font-mono">
                          {dep.commitSha} · {dep.provider} · {dep.environment}{dep.isDemo ? ' · Demo' : ''}
                        </p>
                      </td>
                      <td className="px-3 py-3">
                        <StatusIndicator status={dep.status} />
                      </td>
                      <td className="px-5 py-3 text-right text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap tabular-nums">
                        <div>{formatRelativeTime(dep.createdAt)}</div>
                        {dep.deploymentUrl && !dep.isDemo && (
                          <a
                            href={dep.deploymentUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-blue-600 hover:underline mt-0.5"
                          >
                            Visit <ExternalLink className="h-3 w-3" />
                          </a>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>

      {/* Latest Build History & Logs shortcut */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0f172a]">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-slate-800">
          <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
            Latest Build History
          </h3>
          <button
            type="button"
            onClick={() => onNavigate('builds')}
            className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
          >
            <span>Open log viewer</span>
            <Terminal className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
        {recentBuilds.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
            No build executions recorded yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-left text-xs font-medium text-slate-500 dark:text-slate-400">
                  <th className="px-5 py-2.5">Build</th>
                  <th className="px-3 py-2.5">Project</th>
                  <th className="px-3 py-2.5">Commit</th>
                  <th className="px-3 py-2.5">Trigger</th>
                  <th className="px-3 py-2.5">Status</th>
                  <th className="px-3 py-2.5 text-right">Duration</th>
                  <th className="px-5 py-2.5 text-right">Logs</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {recentBuilds.map((b) => (
                  <tr key={b.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors">
                    <td className="px-5 py-3 font-mono text-xs font-medium text-slate-900 dark:text-white tabular-nums">
                      #{b.buildNumber}
                    </td>
                    <td className="px-3 py-3 text-slate-900 dark:text-white whitespace-nowrap">
                      {b.projectName}
                      {b.isDemo && <span className="ml-1.5 text-xs text-amber-600 dark:text-amber-400">Demo</span>}
                    </td>
                    <td className="px-3 py-3 max-w-xs truncate text-xs text-slate-600 dark:text-slate-400">
                      <span className="font-mono text-slate-900 dark:text-slate-200 mr-1.5">{b.commitSha}</span>
                      {b.commitMessage}
                    </td>
                    <td className="px-3 py-3 text-xs text-slate-500 dark:text-slate-400 capitalize">{b.triggerType}</td>
                    <td className="px-3 py-3">
                      <StatusIndicator status={b.status} />
                    </td>
                    <td className="px-3 py-3 text-right font-mono text-xs text-slate-600 dark:text-slate-400 tabular-nums">
                      {formatDuration(b.durationSec)}
                    </td>
                    <td className="px-5 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => onSelectBuild(b.id)}
                        className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap cursor-pointer"
                      >
                        View logs
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
