import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { formatDuration } from '../lib/api';
import type { AnalyticsData } from '../types';

interface AnalyticsPageProps {
  analytics: AnalyticsData | null;
  darkMode: boolean;
}

export function AnalyticsPage({ analytics, darkMode }: AnalyticsPageProps) {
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

  const pieData = [
    { name: 'Successful', value: kpis?.successfulBuilds ?? 0, color: '#16a34a' },
    { name: 'Failed', value: kpis?.failedBuilds ?? 0, color: '#dc2626' },
  ];

  const stats = [
    { label: 'Total Builds', value: kpis?.totalBuilds ?? 0 },
    { label: 'Total Deployments', value: kpis?.totalDeployments ?? 0 },
    { label: 'Successful Deployments', value: kpis?.successfulDeployments ?? 0 },
    { label: 'Failed Deployments', value: kpis?.failedDeployments ?? 0 },
    { label: 'Success Percentage', value: `${kpis?.successRate ?? 0}%` },
    { label: 'Avg Build Duration', value: formatDuration(kpis?.avgBuildDurationSec ?? 0) },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-xl font-bold text-slate-950 dark:text-white">
          Analytics & Monitoring
        </h2>
        <p className="text-sm text-slate-600 dark:text-slate-400 mt-0.5">
          Trends computed directly from your stored build and deployment execution records.
        </p>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
        {stats.map((s) => (
          <div key={s.label} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0f172a] p-4">
            <p className="text-xs text-slate-500 dark:text-slate-400">{s.label}</p>
            <p className="mt-2 font-display text-2xl font-bold text-slate-950 dark:text-white tabular-nums">
              {s.value}
            </p>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0f172a] p-5">
          <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white mb-4">
            Build Activity
          </h3>
          <div className="h-60">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={analytics?.dailyTrends || []}>
                <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
                <XAxis dataKey="label" tick={{ fill: tickColor, fontSize: 12 }} axisLine={false} tickLine={false} />
                <YAxis allowDecimals={false} tick={{ fill: tickColor, fontSize: 12 }} axisLine={false} tickLine={false} width={28} />
                <Tooltip contentStyle={tooltipStyle} />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Bar dataKey="successful" stackId="a" fill="#16a34a" name="Successful" />
                <Bar dataKey="failed" stackId="a" fill="#dc2626" radius={[4, 4, 0, 0]} name="Failed" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0f172a] p-5">
          <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white mb-4">
            Deployment Activity
          </h3>
          <div className="h-60">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={analytics?.dailyTrends || []}>
                <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
                <XAxis dataKey="label" tick={{ fill: tickColor, fontSize: 12 }} axisLine={false} tickLine={false} />
                <YAxis allowDecimals={false} tick={{ fill: tickColor, fontSize: 12 }} axisLine={false} tickLine={false} width={28} />
                <Tooltip contentStyle={tooltipStyle} />
                <Area type="monotone" dataKey="deployments" stroke="#2563eb" fill="#2563eb" fillOpacity={0.18} strokeWidth={2} name="Deployments" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0f172a] p-5">
          <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white mb-4">
            Success vs Failure Ratio
          </h3>
          <div className="h-60 flex items-center justify-center">
            {pieData.every((d) => d.value === 0) ? (
              <p className="text-sm text-slate-500">No builds recorded yet.</p>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={pieData} dataKey="value" nameKey="name" innerRadius={56} outerRadius={86} paddingAngle={3}>
                    {pieData.map((entry) => (
                      <Cell key={entry.name} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip contentStyle={tooltipStyle} />
                  <Legend wrapperStyle={{ fontSize: '12px' }} />
                </PieChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0f172a] p-5">
          <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white mb-4">
            Average Build Duration (seconds)
          </h3>
          <div className="h-60">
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
      </div>

      {/* Most Active Projects */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0f172a]">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800">
          <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
            Most Active Projects
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-left text-xs font-medium text-slate-500">
                <th className="px-5 py-2.5">Project</th>
                <th className="px-3 py-2.5 text-right">Builds</th>
                <th className="px-3 py-2.5 text-right">Successful</th>
                <th className="px-3 py-2.5 text-right">Failed</th>
                <th className="px-5 py-2.5 text-right">Deployments</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {(analytics?.projectActivity || []).map((row) => (
                <tr key={row.name}>
                  <td className="px-5 py-3 font-medium text-slate-900 dark:text-white">{row.name}</td>
                  <td className="px-3 py-3 text-right font-mono text-xs tabular-nums">{row.builds}</td>
                  <td className="px-3 py-3 text-right font-mono text-xs text-emerald-700 dark:text-emerald-400 tabular-nums">{row.successful}</td>
                  <td className="px-3 py-3 text-right font-mono text-xs text-red-700 dark:text-red-400 tabular-nums">{row.failed}</td>
                  <td className="px-5 py-3 text-right font-mono text-xs tabular-nums">{row.deployments}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
