import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Search, Eye, CheckSquare, Square, X, CreditCard } from 'lucide-react';
import { DashboardLayout } from '../layouts/DashboardLayout';
import { StatusBadge } from '../components/ui/StatusBadge';
import { Toast, ToastMessage } from '../components/ui/Toast';
import { api, extractErrorMessage } from '../services/api';
import { ApplicationSummary } from '../types';
import { useAuth } from '../context/AuthContext';
import { addRecentlyViewedApplication } from '../utils/storage';

interface AppDetail extends Omit<ApplicationSummary, 'decision'> {
  checklists: Array<{ id: number; item_label: string; is_completed: number }>;
  documents: Array<{ id: number; doc_type: string; original_name: string; verification_status: string }>;
  payments: Array<{ id: number; payment_type: string; amount: number; receipt_number: string; status: string; paid_at: string }>;
  reviews: Array<{ id: number; reviewer_name: string; total_score: number; recommendation: string; comments: string }>;
  decision?: { decision: string; offer_letter_code?: string; decision_reason?: string };
}

export function ApplicationsPage() {
  const { user, prefs } = useAuth();
  const isStaff = ['Admin', 'Admission Officer', 'Financial Aid Officer'].includes(user?.role || '');
  const [apps, setApps] = useState<ApplicationSummary[]>([]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [detail, setDetail] = useState<AppDetail | null>(null);
  const [toast, setToast] = useState<ToastMessage | null>(null);

  const loadApps = async () => {
    try {
      const { data } = await api.get<ApplicationSummary[]>('/applications', {
        params: { search, status: statusFilter },
      });
      setApps(data);
    } catch (err) {
      setToast({ type: 'error', text: extractErrorMessage(err) });
    }
  };

  useEffect(() => {
    loadApps();
  }, [search, statusFilter]);

  const openDetail = async (a: ApplicationSummary) => {
    try {
      const { data } = await api.get<AppDetail>(`/applications/${a.id}`);
      setDetail(data);
      addRecentlyViewedApplication({
        id: a.id,
        application_number: a.application_number,
        program_name: a.program_name,
        applicant_name: a.applicant_name,
      });
    } catch (err) {
      setToast({ type: 'error', text: extractErrorMessage(err) });
    }
  };

  const toggleChecklist = async (itemId: number, current: number) => {
    if (!detail) return;
    try {
      await api.patch(`/applications/${detail.id}/checklist/${itemId}`, { is_completed: !current });
      const { data } = await api.get<AppDetail>(`/applications/${detail.id}`);
      setDetail(data);
      loadApps();
    } catch (err) {
      setToast({ type: 'error', text: extractErrorMessage(err) });
    }
  };

  const payApplicationFee = async (appId: number) => {
    try {
      const { data } = await api.post('/financial/payments', { application_id: appId, payment_type: 'Application Fee', method: 'Card' });
      setToast({ type: 'success', text: `Fee paid! Receipt: ${data.receipt_number}` });
      const updated = await api.get<AppDetail>(`/applications/${appId}`);
      setDetail(updated.data);
      loadApps();
    } catch (err) {
      setToast({ type: 'error', text: extractErrorMessage(err) });
    }
  };

  const handleWaiver = async (appId: number, action: 'request' | 'approve' | 'deny') => {
    try {
      await api.patch(`/applications/${appId}/fee-waiver`, { action, reason: 'Demonstrated financial need' });
      setToast({ type: 'success', text: `Fee waiver ${action === 'approve' ? 'approved' : action === 'deny' ? 'declined' : 'requested'}.` });
      const updated = await api.get<AppDetail>(`/applications/${appId}`);
      setDetail(updated.data);
      loadApps();
    } catch (err) {
      setToast({ type: 'error', text: extractErrorMessage(err) });
    }
  };

  const rowPad = prefs.compactTables ? 'py-2' : 'py-3';

  return (
    <DashboardLayout title="Application Tracking">
      <div className="space-y-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="relative flex-1 max-w-sm">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search app ID, applicant, or program..."
              className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
            />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
            >
              {['All', 'Submitted', 'Under Review', 'Approved', 'Waitlisted', 'Deferred', 'Rejected', 'Enrolled'].map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
            <Link to="/apply" className="px-4 py-2 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg whitespace-nowrap">
              New Application
            </Link>
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 dark:bg-slate-800/50 text-xs text-slate-500 dark:text-slate-400">
                <tr>
                  <th className="text-left px-5 py-3 font-medium">App ID</th>
                  <th className="text-left px-5 py-3 font-medium">Applicant</th>
                  <th className="text-left px-5 py-3 font-medium">Program</th>
                  <th className="text-left px-5 py-3 font-medium">Intake</th>
                  <th className="text-right px-5 py-3 font-medium">Checklist</th>
                  <th className="text-left px-5 py-3 font-medium">Fee Status</th>
                  <th className="text-left px-5 py-3 font-medium">Status</th>
                  <th className="text-right px-5 py-3 font-medium">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {apps.length === 0 ? (
                  <tr><td colSpan={8} className="px-5 py-8 text-center text-slate-500">No applications found.</td></tr>
                ) : (
                  apps.map((a) => (
                    <tr key={a.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <td className={`px-5 ${rowPad} font-mono text-xs tabular-nums`}>{a.application_number}</td>
                      <td className={`px-5 ${rowPad} font-medium`}>{a.applicant_name}</td>
                      <td className={`px-5 ${rowPad} text-slate-600 dark:text-slate-300`}>{a.program_name}</td>
                      <td className={`px-5 ${rowPad} text-xs`}>{a.intake_term}</td>
                      <td className={`px-5 ${rowPad} text-right font-mono tabular-nums text-xs`}>{a.checklist_done}/{a.checklist_total}</td>
                      <td className={`px-5 ${rowPad}`}><StatusBadge status={a.fee_status} /></td>
                      <td className={`px-5 ${rowPad}`}><StatusBadge status={a.status} /></td>
                      <td className={`px-5 ${rowPad} text-right`}>
                        <button
                          onClick={() => openDetail(a)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          Details
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {detail && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-end">
          <div className="bg-white dark:bg-slate-900 w-full max-w-xl h-full overflow-y-auto p-6 border-l border-slate-200 dark:border-slate-800 space-y-6">
            <div className="flex items-start justify-between">
              <div>
                <div className="font-mono text-xs text-blue-700 dark:text-blue-400">{detail.application_number}</div>
                <h2 className="text-xl font-bold mt-0.5">{detail.program_name}</h2>
                <div className="text-xs text-slate-500 mt-1">{detail.applicant_name} · {detail.applicant_email} · {detail.intake_term}</div>
              </div>
              <button onClick={() => setDetail(null)} className="p-1 text-slate-500 hover:text-slate-800"><X className="w-5 h-5" /></button>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <StatusBadge status={detail.status} />
              <StatusBadge status={detail.fee_status} />
              {detail.decision?.offer_letter_code && (
                <span className="text-xs font-mono text-slate-600 dark:text-slate-300">Offer: {detail.decision.offer_letter_code}</span>
              )}
            </div>

            <div>
              <h3 className="text-sm font-semibold mb-2">Application Checklist</h3>
              <div className="space-y-1.5 border border-slate-200 dark:border-slate-800 rounded-lg divide-y divide-slate-100 dark:divide-slate-800">
                {detail.checklists.map((c) => (
                  <button
                    key={c.id}
                    onClick={() => toggleChecklist(c.id, c.is_completed)}
                    className="w-full px-3 py-2.5 flex items-center gap-2.5 text-sm hover:bg-slate-50 dark:hover:bg-slate-800/50 text-left"
                  >
                    {c.is_completed ? <CheckSquare className="w-4 h-4 text-emerald-600 shrink-0" /> : <Square className="w-4 h-4 text-slate-400 shrink-0" />}
                    <span className={c.is_completed ? 'line-through text-slate-500' : ''}>{c.item_label}</span>
                  </button>
                ))}
              </div>
            </div>

            <div>
              <h3 className="text-sm font-semibold mb-2">Statement of Purpose</h3>
              <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed whitespace-pre-wrap">{detail.statement_of_purpose}</p>
            </div>

            <div>
              <h3 className="text-sm font-semibold mb-2">Fees &amp; Receipts</h3>
              <div className="flex flex-wrap gap-2 mb-3">
                {detail.fee_status !== 'Paid' && detail.fee_status !== 'Waived' && (
                  <button onClick={() => payApplicationFee(detail.id)} className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg">
                    <CreditCard className="w-3.5 h-3.5" />
                    Pay Fee (${detail.application_fee})
                  </button>
                )}
                {!isStaff && detail.fee_status === 'Unpaid' && (
                  <button onClick={() => handleWaiver(detail.id, 'request')} className="px-3 py-1.5 text-xs font-medium border border-slate-300 dark:border-slate-700 rounded-lg">
                    Request Waiver
                  </button>
                )}
                {isStaff && detail.fee_status === 'Waiver Requested' && (
                  <>
                    <button onClick={() => handleWaiver(detail.id, 'approve')} className="px-3 py-1.5 text-xs font-semibold text-white bg-emerald-700 rounded-lg">Approve Waiver</button>
                    <button onClick={() => handleWaiver(detail.id, 'deny')} className="px-3 py-1.5 text-xs font-medium border border-rose-300 text-rose-700 rounded-lg">Decline Waiver</button>
                  </>
                )}
              </div>
              {detail.payments.length > 0 && (
                <div className="space-y-2 text-xs">
                  {detail.payments.map((pay) => (
                    <div key={pay.id} className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 flex items-center justify-between">
                      <div>
                        <div className="font-medium">{pay.payment_type}</div>
                        <div className="font-mono text-slate-500">{pay.receipt_number}</div>
                      </div>
                      <div className="text-right">
                        <div className="font-mono font-semibold">${pay.amount}</div>
                        <StatusBadge status={pay.status} />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {detail.reviews.length > 0 && (
              <div>
                <h3 className="text-sm font-semibold mb-2">Faculty Evaluations</h3>
                <div className="space-y-2">
                  {detail.reviews.map((rev) => (
                    <div key={rev.id} className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 text-xs">
                      <div className="flex justify-between font-medium mb-1">
                        <span>{rev.reviewer_name}</span>
                        <span className="font-mono">{rev.total_score}/100 · {rev.recommendation}</span>
                      </div>
                      <p className="text-slate-600 dark:text-slate-300">{rev.comments}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div>
              <div className="flex items-center justify-between mb-2">
                <h3 className="text-sm font-semibold">Documents ({detail.documents.length})</h3>
                <Link to="/documents" className="text-xs text-blue-700 dark:text-blue-400 hover:underline">Upload more</Link>
              </div>
              <div className="space-y-2 text-xs">
                {detail.documents.map((d) => (
                  <div key={d.id} className="flex items-center justify-between p-2.5 rounded-lg border border-slate-200 dark:border-slate-800">
                    <div>
                      <div className="font-medium">{d.original_name}</div>
                      <div className="text-slate-500">{d.doc_type}</div>
                    </div>
                    <StatusBadge status={d.verification_status} />
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      <Toast toast={toast} onClose={() => setToast(null)} />
    </DashboardLayout>
  );
}
