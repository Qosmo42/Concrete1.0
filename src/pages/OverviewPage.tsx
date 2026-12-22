import { useEffect, useState } from 'react';
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { ArrowRight } from 'lucide-react';
import { apiRequest, formatDateTime, formatInr, humanizeLabel } from '../lib/api';
import {
  ErrorBanner,
  LoadingRows,
  MetricTile,
  PageHeading,
  PrimaryButton,
  SecondaryButton,
  StatusText,
} from '../components/SharedUI';
import type { AuditEvent, CaseRecord, PageId, StructuredFinding, TaskRecord } from '../types/sentrix';

interface DashboardData {
  metrics: {
    totalCases: number;
    criticalCases: number;
    evidenceCount: number;
    verifiedEvidenceCount: number;
    pendingFindingsCount: number;
    openContradictionsCount: number;
    sharedIndicatorsCount: number;
    totalReportedLossInr: number;
    openTasksCount: number;
    reportsCount: number;
    transactionsCount: number;
  };
  categoryBreakdown: Array<{ category: string; count: number; lossInr: number }>;
  statusBreakdown: Array<{ status: string; count: number }>;
  priorityCases: CaseRecord[];
  pendingFindings: StructuredFinding[];
  recentAudit: AuditEvent[];
  geminiConfigured: boolean;
}

const CHART_SERIES = ['#2865A6', '#477CAC', '#49836C', '#BD8B3F', '#B94D4D'];

export function OverviewPage({
  onNavigate,
  onOpenCase,
}: {
  onNavigate: (page: PageId) => void;
  onOpenCase: (caseId: string) => void;
}) {
  const [data, setData] = useState<DashboardData | null>(null);
  const [tasks, setTasks] = useState<TaskRecord[]>([]);
  const [error, setError] = useState('');

  useEffect(() => {
    Promise.all([
      apiRequest<DashboardData>('/api/v1/dashboard'),
      apiRequest<{ tasks: TaskRecord[] }>('/api/v1/tasks'),
    ])
      .then(([dash, taskRes]) => {
        setData(dash);
        setTasks(taskRes.tasks.filter((t) => t.status !== 'completed').slice(0, 5));
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Unable to load dashboard.'));
  }, []);

  if (error) return <ErrorBanner message={error} />;
  if (!data) return <LoadingRows count={8} />;

  const { metrics } = data;

  return (
    <div className="space-y-6">
      <PageHeading
        title="Investigation Dashboard"
        subtitle="Operational overview of assigned cases, preserved evidence integrity, pending human reviews, and recent investigative activity."
        action={
          <>
            <SecondaryButton onClick={() => onNavigate('ai-command')}>AI Command Center</SecondaryButton>
            <PrimaryButton onClick={() => onNavigate('new-case')}>New Investigation</PrimaryButton>
          </>
        }
      />

      {/* Compact Metric Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3.5">
        <MetricTile
          label="Open Cases"
          value={metrics.totalCases}
          hint={`${metrics.criticalCases} critical priority`}
          tone="blue"
        />
        <MetricTile
          label="Evidence Preserved"
          value={`${metrics.verifiedEvidenceCount}/${metrics.evidenceCount}`}
          hint="SHA-256 matched originals"
          tone="success"
        />
        <MetricTile
          label="Pending Reviews"
          value={metrics.pendingFindingsCount}
          hint={`${metrics.openContradictionsCount} contradictions open`}
          tone="warning"
        />
        <MetricTile
          label="Upcoming Tasks"
          value={metrics.openTasksCount}
          hint={`${metrics.reportsCount} draft report(s)`}
        />
        <MetricTile
          label="Reported Synthetic Loss"
          value={formatInr(metrics.totalReportedLossInr)}
          hint={`${metrics.sharedIndicatorsCount} shared indicators`}
        />
      </div>

      {/* Main Content Grid: Recent Cases + Review Alerts */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-5">
        <section className="xl:col-span-2 bg-white border border-[#E2E6EA] rounded-md overflow-hidden">
          <div className="px-4 py-3 border-b border-[#E2E6EA] flex items-center justify-between bg-[#FAFBFC]">
            <h2 className="text-[13px] font-semibold text-[#202C39]">Priority &amp; Recent Cases</h2>
            <button
              type="button"
              onClick={() => onNavigate('cases')}
              className="text-[12px] font-medium text-[#2865A6] hover:underline inline-flex items-center gap-1 cursor-pointer"
            >
              <span>View all</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#E2E6EA] text-[11px] font-semibold text-[#64748B] bg-white">
                  <th className="py-2.5 px-4">Case ID</th>
                  <th className="py-2.5 px-3">Title</th>
                  <th className="py-2.5 px-3">Priority</th>
                  <th className="py-2.5 px-3">Status</th>
                  <th className="py-2.5 px-4 text-right">Updated</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F3F5] text-[13px]">
                {data.priorityCases.map((c) => (
                  <tr
                    key={c.id}
                    onClick={() => onOpenCase(c.id)}
                    className="hover:bg-[#F5F7FA] transition-colors cursor-pointer"
                  >
                    <td className="py-2.5 px-4 font-mono text-[12px] text-[#2865A6] whitespace-nowrap">{c.caseNumber}</td>
                    <td className="py-2.5 px-3 font-medium text-[#202C39] max-w-xs truncate">{c.title}</td>
                    <td className="py-2.5 px-3"><StatusText value={c.priority} /></td>
                    <td className="py-2.5 px-3"><StatusText value={c.status} /></td>
                    <td className="py-2.5 px-4 text-right font-mono text-[11px] text-[#64748B] whitespace-nowrap">
                      {formatDateTime(c.updatedAt)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="bg-white border border-[#E2E6EA] rounded-md overflow-hidden flex flex-col">
          <div className="px-4 py-3 border-b border-[#E2E6EA] flex items-center justify-between bg-[#FAFBFC]">
            <h2 className="text-[13px] font-semibold text-[#202C39]">Review Alerts</h2>
            <button
              type="button"
              onClick={() => onNavigate('ai-command')}
              className="text-[12px] font-medium text-[#2865A6] hover:underline cursor-pointer"
            >
              Open queue
            </button>
          </div>
          <div className="divide-y divide-[#F1F3F5] flex-1">
            {data.pendingFindings.length === 0 ? (
              <div className="px-4 py-8 text-[12px] text-[#64748B] text-center">No findings awaiting review.</div>
            ) : (
              data.pendingFindings.slice(0, 4).map((f) => (
                <div key={f.id} className="px-4 py-3">
                  <div className="flex items-center gap-1.5 text-[11px] text-[#64748B]">
                    <span className="font-mono text-[#2865A6]">{f.evidenceId}</span>
                    <span>·</span>
                    <span>{humanizeLabel(f.agentId)}</span>
                  </div>
                  <p className="mt-1 text-[12px] text-[#202C39] leading-relaxed line-clamp-2">{f.finding}</p>
                </div>
              ))
            )}
          </div>
        </section>
      </div>

      {/* Restrained Analytical Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <section className="bg-white border border-[#E2E6EA] rounded-md p-4">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-[13px] font-semibold text-[#202C39]">Case Status Distribution</h2>
            <span className="text-[11px] text-[#64748B]">{metrics.totalCases} authorized cases</span>
          </div>
          <div className="h-52">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.statusBreakdown.map((s) => ({ ...s, label: humanizeLabel(s.status) }))} margin={{ bottom: 20, left: -16 }}>
                <CartesianGrid stroke="#EEF1F4" vertical={false} />
                <XAxis
                  dataKey="label"
                  tick={{ fill: '#64748B', fontSize: 10 }}
                  axisLine={{ stroke: '#E2E6EA' }}
                  tickLine={false}
                  interval={0}
                  angle={-15}
                  textAnchor="end"
                />
                <YAxis allowDecimals={false} tick={{ fill: '#64748B', fontSize: 11 }} axisLine={false} tickLine={false} />
                <Tooltip
                  cursor={{ fill: '#F5F6F7' }}
                  contentStyle={{ backgroundColor: '#FFFFFF', borderColor: '#E2E6EA', fontSize: 12, color: '#202C39' }}
                />
                <Bar dataKey="count" fill="#2865A6" radius={[2, 2, 0, 0]} maxBarSize={38} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="bg-white border border-[#E2E6EA] rounded-md p-4">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-[13px] font-semibold text-[#202C39]">Reported Loss by Category (INR)</h2>
            <span className="text-[11px] text-[#64748B]">Synthetic intake records</span>
          </div>
          <div className="h-52">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.categoryBreakdown} layout="vertical" margin={{ left: 8, right: 16 }}>
                <CartesianGrid stroke="#EEF1F4" horizontal={false} />
                <XAxis
                  type="number"
                  tick={{ fill: '#64748B', fontSize: 11 }}
                  axisLine={{ stroke: '#E2E6EA' }}
                  tickLine={false}
                  tickFormatter={(v) => `${Math.round(Number(v) / 1000)}k`}
                />
                <YAxis
                  type="category"
                  dataKey="category"
                  width={150}
                  tick={{ fill: '#202C39', fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  cursor={{ fill: '#F5F6F7' }}
                  contentStyle={{ backgroundColor: '#FFFFFF', borderColor: '#E2E6EA', fontSize: 12, color: '#202C39' }}
                  formatter={(v) => [formatInr(Number(v)), 'Reported Loss']}
                />
                <Bar dataKey="lossInr" radius={[0, 2, 2, 0]} maxBarSize={20}>
                  {data.categoryBreakdown.map((_, idx) => (
                    <Cell key={idx} fill={CHART_SERIES[idx % CHART_SERIES.length]} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>
      </div>

      {/* Upcoming Tasks & Recent Audit Activity */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <section className="bg-white border border-[#E2E6EA] rounded-md overflow-hidden">
          <div className="px-4 py-3 border-b border-[#E2E6EA] flex items-center justify-between bg-[#FAFBFC]">
            <h2 className="text-[13px] font-semibold text-[#202C39]">Upcoming Investigation Tasks</h2>
            <button type="button" onClick={() => onNavigate('tasks')} className="text-[12px] font-medium text-[#2865A6] hover:underline cursor-pointer">
              Manage tasks
            </button>
          </div>
          <div className="divide-y divide-[#F1F3F5]">
            {tasks.length === 0 ? (
              <div className="px-4 py-6 text-[12px] text-[#64748B]">No open tasks.</div>
            ) : (
              tasks.map((t) => (
                <div key={t.id} className="px-4 py-3 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-[13px] font-medium text-[#202C39] truncate">{t.title}</div>
                    <div className="text-[11px] font-mono text-[#64748B] mt-0.5">
                      {t.caseNumber} · {t.assigneeName} · Due {t.dueDate}
                    </div>
                  </div>
                  <StatusText value={t.status} />
                </div>
              ))
            )}
          </div>
        </section>

        <section className="bg-white border border-[#E2E6EA] rounded-md overflow-hidden">
          <div className="px-4 py-3 border-b border-[#E2E6EA] flex items-center justify-between bg-[#FAFBFC]">
            <h2 className="text-[13px] font-semibold text-[#202C39]">Recent Activity &amp; Audit Log</h2>
            <button type="button" onClick={() => onNavigate('audit')} className="text-[12px] font-medium text-[#2865A6] hover:underline cursor-pointer">
              Full log
            </button>
          </div>
          <div className="divide-y divide-[#F1F3F5]">
            {data.recentAudit.slice(0, 5).map((a) => (
              <div key={a.id} className="px-4 py-2.5 flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-[12px] font-medium text-[#202C39] truncate">
                    {a.actorName} <span className="font-normal text-[#64748B]">· {a.action}</span>
                  </div>
                  <div className="text-[11px] text-[#64748B] truncate">{a.details}</div>
                </div>
                <div className="text-right shrink-0">
                  <StatusText value={a.outcome} />
                  <div className="text-[10px] font-mono text-[#94A3B8] mt-0.5">{formatDateTime(a.timestamp)}</div>
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
