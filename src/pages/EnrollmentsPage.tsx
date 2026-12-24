import { useEffect, useState } from 'react';
import { DashboardLayout } from '../layouts/DashboardLayout';
import { StatusBadge } from '../components/ui/StatusBadge';
import { Toast, ToastMessage } from '../components/ui/Toast';
import { api, extractErrorMessage } from '../services/api';
import { ApplicationSummary } from '../types';
import { useAuth } from '../context/AuthContext';

interface EnrollmentRow {
  id: number;
  application_id: number;
  application_number: string;
  student_id_code: string;
  applicant_name: string;
  applicant_email: string;
  program_name: string;
  intake_term: string;
  deposit_paid: number;
  deposit_amount: number;
  enrollment_status: string;
  confirmed_at: string;
}

export function EnrollmentsPage() {
  const { user } = useAuth();
  const isStaff = ['Admin', 'Admission Officer', 'Financial Aid Officer'].includes(user?.role || '');
  const [enrollments, setEnrollments] = useState<EnrollmentRow[]>([]);
  const [approvedApps, setApprovedApps] = useState<ApplicationSummary[]>([]);
  const [toast, setToast] = useState<ToastMessage | null>(null);

  const loadData = async () => {
    try {
      const [enrRes, appRes] = await Promise.all([
        api.get<EnrollmentRow[]>('/reviews/enrollments'),
        api.get<ApplicationSummary[]>('/applications', { params: { status: 'Approved' } }),
      ]);
      setEnrollments(enrRes.data);
      const enrolledAppIds = new Set(enrRes.data.map((e) => e.application_id));
      setApprovedApps(appRes.data.filter((a) => !enrolledAppIds.has(a.id)));
    } catch (err) {
      setToast({ type: 'error', text: extractErrorMessage(err) });
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const confirmEnrollment = async (applicationId: number) => {
    try {
      const { data } = await api.post('/reviews/enrollments', { application_id: applicationId, pay_deposit: true });
      setToast({ type: 'success', text: `Student record created: ${data.student_id_code}` });
      loadData();
    } catch (err) {
      setToast({ type: 'error', text: extractErrorMessage(err) });
    }
  };

  const updateStatus = async (id: number, enrollment_status: string) => {
    try {
      await api.patch(`/reviews/enrollments/${id}`, { enrollment_status, deposit_paid: enrollment_status === 'Enrolled' || enrollment_status === 'Deposit Paid' });
      setToast({ type: 'success', text: 'Enrollment status updated.' });
      loadData();
    } catch (err) {
      setToast({ type: 'error', text: extractErrorMessage(err) });
    }
  };

  return (
    <DashboardLayout title="Enrollment Management">
      <div className="space-y-6">
        {approvedApps.length > 0 && (
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
            <h2 className="text-base font-semibold mb-3">Approved Offers Ready for Enrollment</h2>
            <div className="space-y-3">
              {approvedApps.map((a) => (
                <div key={a.id} className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 rounded-lg border border-slate-200 dark:border-slate-700">
                  <div>
                    <div className="text-sm font-semibold">{a.applicant_name} — {a.program_name}</div>
                    <div className="text-xs text-slate-500 font-mono">{a.application_number} · {a.intake_term} · Deposit $500</div>
                  </div>
                  <button
                    onClick={() => confirmEnrollment(a.id)}
                    className="px-4 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg whitespace-nowrap self-start sm:self-center"
                  >
                    Confirm &amp; Pay Deposit ($500)
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800">
            <h2 className="text-sm font-semibold">Confirmed Student Records</h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 dark:bg-slate-800/50 text-xs text-slate-500">
                <tr>
                  <th className="text-left px-5 py-3 font-medium">Student ID</th>
                  <th className="text-left px-5 py-3 font-medium">Student</th>
                  <th className="text-left px-5 py-3 font-medium">Program</th>
                  <th className="text-left px-5 py-3 font-medium">Term</th>
                  <th className="text-right px-5 py-3 font-medium">Deposit</th>
                  <th className="text-left px-5 py-3 font-medium">Status</th>
                  {isStaff && <th className="text-right px-5 py-3 font-medium">Update</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {enrollments.length === 0 ? (
                  <tr><td colSpan={7} className="px-5 py-8 text-center text-slate-500">No enrollments confirmed yet.</td></tr>
                ) : (
                  enrollments.map((e) => (
                    <tr key={e.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <td className="px-5 py-3 font-mono text-xs font-medium text-blue-700 dark:text-blue-400">{e.student_id_code}</td>
                      <td className="px-5 py-3">
                        <div className="font-medium">{e.applicant_name}</div>
                        <div className="text-xs text-slate-500">{e.applicant_email}</div>
                      </td>
                      <td className="px-5 py-3 text-slate-600 dark:text-slate-300">{e.program_name}</td>
                      <td className="px-5 py-3 text-xs">{e.intake_term}</td>
                      <td className="px-5 py-3 text-right font-mono tabular-nums text-xs">
                        ${e.deposit_amount} · {e.deposit_paid ? 'Paid' : 'Pending'}
                      </td>
                      <td className="px-5 py-3"><StatusBadge status={e.enrollment_status} /></td>
                      {isStaff && (
                        <td className="px-5 py-3 text-right">
                          <select
                            value={e.enrollment_status}
                            onChange={(ev) => updateStatus(e.id, ev.target.value)}
                            className="px-2 py-1 text-xs rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                          >
                            {['Offer Accepted', 'Deposit Paid', 'Enrolled', 'Deferred', 'Withdrawn'].map((st) => (
                              <option key={st} value={st}>{st}</option>
                            ))}
                          </select>
                        </td>
                      )}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
      <Toast toast={toast} onClose={() => setToast(null)} />
    </DashboardLayout>
  );
}
