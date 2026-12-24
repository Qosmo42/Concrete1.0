import { useEffect, useState } from 'react';
import { Trash2 } from 'lucide-react';
import { DashboardLayout } from '../layouts/DashboardLayout';
import { StatusBadge } from '../components/ui/StatusBadge';
import { Toast, ToastMessage } from '../components/ui/Toast';
import { api, extractErrorMessage } from '../services/api';
import { ApplicationSummary } from '../types';
import { useAuth } from '../context/AuthContext';

interface Scholarship {
  id: number;
  name: string;
  code: string;
  description: string;
  amount: number;
  eligibility_criteria: string;
  max_recipients: number;
  awarded_count: number;
  deadline: string;
}

interface AidRow {
  id: number;
  application_number: string;
  applicant_name: string;
  program_name: string;
  scholarship_name: string;
  household_income: number;
  need_level: string;
  eligibility_status: string;
  requested_amount: number;
  awarded_amount: number;
  award_status: string;
}

interface PaymentRow {
  id: number;
  application_number: string;
  applicant_name: string;
  payment_type: string;
  amount: number;
  method: string;
  receipt_number: string;
  status: string;
  paid_at: string;
}

export function ScholarshipsPage() {
  const { user } = useAuth();
  const isAidStaff = user?.role === 'Admin' || user?.role === 'Financial Aid Officer';
  const [scholarships, setScholarships] = useState<Scholarship[]>([]);
  const [aidRows, setAidRows] = useState<AidRow[]>([]);
  const [payments, setPayments] = useState<PaymentRow[]>([]);
  const [apps, setApps] = useState<ApplicationSummary[]>([]);
  const [applyForm, setApplyForm] = useState({ application_id: '', scholarship_id: '', household_income: '60000', need_level: 'Medium' });
  const [newSch, setNewSch] = useState({ name: '', code: '', amount: '5000', deadline: '2026-08-01', eligibility_criteria: '', description: '' });
  const [toast, setToast] = useState<ToastMessage | null>(null);

  const loadAll = async () => {
    try {
      const [sRes, aRes, pRes, appRes] = await Promise.all([
        api.get<Scholarship[]>('/financial/scholarships'),
        api.get<AidRow[]>('/financial/aid'),
        api.get<PaymentRow[]>('/financial/payments'),
        api.get<ApplicationSummary[]>('/applications'),
      ]);
      setScholarships(sRes.data);
      setAidRows(aRes.data);
      setPayments(pRes.data);
      setApps(appRes.data);
    } catch (err) {
      setToast({ type: 'error', text: extractErrorMessage(err) });
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const submitAidApplication = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const sch = scholarships.find((s) => String(s.id) === applyForm.scholarship_id);
      await api.post('/financial/aid', {
        application_id: Number(applyForm.application_id),
        scholarship_id: Number(applyForm.scholarship_id),
        household_income: Number(applyForm.household_income) || 0,
        need_level: applyForm.need_level,
        requested_amount: sch?.amount || 0,
      });
      setToast({ type: 'success', text: 'Scholarship application submitted.' });
      loadAll();
    } catch (err) {
      setToast({ type: 'error', text: extractErrorMessage(err) });
    }
  };

  const createScholarship = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.post('/financial/scholarships', { ...newSch, amount: Number(newSch.amount) });
      setToast({ type: 'success', text: 'Scholarship created.' });
      setNewSch({ name: '', code: '', amount: '5000', deadline: '2026-08-01', eligibility_criteria: '', description: '' });
      loadAll();
    } catch (err) {
      setToast({ type: 'error', text: extractErrorMessage(err) });
    }
  };

  const updateAid = async (row: AidRow, status: 'Approved' | 'Disbursed' | 'Rejected') => {
    try {
      await api.patch(`/financial/aid/${row.id}`, {
        eligibility_status: status === 'Rejected' ? 'Not Eligible' : 'Eligible',
        award_status: status,
        awarded_amount: status === 'Rejected' ? 0 : row.requested_amount,
        officer_notes: `Marked ${status} by financial aid office.`,
      });
      setToast({ type: 'success', text: `Aid award updated to ${status}.` });
      loadAll();
    } catch (err) {
      setToast({ type: 'error', text: extractErrorMessage(err) });
    }
  };

  const deleteScholarship = async (id: number) => {
    try {
      await api.delete(`/financial/scholarships/${id}`);
      setToast({ type: 'success', text: 'Scholarship removed.' });
      loadAll();
    } catch (err) {
      setToast({ type: 'error', text: extractErrorMessage(err) });
    }
  };

  return (
    <DashboardLayout title="Scholarships, Financial Aid & Payments">
      <div className="space-y-6">
        <div className="grid md:grid-cols-2 lg:grid-cols-4 gap-4">
          {scholarships.map((s) => (
            <div key={s.id} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col">
              <div className="flex items-start justify-between gap-2">
                <span className="font-mono text-xs text-blue-700 dark:text-blue-400">{s.code}</span>
                {isAidStaff && (
                  <button onClick={() => deleteScholarship(s.id)} className="text-slate-400 hover:text-rose-600" aria-label="Delete scholarship">
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
              <h3 className="text-base font-semibold mt-1">{s.name}</h3>
              <p className="text-xs text-slate-600 dark:text-slate-300 mt-1.5 flex-1">{s.description}</p>
              <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800 text-xs space-y-1">
                <div className="flex justify-between">
                  <span className="text-slate-500">Award Amount</span>
                  <span className="font-mono font-bold tabular-nums">${s.amount.toLocaleString()}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Recipients</span>
                  <span className="font-mono tabular-nums">{s.awarded_count || 0} / {s.max_recipients}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Deadline</span>
                  <span className="font-mono">{s.deadline}</span>
                </div>
              </div>
            </div>
          ))}
        </div>

        <div className="grid lg:grid-cols-2 gap-6">
          <form onSubmit={submitAidApplication} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
            <h2 className="text-base font-semibold">Apply for Scholarship / Aid</h2>
            <div className="grid sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium mb-1">Application</label>
                <select required value={applyForm.application_id} onChange={(e) => setApplyForm({ ...applyForm, application_id: e.target.value })} className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950">
                  <option value="">Select application</option>
                  {apps.map((a) => (
                    <option key={a.id} value={a.id}>{a.application_number} — {a.program_name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Scholarship</label>
                <select required value={applyForm.scholarship_id} onChange={(e) => setApplyForm({ ...applyForm, scholarship_id: e.target.value })} className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950">
                  <option value="">Select scholarship</option>
                  {scholarships.map((s) => (
                    <option key={s.id} value={s.id}>{s.name} (${s.amount.toLocaleString()})</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Household Income (USD)</label>
                <input type="number" value={applyForm.household_income} onChange={(e) => setApplyForm({ ...applyForm, household_income: e.target.value })} className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Need / Track</label>
                <select value={applyForm.need_level} onChange={(e) => setApplyForm({ ...applyForm, need_level: e.target.value })} className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950">
                  <option value="High">High Need</option>
                  <option value="Medium">Medium Need</option>
                  <option value="Low">Low Need</option>
                  <option value="Merit">Merit Track</option>
                </select>
              </div>
            </div>
            <button type="submit" className="px-4 py-2 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg">Submit Aid Application</button>
          </form>

          {isAidStaff && (
            <form onSubmit={createScholarship} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
              <h2 className="text-base font-semibold">Add New Scholarship</h2>
              <div className="grid sm:grid-cols-2 gap-3">
                <input required placeholder="Scholarship Name" value={newSch.name} onChange={(e) => setNewSch({ ...newSch, name: e.target.value })} className="px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
                <input required placeholder="Code (e.g. SCH-ENG)" value={newSch.code} onChange={(e) => setNewSch({ ...newSch, code: e.target.value })} className="px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
                <input required type="number" placeholder="Amount (USD)" value={newSch.amount} onChange={(e) => setNewSch({ ...newSch, amount: e.target.value })} className="px-3 py-2 text-sm font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
                <input required type="date" value={newSch.deadline} onChange={(e) => setNewSch({ ...newSch, deadline: e.target.value })} className="px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
              </div>
              <input placeholder="Eligibility criteria" value={newSch.eligibility_criteria} onChange={(e) => setNewSch({ ...newSch, eligibility_criteria: e.target.value })} className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
              <input placeholder="Brief description" value={newSch.description} onChange={(e) => setNewSch({ ...newSch, description: e.target.value })} className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
              <button type="submit" className="px-4 py-2 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg">Create Scholarship</button>
            </form>
          )}
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800">
            <h2 className="text-sm font-semibold">Financial Aid Awards &amp; Eligibility</h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 dark:bg-slate-800/50 text-xs text-slate-500">
                <tr>
                  <th className="text-left px-5 py-3 font-medium">Applicant</th>
                  <th className="text-left px-5 py-3 font-medium">Scholarship</th>
                  <th className="text-right px-5 py-3 font-medium">Income</th>
                  <th className="text-right px-5 py-3 font-medium">Awarded</th>
                  <th className="text-left px-5 py-3 font-medium">Eligibility</th>
                  <th className="text-left px-5 py-3 font-medium">Status</th>
                  {isAidStaff && <th className="text-right px-5 py-3 font-medium">Actions</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {aidRows.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="px-5 py-3">
                      <div className="font-medium">{r.applicant_name}</div>
                      <div className="text-xs font-mono text-slate-500">{r.application_number}</div>
                    </td>
                    <td className="px-5 py-3 text-xs">{r.scholarship_name}</td>
                    <td className="px-5 py-3 text-right font-mono tabular-nums text-xs">${Number(r.household_income).toLocaleString()}</td>
                    <td className="px-5 py-3 text-right font-mono tabular-nums font-semibold">${Number(r.awarded_amount).toLocaleString()}</td>
                    <td className="px-5 py-3"><StatusBadge status={r.eligibility_status} /></td>
                    <td className="px-5 py-3"><StatusBadge status={r.award_status} /></td>
                    {isAidStaff && (
                      <td className="px-5 py-3 text-right space-x-1 whitespace-nowrap">
                        <button onClick={() => updateAid(r, 'Approved')} className="px-2 py-1 text-xs text-emerald-700 border border-emerald-200 rounded hover:bg-emerald-50">Approve</button>
                        <button onClick={() => updateAid(r, 'Disbursed')} className="px-2 py-1 text-xs text-blue-700 border border-blue-200 rounded hover:bg-blue-50">Disburse</button>
                        <button onClick={() => updateAid(r, 'Rejected')} className="px-2 py-1 text-xs text-rose-700 border border-rose-200 rounded hover:bg-rose-50">Reject</button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800">
            <h2 className="text-sm font-semibold">Payment &amp; Receipt History</h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 dark:bg-slate-800/50 text-xs text-slate-500">
                <tr>
                  <th className="text-left px-5 py-3 font-medium">Receipt</th>
                  <th className="text-left px-5 py-3 font-medium">Applicant</th>
                  <th className="text-left px-5 py-3 font-medium">Type</th>
                  <th className="text-left px-5 py-3 font-medium">Method</th>
                  <th className="text-right px-5 py-3 font-medium">Amount</th>
                  <th className="text-left px-5 py-3 font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {payments.map((pay) => (
                  <tr key={pay.id}>
                    <td className="px-5 py-3 font-mono text-xs">{pay.receipt_number}</td>
                    <td className="px-5 py-3 font-medium">{pay.applicant_name}</td>
                    <td className="px-5 py-3 text-xs">{pay.payment_type}</td>
                    <td className="px-5 py-3 text-xs">{pay.method}</td>
                    <td className="px-5 py-3 text-right font-mono tabular-nums">${Number(pay.amount).toLocaleString()}</td>
                    <td className="px-5 py-3"><StatusBadge status={pay.status} /></td>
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
