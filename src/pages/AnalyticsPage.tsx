import { useEffect, useState } from 'react';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  BarChart,
  Bar,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import { Download } from 'lucide-react';
import { DashboardLayout } from '../layouts/DashboardLayout';
import { api, extractErrorMessage } from '../services/api';
import { Program } from '../types';
import { Toast, ToastMessage } from '../components/ui/Toast';

interface Overview {
  kpis: {
    total_applicants: number;
    total_applications: number;
    approved_applications: number;
    rejected_applications: number;
    pending_applications: number;
    waitlisted_applications: number;
    deferred_applications: number;
    enrolled_students: number;
    conversion_rate: number;
    yield_rate: number;
    projected_enrollments: number;
  };
  scholarships: { total_scholarships: number; total_awarded: number; approved_awards: number; pending_awards: number };
  payments: { total_collected: number; total_deposits: number };
  monthlyTrends: Array<{ month: string; applications: number; approved: number; enrolled: number }>;
  programStats: Array<{ id: number; code: string; name: string; seat_capacity: number; applications: number; approved: number; enrolled: number }>;
  demographics: Array<{ nationality: string; count: number }>;
  leadSources: Array<{ lead_source: string; leads: number; conversions: number }>;
}

const PIE_COLORS = ['#1e40af', '#0284c7', '#059669', '#d97706', '#475569', '#64748b'];

export function AnalyticsPage() {
  const [data, setData] = useState<Overview | null>(null);
  const [programs, setPrograms] = useState<Program[]>([]);
  const [filters, setFilters] = useState({ start_date: '', end_date: '', program_id: '' });
  const [toast, setToast] = useState<ToastMessage | null>(null);

  const loadAnalytics = async () => {
    try {
      const res = await api.get<Overview>('/analytics/overview', {
        params: {
          start_date: filters.start_date || undefined,
          end_date: filters.end_date || undefined,
          program_id: filters.program_id || undefined,
        },
      });
      setData(res.data);
    } catch (err) {
      setToast({ type: 'error', text: extractErrorMessage(err) });
    }
  };

  useEffect(() => {
    api.get<Program[]>('/programs').then((r) => setPrograms(r.data)).catch(() => {});
  }, []);

  useEffect(() => {
    loadAnalytics();
  }, [filters]);

  const exportCsv = async () => {
    try {
      const res = await api.get('/analytics/export-csv', { responseType: 'blob' });
      const url = window.URL.createObjectURL(res.data);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'edusage-admissions-report.csv';
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
      setToast({ type: 'success', text: 'CSV report exported.' });
    } catch (err) {
      setToast({ type: 'error', text: extractErrorMessage(err) });
    }
  };

  return (
    <DashboardLayout title="Analytics & Enrollment Reports">
      <div className="space-y-6">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-wrap items-end justify-between gap-4">
          <div className="flex flex-wrap items-end gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">From Date</label>
              <input type="date" value={filters.start_date} onChange={(e) => setFilters({ ...filters, start_date: e.target.value })} className="px-3 py-1.5 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">To Date</label>
              <input type="date" value={filters.end_date} onChange={(e) => setFilters({ ...filters, end_date: e.target.value })} className="px-3 py-1.5 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Program</label>
              <select value={filters.program_id} onChange={(e) => setFilters({ ...filters, program_id: e.target.value })} className="px-3 py-1.5 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950">
                <option value="">All Programs</option>
                {programs.map((p) => (
                  <option key={p.id} value={p.id}>{p.name}</option>
                ))}
              </select>
            </div>
          </div>

          <button onClick={exportCsv} className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg whitespace-nowrap">
            <Download className="w-4 h-4" />
            Export CSV
          </button>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[
            { label: 'Total Applicants', val: data?.kpis.total_applicants ?? 0 },
            { label: 'Approved Offers', val: data?.kpis.approved_applications ?? 0 },
            { label: 'Pending Review', val: data?.kpis.pending_applications ?? 0 },
            { label: 'Rejected', val: data?.kpis.rejected_applications ?? 0 },
            { label: 'Enrolled Students', val: data?.kpis.enrolled_students ?? 0 },
            { label: 'Conversion Rate', val: `${data?.kpis.conversion_rate ?? 0}%` },
            { label: 'Projected Cohort', val: data?.kpis.projected_enrollments ?? 0 },
            { label: 'Scholarships Awarded', val: `$${(data?.scholarships.total_awarded ?? 0).toLocaleString()}` },
          ].map((m) => (
            <div key={m.label} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
              <div className="text-xs text-slate-500">{m.label}</div>
              <div className="text-2xl font-bold font-mono tabular-nums mt-1.5">{m.val}</div>
            </div>
          ))}
        </div>

        <div className="grid lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
            <h2 className="text-sm font-semibold mb-4">Monthly Application Trends</h2>
            <div className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={data?.monthlyTrends || []}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="month" tick={{ fontSize: 12 }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
                  <Tooltip />
                  <Legend />
                  <Line type="monotone" dataKey="applications" name="Applications" stroke="#1e40af" strokeWidth={2} />
                  <Line type="monotone" dataKey="approved" name="Approved" stroke="#0284c7" strokeWidth={2} />
                  <Line type="monotone" dataKey="enrolled" name="Enrolled" stroke="#059669" strokeWidth={2} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
            <h2 className="text-sm font-semibold mb-4">Applicant Demographics (Nationality)</h2>
            <div className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={data?.demographics || []} dataKey="count" nameKey="nationality" outerRadius={90} label>
                    {(data?.demographics || []).map((_, idx) => (
                      <Cell key={idx} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip />
                </PieChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <h2 className="text-sm font-semibold mb-4">Program-Wise Applications &amp; Enrollment</h2>
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data?.programStats || []}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="code" tick={{ fontSize: 12 }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
                <Tooltip />
                <Legend />
                <Bar dataKey="applications" name="Applications" fill="#1e40af" radius={[4, 4, 0, 0]} />
                <Bar dataKey="approved" name="Approved" fill="#0284c7" radius={[4, 4, 0, 0]} />
                <Bar dataKey="enrolled" name="Enrolled" fill="#059669" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
      <Toast toast={toast} onClose={() => setToast(null)} />
    </DashboardLayout>
  );
}
