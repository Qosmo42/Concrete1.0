import { useEffect, useState } from 'react';
import { DashboardLayout } from '../layouts/DashboardLayout';
import { StatusBadge } from '../components/ui/StatusBadge';
import { Toast, ToastMessage } from '../components/ui/Toast';
import { api, extractErrorMessage } from '../services/api';
import { ApplicationSummary } from '../types';
import { useAuth } from '../context/AuthContext';

interface DecisionRow {
  id: number;
  application_id: number;
  application_number: string;
  applicant_name: string;
  program_name: string;
  intake_term: string;
  decision: string;
  offer_letter_code?: string;
  decision_reason: string;
  scholarship_note: string;
  appeal_status: string;
  appeal_reason: string;
  avg_review_score?: number;
  decided_by_name: string;
  decision_date: string;
}

export function DecisionsPage() {
  const { user } = useAuth();
  const canDecide = user?.role === 'Admin' || user?.role === 'Admission Officer';
  const [decisions, setDecisions] = useState<DecisionRow[]>([]);
  const [apps, setApps] = useState<ApplicationSummary[]>([]);
  const [form, setForm] = useState({
    application_id: '',
    decision: 'Approved',
    decision_reason: '',
    scholarship_note: '',
  });
  const [toast, setToast] = useState<ToastMessage | null>(null);

  const loadData = async () => {
    try {
      const [decRes, appRes] = await Promise.all([
        api.get<DecisionRow[]>('/reviews/decisions'),
        api.get<ApplicationSummary[]>('/applications'),
      ]);
      setDecisions(decRes.data);
      setApps(appRes.data);
    } catch (err) {
      setToast({ type: 'error', text: extractErrorMessage(err) });
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const submitDecision = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.post('/reviews/decisions', {
        ...form,
        application_id: Number(form.application_id),
      });
      setToast({ type: 'success', text: 'Admission decision recorded and applicant notified.' });
      setForm({ application_id: '', decision: 'Approved', decision_reason: '', scholarship_note: '' });
      loadData();
    } catch (err) {
      setToast({ type: 'error', text: extractErrorMessage(err) });
    }
  };

  const handleAppeal = async (id: number, appeal_status: string) => {
    try {
      await api.patch(`/reviews/decisions/${id}/appeal`, {
        appeal_status,
        appeal_reason: appeal_status === 'Requested' ? 'Requesting reconsideration with updated academic records.' : '',
      });
      setToast({ type: 'success', text: `Appeal updated to ${appeal_status}.` });
      loadData();
    } catch (err) {
      setToast({ type: 'error', text: extractErrorMessage(err) });
    }
  };

  const acceptOffer = async (applicationId: number) => {
    try {
      const { data } = await api.post('/reviews/enrollments', { application_id: applicationId, pay_deposit: true });
      setToast({ type: 'success', text: `Enrollment confirmed! Student ID: ${data.student_id_code}` });
      loadData();
    } catch (err) {
      setToast({ type: 'error', text: extractErrorMessage(err) });
    }
  };

  return (
    <DashboardLayout title="Admission Decisions & Offers">
      <div className="space-y-6">
        {canDecide && (
          <form onSubmit={submitDecision} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
            <h2 className="text-base font-semibold">Issue Admission Decision</h2>
            <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div>
                <label className="block text-xs font-medium mb-1">Application</label>
                <select required value={form.application_id} onChange={(e) => setForm({ ...form, application_id: e.target.value })} className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950">
                  <option value="">Select application</option>
                  {apps.map((a) => (
                    <option key={a.id} value={a.id}>{a.application_number} — {a.applicant_name} ({a.avg_review_score ? `${Math.round(a.avg_review_score)} pts` : 'Unscored'})</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Decision</label>
                <select value={form.decision} onChange={(e) => setForm({ ...form, decision: e.target.value })} className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950">
                  {['Approved', 'Under Review', 'Waitlisted', 'Deferred', 'Rejected'].map((d) => (
                    <option key={d} value={d}>{d}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Decision Rationale</label>
                <input value={form.decision_reason} onChange={(e) => setForm({ ...form, decision_reason: e.target.value })} placeholder="Strong academic & research fit" className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Scholarship Note</label>
                <input value={form.scholarship_note} onChange={(e) => setForm({ ...form, scholarship_note: e.target.value })} placeholder="Optional merit note" className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
              </div>
            </div>
            <div className="flex justify-end">
              <button type="submit" className="px-4 py-2 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg">
                Save Decision &amp; Notify
              </button>
            </div>
          </form>
        )}

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 dark:bg-slate-800/50 text-xs text-slate-500">
                <tr>
                  <th className="text-left px-5 py-3 font-medium">App ID</th>
                  <th className="text-left px-5 py-3 font-medium">Applicant</th>
                  <th className="text-left px-5 py-3 font-medium">Program</th>
                  <th className="text-left px-5 py-3 font-medium">Decision</th>
                  <th className="text-left px-5 py-3 font-medium">Offer Code</th>
                  <th className="text-left px-5 py-3 font-medium">Appeal</th>
                  <th className="text-right px-5 py-3 font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {decisions.map((d) => (
                  <tr key={d.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="px-5 py-3 font-mono text-xs">{d.application_number}</td>
                    <td className="px-5 py-3 font-medium">
                      {d.applicant_name}
                      {d.decision_reason && <div className="text-xs text-slate-500 font-normal">{d.decision_reason}</div>}
                    </td>
                    <td className="px-5 py-3 text-slate-600 dark:text-slate-300">{d.program_name}</td>
                    <td className="px-5 py-3"><StatusBadge status={d.decision} /></td>
                    <td className="px-5 py-3 font-mono text-xs">{d.offer_letter_code || '—'}</td>
                    <td className="px-5 py-3">
                      {d.appeal_status !== 'None' ? <StatusBadge status={d.appeal_status} /> : <span className="text-xs text-slate-400">None</span>}
                    </td>
                    <td className="px-5 py-3 text-right space-x-1.5 whitespace-nowrap">
                      {d.decision === 'Approved' && user?.role === 'Student / Applicant' && (
                        <button onClick={() => acceptOffer(d.application_id)} className="px-2.5 py-1 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded">
                          Accept &amp; Pay Deposit
                        </button>
                      )}
                      {user?.role === 'Student / Applicant' && ['Waitlisted', 'Rejected'].includes(d.decision) && d.appeal_status === 'None' && (
                        <button onClick={() => handleAppeal(d.id, 'Requested')} className="px-2.5 py-1 text-xs font-medium border border-slate-300 dark:border-slate-700 rounded">
                          Submit Appeal
                        </button>
                      )}
                      {canDecide && d.appeal_status === 'Requested' && (
                        <>
                          <button onClick={() => handleAppeal(d.id, 'Overturned')} className="px-2 py-1 text-xs text-emerald-700 border border-emerald-200 rounded hover:bg-emerald-50">Approve Appeal</button>
                          <button onClick={() => handleAppeal(d.id, 'Upheld')} className="px-2 py-1 text-xs text-rose-700 border border-rose-200 rounded hover:bg-rose-50">Uphold</button>
                        </>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
      <Toast toast={toast} onClose={() => setToast(null)} />
    </DashboardLayout>
  );
}
