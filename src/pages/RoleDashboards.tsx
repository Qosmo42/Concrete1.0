import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import { ArrowRight, Clock, FileCheck2 } from 'lucide-react';
import { DashboardLayout } from '../layouts/DashboardLayout';
import { StatusBadge } from '../components/ui/StatusBadge';
import { api } from '../services/api';
import { ApplicationSummary } from '../types';
import { getRecentlyViewedApplications, RecentlyViewedApp } from '../utils/storage';
import { useAuth } from '../context/AuthContext';

interface AnalyticsOverview {
  kpis: {
    total_applicants: number;
    total_applications: number;
    approved_applications: number;
    rejected_applications: number;
    pending_applications: number;
    waitlisted_applications: number;
    enrolled_students: number;
    conversion_rate: number;
    projected_enrollments: number;
  };
  scholarships: { total_scholarships: number; total_awarded: number; approved_awards: number; pending_awards: number };
  payments: { total_collected: number; total_deposits: number };
  monthlyTrends: Array<{ month: string; applications: number; approved: number; enrolled: number }>;
  programStats: Array<{ name: string; code: string; applications: number; enrolled: number }>;
}

function MetricCard({ label, value, sub }: { label: string; value: string | number; sub?: string }) {
  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
      <div className="text-xs font-medium text-slate-500 dark:text-slate-400">{label}</div>
      <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-2">{value}</div>
      {sub && <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">{sub}</div>}
    </div>
  );
}

function RecentAppsWidget() {
  const [recent, setRecent] = useState<RecentlyViewedApp[]>([]);
  useEffect(() => {
    setRecent(getRecentlyViewedApplications());
  }, []);
  if (recent.length === 0) return null;
  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
      <h2 className="text-sm font-semibold text-slate-900 dark:text-white mb-3 flex items-center gap-2">
        <Clock className="w-4 h-4 text-slate-500" />
        Recently Viewed (Local Storage)
      </h2>
      <div className="divide-y divide-slate-100 dark:divide-slate-800">
        {recent.map((r) => (
          <div key={r.id} className="py-2 flex items-center justify-between text-sm">
            <div>
              <span className="font-mono text-xs text-blue-700 dark:text-blue-400">{r.application_number}</span>
              <span className="text-slate-500 mx-2">·</span>
              <span>{r.program_name}</span>
            </div>
            <Link to="/applications" className="text-xs text-blue-700 dark:text-blue-400 hover:underline">View</Link>
          </div>
        ))}
      </div>
    </div>
  );
}

export function AdminDashboard() {
  const [analytics, setAnalytics] = useState<AnalyticsOverview | null>(null);
  const [apps, setApps] = useState<ApplicationSummary[]>([]);
  const [usersCount, setUsersCount] = useState(0);

  useEffect(() => {
    api.get<AnalyticsOverview>('/analytics/overview').then((r) => setAnalytics(r.data)).catch(() => {});
    api.get<ApplicationSummary[]>('/applications').then((r) => setApps(r.data)).catch(() => {});
    api.get<unknown[]>('/auth/users').then((r) => setUsersCount(r.data.length)).catch(() => {});
  }, []);

  return (
    <DashboardLayout title="Admin Dashboard">
      <div className="space-y-6">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <MetricCard label="Total Applications" value={analytics?.kpis.total_applications ?? '—'} sub={`${analytics?.kpis.total_applicants ?? 0} applicants`} />
          <MetricCard label="Approved & Enrolled" value={analytics?.kpis.approved_applications ?? '—'} sub={`${analytics?.kpis.enrolled_students ?? 0} confirmed enrolled`} />
          <MetricCard label="Scholarship Awarded" value={`$${(analytics?.scholarships.total_awarded ?? 0).toLocaleString()}`} sub={`${analytics?.scholarships.approved_awards ?? 0} awards approved`} />
          <MetricCard label="Conversion Rate" value={`${analytics?.kpis.conversion_rate ?? 0}%`} sub={`${usersCount} portal accounts`} />
        </div>

        <div className="grid lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Monthly Application Volume</h2>
              <Link to="/analytics" className="text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline">Full analytics</Link>
            </div>
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={analytics?.monthlyTrends || []}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="month" tick={{ fontSize: 12 }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
                  <Tooltip />
                  <Bar dataKey="applications" name="Applications" fill="#1e40af" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="enrolled" name="Enrolled" fill="#059669" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white mb-4">Quick Administrative Actions</h2>
            <div className="space-y-2.5">
              {[
                { label: 'Manage Academic Programs', to: '/programs' },
                { label: 'Assign Reviewers & Decisions', to: '/decisions' },
                { label: 'Review Scholarship Packages', to: '/scholarships' },
                { label: 'Recruitment Campaigns & Leads', to: '/campaigns' },
                { label: 'Export Analytics CSV Report', to: '/analytics' },
              ].map((link) => (
                <Link
                  key={link.to}
                  to={link.to}
                  className="flex items-center justify-between px-4 py-2.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-sm font-medium transition-colors"
                >
                  <span>{link.label}</span>
                  <ArrowRight className="w-4 h-4 text-slate-400" />
                </Link>
              ))}
            </div>
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <h2 className="text-sm font-semibold">Recent Applications</h2>
            <Link to="/applications" className="text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline">View all</Link>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 dark:bg-slate-800/50 text-xs text-slate-500 dark:text-slate-400">
                <tr>
                  <th className="text-left px-5 py-3 font-medium">App ID</th>
                  <th className="text-left px-5 py-3 font-medium">Applicant</th>
                  <th className="text-left px-5 py-3 font-medium">Program</th>
                  <th className="text-left px-5 py-3 font-medium">Fee</th>
                  <th className="text-left px-5 py-3 font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {apps.slice(0, 6).map((a) => (
                  <tr key={a.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="px-5 py-3 font-mono text-xs tabular-nums">{a.application_number}</td>
                    <td className="px-5 py-3 font-medium">{a.applicant_name}</td>
                    <td className="px-5 py-3 text-slate-600 dark:text-slate-300">{a.program_name}</td>
                    <td className="px-5 py-3"><StatusBadge status={a.fee_status} /></td>
                    <td className="px-5 py-3"><StatusBadge status={a.status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <RecentAppsWidget />
      </div>
    </DashboardLayout>
  );
}

export function OfficerDashboard() {
  const [apps, setApps] = useState<ApplicationSummary[]>([]);
  const [analytics, setAnalytics] = useState<AnalyticsOverview | null>(null);

  useEffect(() => {
    api.get<ApplicationSummary[]>('/applications').then((r) => setApps(r.data)).catch(() => {});
    api.get<AnalyticsOverview>('/analytics/overview').then((r) => setAnalytics(r.data)).catch(() => {});
  }, []);

  const waiverRequests = apps.filter((a) => a.fee_status === 'Waiver Requested');
  const pendingReview = apps.filter((a) => ['Submitted', 'Under Review'].includes(a.status));

  return (
    <DashboardLayout title="Admission Officer Dashboard">
      <div className="space-y-6">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <MetricCard label="Pending Review" value={pendingReview.length} />
          <MetricCard label="Waitlisted" value={analytics?.kpis.waitlisted_applications ?? 0} />
          <MetricCard label="Fee Waivers Pending" value={waiverRequests.length} />
          <MetricCard label="Projected Enrollments" value={analytics?.kpis.projected_enrollments ?? 0} />
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <h2 className="text-sm font-semibold">Applications Awaiting Action</h2>
            <Link to="/decisions" className="text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline">Manage decisions</Link>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 dark:bg-slate-800/50 text-xs text-slate-500">
                <tr>
                  <th className="text-left px-5 py-3 font-medium">App ID</th>
                  <th className="text-left px-5 py-3 font-medium">Applicant</th>
                  <th className="text-left px-5 py-3 font-medium">Program</th>
                  <th className="text-right px-5 py-3 font-medium">Checklist</th>
                  <th className="text-left px-5 py-3 font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {pendingReview.map((a) => (
                  <tr key={a.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="px-5 py-3 font-mono text-xs">{a.application_number}</td>
                    <td className="px-5 py-3 font-medium">{a.applicant_name}</td>
                    <td className="px-5 py-3 text-slate-600 dark:text-slate-300">{a.program_name}</td>
                    <td className="px-5 py-3 text-right font-mono tabular-nums text-xs">{a.checklist_done}/{a.checklist_total}</td>
                    <td className="px-5 py-3"><StatusBadge status={a.status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
        <RecentAppsWidget />
      </div>
    </DashboardLayout>
  );
}

interface AssignmentRow {
  id: number;
  application_number: string;
  applicant_name: string;
  program_name: string;
  status: string;
  due_date: string;
  total_score?: number;
  recommendation?: string;
}

export function ReviewerDashboard() {
  const [assignments, setAssignments] = useState<AssignmentRow[]>([]);
  useEffect(() => {
    api.get<AssignmentRow[]>('/reviews/assignments').then((r) => setAssignments(r.data)).catch(() => {});
  }, []);

  const open = assignments.filter((a) => a.status !== 'Completed').length;
  const done = assignments.filter((a) => a.status === 'Completed').length;

  return (
    <DashboardLayout title="Reviewer / Faculty Dashboard">
      <div className="space-y-6">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <MetricCard label="Assigned Applications" value={assignments.length} />
          <MetricCard label="Pending Evaluations" value={open} />
          <MetricCard label="Completed Reviews" value={done} />
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <h2 className="text-sm font-semibold">Evaluation Queue</h2>
            <Link to="/reviewer" className="text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline">Open rubric workspace</Link>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 dark:bg-slate-800/50 text-xs text-slate-500">
                <tr>
                  <th className="text-left px-5 py-3 font-medium">App ID</th>
                  <th className="text-left px-5 py-3 font-medium">Applicant</th>
                  <th className="text-left px-5 py-3 font-medium">Program</th>
                  <th className="text-left px-5 py-3 font-medium">Due</th>
                  <th className="text-right px-5 py-3 font-medium">Score</th>
                  <th className="text-left px-5 py-3 font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {assignments.map((a) => (
                  <tr key={a.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="px-5 py-3 font-mono text-xs">{a.application_number}</td>
                    <td className="px-5 py-3 font-medium">{a.applicant_name}</td>
                    <td className="px-5 py-3 text-slate-600 dark:text-slate-300">{a.program_name}</td>
                    <td className="px-5 py-3 text-xs font-mono">{a.due_date || '—'}</td>
                    <td className="px-5 py-3 text-right font-mono tabular-nums">{a.total_score ? `${a.total_score}/100` : '—'}</td>
                    <td className="px-5 py-3"><StatusBadge status={a.status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </DashboardLayout>
  );
}

export function StudentDashboard() {
  const { user } = useAuth();
  const [apps, setApps] = useState<ApplicationSummary[]>([]);
  const [aid, setAid] = useState<Array<{ id: number; scholarship_name: string; awarded_amount: number; award_status: string }>>([]);

  useEffect(() => {
    api.get<ApplicationSummary[]>('/applications').then((r) => setApps(r.data)).catch(() => {});
    api.get('/financial/aid').then((r) => setAid(r.data)).catch(() => {});
  }, []);

  const missingDocs = apps.reduce((sum, a) => sum + (a.missing_doc_count || 0), 0);
  const totalAwarded = aid.reduce((sum, x) => sum + (x.awarded_amount || 0), 0);

  return (
    <DashboardLayout title="Student / Applicant Dashboard">
      <div className="space-y-6">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-xl font-bold text-slate-900 dark:text-white">Welcome back, {user?.full_name}</h2>
            <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
              Track your program applications, upload missing documents, and manage scholarship offers.
            </p>
          </div>
          <Link
            to="/apply"
            className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap self-start sm:self-center"
          >
            New Application
            <ArrowRight className="w-4 h-4" />
          </Link>
        </div>

        {missingDocs > 0 && (
          <div className="p-4 rounded-xl border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 flex items-center justify-between gap-4 text-sm text-amber-900 dark:text-amber-200">
            <span>You have {missingDocs} missing document(s) flagged for review. Please upload them to avoid delays.</span>
            <Link to="/documents" className="font-semibold underline whitespace-nowrap">Upload now</Link>
          </div>
        )}

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <MetricCard label="Applications Submitted" value={apps.length} />
          <MetricCard label="Approved Offers" value={apps.filter((a) => ['Approved', 'Enrolled'].includes(a.status)).length} />
          <MetricCard label="Missing Documents" value={missingDocs} />
          <MetricCard label="Scholarship Awarded" value={`$${totalAwarded.toLocaleString()}`} />
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <h2 className="text-sm font-semibold flex items-center gap-2">
              <FileCheck2 className="w-4 h-4 text-blue-700 dark:text-blue-400" />
              My Applications
            </h2>
            <Link to="/applications" className="text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline">Track all</Link>
          </div>
          {apps.length === 0 ? (
            <div className="p-8 text-center">
              <p className="text-sm text-slate-600 dark:text-slate-400 mb-3">You have not submitted any applications yet.</p>
              <Link to="/apply" className="inline-flex px-4 py-2 text-sm font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800">
                Start your first application
              </Link>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 dark:bg-slate-800/50 text-xs text-slate-500">
                  <tr>
                    <th className="text-left px-5 py-3 font-medium">App ID</th>
                    <th className="text-left px-5 py-3 font-medium">Program</th>
                    <th className="text-left px-5 py-3 font-medium">Intake</th>
                    <th className="text-right px-5 py-3 font-medium">Checklist</th>
                    <th className="text-left px-5 py-3 font-medium">Fee</th>
                    <th className="text-left px-5 py-3 font-medium">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {apps.map((a) => (
                    <tr key={a.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <td className="px-5 py-3 font-mono text-xs">{a.application_number}</td>
                      <td className="px-5 py-3 font-medium">{a.program_name}</td>
                      <td className="px-5 py-3 text-slate-600 dark:text-slate-300">{a.intake_term}</td>
                      <td className="px-5 py-3 text-right font-mono tabular-nums text-xs">{a.checklist_done}/{a.checklist_total}</td>
                      <td className="px-5 py-3"><StatusBadge status={a.fee_status} /></td>
                      <td className="px-5 py-3"><StatusBadge status={a.status} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
        <RecentAppsWidget />
      </div>
    </DashboardLayout>
  );
}

export function FinancialAidDashboard() {
  const [aid, setAid] = useState<Array<{ id: number; applicant_name: string; scholarship_name: string; requested_amount: number; awarded_amount: number; award_status: string; eligibility_status: string }>>([]);
  const [analytics, setAnalytics] = useState<AnalyticsOverview | null>(null);

  useEffect(() => {
    api.get('/financial/aid').then((r) => setAid(r.data)).catch(() => {});
    api.get<AnalyticsOverview>('/analytics/overview').then((r) => setAnalytics(r.data)).catch(() => {});
  }, []);

  return (
    <DashboardLayout title="Financial Aid Officer Dashboard">
      <div className="space-y-6">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <MetricCard label="Active Scholarships" value={analytics?.scholarships.total_scholarships ?? 0} />
          <MetricCard label="Total Awarded" value={`$${(analytics?.scholarships.total_awarded ?? 0).toLocaleString()}`} />
          <MetricCard label="Pending Reviews" value={analytics?.scholarships.pending_awards ?? 0} />
          <MetricCard label="Deposits Collected" value={`$${(analytics?.payments.total_deposits ?? 0).toLocaleString()}`} />
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <h2 className="text-sm font-semibold">Scholarship &amp; Aid Queue</h2>
            <Link to="/scholarships" className="text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline">Manage awards</Link>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 dark:bg-slate-800/50 text-xs text-slate-500">
                <tr>
                  <th className="text-left px-5 py-3 font-medium">Applicant</th>
                  <th className="text-left px-5 py-3 font-medium">Scholarship</th>
                  <th className="text-right px-5 py-3 font-medium">Requested</th>
                  <th className="text-right px-5 py-3 font-medium">Awarded</th>
                  <th className="text-left px-5 py-3 font-medium">Eligibility</th>
                  <th className="text-left px-5 py-3 font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {aid.map((item) => (
                  <tr key={item.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="px-5 py-3 font-medium">{item.applicant_name}</td>
                    <td className="px-5 py-3 text-slate-600 dark:text-slate-300">{item.scholarship_name}</td>
                    <td className="px-5 py-3 text-right font-mono tabular-nums">${Number(item.requested_amount).toLocaleString()}</td>
                    <td className="px-5 py-3 text-right font-mono tabular-nums">${Number(item.awarded_amount).toLocaleString()}</td>
                    <td className="px-5 py-3"><StatusBadge status={item.eligibility_status} /></td>
                    <td className="px-5 py-3"><StatusBadge status={item.award_status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </DashboardLayout>
  );
}
