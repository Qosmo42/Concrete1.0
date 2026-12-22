import { useEffect, useState } from 'react';
import {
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
import { api, errorMessage } from '../api/client';
import type { AnalyticsData } from '../types';

const STATUS_LABEL = { todo: 'To Do', in_progress: 'In Progress', done: 'Done' };
const STATUS_COLOR = { todo: '#94a3b8', in_progress: '#6366f1', done: '#22c55e' };

function Stat({ label, value, tone = '' }: { label: string; value: string | number; tone?: string }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4">
      <p className="text-sm text-slate-500">{label}</p>
      <p className={`mt-1 text-2xl font-semibold ${tone}`}>{value}</p>
    </div>
  );
}

export default function Analytics({ projectId }: { projectId: string }) {
  const [data, setData] = useState<AnalyticsData | null>(null);
  const [error, setError] = useState('');
  const [tick, setTick] = useState(0);

  useEffect(() => {
    api
      .get<AnalyticsData>(`/projects/${projectId}/analytics`)
      .then(({ data }) => setData(data))
      .catch((err) => setError(errorMessage(err)));
  }, [projectId, tick]);

  if (error) return <div className="rounded bg-red-50 p-3 text-sm text-red-600">{error}</div>;
  if (!data) return <p className="text-slate-500">Loading analytics...</p>;
  if (data.total === 0) return <p className="text-slate-500">Add some tasks to see analytics.</p>;

  const pie = data.byStatus.map((s) => ({ ...s, label: STATUS_LABEL[s.status] }));

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h3 className="text-lg font-semibold">Project analytics</h3>
        <button onClick={() => setTick((t) => t + 1)} className="rounded-md border border-slate-300 px-3 py-1.5 text-sm hover:bg-slate-100">
          Refresh
        </button>
      </div>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat label="Total tasks" value={data.total} />
        <Stat label="Completion" value={`${data.completionRate}%`} tone="text-green-600" />
        <Stat label="Overdue" value={data.overdue} tone={data.overdue > 0 ? 'text-red-600' : ''} />
        <Stat label="Due in 7 days" value={data.dueSoon} tone="text-amber-600" />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <h4 className="mb-2 font-medium">Tasks by status</h4>
          <ResponsiveContainer width="100%" height={260}>
            <PieChart>
              <Pie data={pie} dataKey="count" nameKey="label" innerRadius={50} outerRadius={90} paddingAngle={2}>
                {pie.map((p) => (
                  <Cell key={p.status} fill={STATUS_COLOR[p.status]} />
                ))}
              </Pie>
              <Tooltip />
              <Legend />
            </PieChart>
          </ResponsiveContainer>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <h4 className="mb-2 font-medium">Tasks per member</h4>
          <ResponsiveContainer width="100%" height={260}>
            <BarChart data={data.perMember}>
              <CartesianGrid strokeDasharray="3 3" />
              <XAxis dataKey="name" />
              <YAxis allowDecimals={false} />
              <Tooltip />
              <Legend />
              <Bar dataKey="assigned" fill="#6366f1" name="Assigned" />
              <Bar dataKey="completed" fill="#22c55e" name="Completed" />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-4">
        <h4 className="mb-2 font-medium">Last 14 days (burndown)</h4>
        <ResponsiveContainer width="100%" height={280}>
          <LineChart data={data.trend}>
            <CartesianGrid strokeDasharray="3 3" />
            <XAxis dataKey="date" tickFormatter={(d: string) => d.slice(5)} />
            <YAxis allowDecimals={false} />
            <Tooltip />
            <Legend />
            <Line type="monotone" dataKey="remaining" stroke="#ef4444" name="Remaining" strokeWidth={2} />
            <Line type="monotone" dataKey="created" stroke="#6366f1" name="Created" />
            <Line type="monotone" dataKey="completed" stroke="#22c55e" name="Completed" />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}