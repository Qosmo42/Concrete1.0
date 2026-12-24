import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { DashboardLayout } from '../layouts/DashboardLayout';
import { StatusBadge } from '../components/ui/StatusBadge';
import { Toast, ToastMessage } from '../components/ui/Toast';
import { api, extractErrorMessage } from '../services/api';
import { ApplicationSummary } from '../types';
import { useAuth } from '../context/AuthContext';

interface Reviewer {
  id: number;
  full_name: string;
  specialty: string;
  faculty_title: string;
  total_assigned: number;
  completed_count: number;
}

interface Assignment {
  id: number;
  application_id: number;
  application_number: string;
  applicant_name: string;
  program_name: string;
  gpa?: number;
  test_score_type?: string;
  test_score?: string;
  statement_of_purpose: string;
  reviewer_name: string;
  status: string;
  due_date: string;
  academic_score?: number;
  essay_score?: number;
  extracurricular_score?: number;
  fit_score?: number;
  total_score?: number;
  recommendation?: string;
  comments?: string;
}

export function ReviewerPage() {
  const { user } = useAuth();
  const canAssign = user?.role === 'Admin' || user?.role === 'Admission Officer';
  const [reviewers, setReviewers] = useState<Reviewer[]>([]);
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [apps, setApps] = useState<ApplicationSummary[]>([]);
  const [assignForm, setAssignForm] = useState({ application_id: '', reviewer_id: '', due_date: '2026-06-30' });
  const [activeEval, setActiveEval] = useState<Assignment | null>(null);
  const [evalForm, setEvalForm] = useState({
    academic_score: 20,
    essay_score: 20,
    extracurricular_score: 18,
    fit_score: 20,
    recommendation: 'Approve',
    comments: '',
  });
  const [toast, setToast] = useState<ToastMessage | null>(null);

  const loadAll = async () => {
    try {
      const [revRes, asgnRes, appRes] = await Promise.all([
        api.get<Reviewer[]>('/reviews/reviewers'),
        api.get<Assignment[]>('/reviews/assignments'),
        api.get<ApplicationSummary[]>('/applications'),
      ]);
      setReviewers(revRes.data);
      setAssignments(asgnRes.data);
      setApps(appRes.data);
    } catch (err) {
      setToast({ type: 'error', text: extractErrorMessage(err) });
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const handleAssign = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.post('/reviews/assignments', {
        application_id: Number(assignForm.application_id),
        reviewer_id: Number(assignForm.reviewer_id),
        due_date: assignForm.due_date,
      });
      setToast({ type: 'success', text: 'Reviewer assigned successfully.' });
      setAssignForm({ application_id: '', reviewer_id: '', due_date: '2026-06-30' });
      loadAll();
    } catch (err) {
      setToast({ type: 'error', text: extractErrorMessage(err) });
    }
  };

  const openEval = (a: Assignment) => {
    setActiveEval(a);
    setEvalForm({
      academic_score: a.academic_score || 20,
      essay_score: a.essay_score || 20,
      extracurricular_score: a.extracurricular_score || 18,
      fit_score: a.fit_score || 20,
      recommendation: a.recommendation || 'Approve',
      comments: a.comments || '',
    });
  };

  const submitEval = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeEval) return;
    try {
      await api.post('/reviews/evaluations', {
        assignment_id: activeEval.id,
        ...evalForm,
      });
      setToast({ type: 'success', text: 'Evaluation score saved.' });
      setActiveEval(null);
      loadAll();
    } catch (err) {
      setToast({ type: 'error', text: extractErrorMessage(err) });
    }
  };

  const totalPreview = Number(evalForm.academic_score) + Number(evalForm.essay_score) + Number(evalForm.extracurricular_score) + Number(evalForm.fit_score);

  return (
    <DashboardLayout title="Reviewer Management & Evaluation">
      <div className="space-y-6">
        {canAssign && (
          <form onSubmit={handleAssign} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
            <h2 className="text-base font-semibold mb-4">Assign Application to Reviewer</h2>
            <div className="grid sm:grid-cols-4 gap-4 items-end">
              <div>
                <label className="block text-xs font-medium mb-1">Application</label>
                <select required value={assignForm.application_id} onChange={(e) => setAssignForm({ ...assignForm, application_id: e.target.value })} className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950">
                  <option value="">Select application</option>
                  {apps.map((a) => (
                    <option key={a.id} value={a.id}>{a.application_number} — {a.applicant_name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Faculty Reviewer</label>
                <select required value={assignForm.reviewer_id} onChange={(e) => setAssignForm({ ...assignForm, reviewer_id: e.target.value })} className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950">
                  <option value="">Select reviewer</option>
                  {reviewers.map((r) => (
                    <option key={r.id} value={r.id}>{r.full_name} ({r.total_assigned} assigned)</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Due Date</label>
                <input type="date" value={assignForm.due_date} onChange={(e) => setAssignForm({ ...assignForm, due_date: e.target.value })} className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
              </div>
              <button type="submit" className="py-2 px-4 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg">
                Assign Reviewer
              </button>
            </div>
          </form>
        )}

        <div className="grid md:grid-cols-3 gap-4">
          {reviewers.map((r) => (
            <div key={r.id} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
              <div className="text-sm font-semibold">{r.full_name}</div>
              <div className="text-xs text-slate-500 mt-0.5">{r.faculty_title} · {r.specialty}</div>
              <div className="mt-3 pt-3 border-t border-slate-100 dark:border-slate-800 flex justify-between text-xs font-mono tabular-nums">
                <span>Assigned: {r.total_assigned}</span>
                <span>Completed: {r.completed_count}</span>
              </div>
            </div>
          ))}
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800">
            <h2 className="text-sm font-semibold">Reviewer Assignments &amp; Scores</h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 dark:bg-slate-800/50 text-xs text-slate-500">
                <tr>
                  <th className="text-left px-5 py-3 font-medium">App ID</th>
                  <th className="text-left px-5 py-3 font-medium">Applicant</th>
                  <th className="text-left px-5 py-3 font-medium">Program</th>
                  <th className="text-left px-5 py-3 font-medium">Reviewer</th>
                  <th className="text-right px-5 py-3 font-medium">Score</th>
                  <th className="text-left px-5 py-3 font-medium">Recommendation</th>
                  <th className="text-left px-5 py-3 font-medium">Status</th>
                  <th className="text-right px-5 py-3 font-medium">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {assignments.map((a) => (
                  <tr key={a.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="px-5 py-3 font-mono text-xs">{a.application_number}</td>
                    <td className="px-5 py-3 font-medium">{a.applicant_name}</td>
                    <td className="px-5 py-3 text-slate-600 dark:text-slate-300">{a.program_name}</td>
                    <td className="px-5 py-3 text-xs">{a.reviewer_name}</td>
                    <td className="px-5 py-3 text-right font-mono tabular-nums">{a.total_score ? `${a.total_score}/100` : '—'}</td>
                    <td className="px-5 py-3">{a.recommendation ? <StatusBadge status={a.recommendation} /> : '—'}</td>
                    <td className="px-5 py-3"><StatusBadge status={a.status} /></td>
                    <td className="px-5 py-3 text-right">
                      <button onClick={() => openEval(a)} className="px-3 py-1 text-xs font-medium text-blue-700 dark:text-blue-400 border border-blue-200 dark:border-blue-800 rounded-md hover:bg-blue-50 dark:hover:bg-blue-950/40">
                        {a.total_score ? 'Update Review' : 'Evaluate'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {activeEval && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl w-full max-w-xl max-h-[90vh] overflow-y-auto p-6">
            <div className="flex items-start justify-between mb-4">
              <div>
                <div className="font-mono text-xs text-blue-700 dark:text-blue-400">{activeEval.application_number}</div>
                <h2 className="text-lg font-bold">{activeEval.applicant_name} — {activeEval.program_name}</h2>
                <div className="text-xs text-slate-500 mt-0.5">GPA: {activeEval.gpa ?? 'N/A'} · {activeEval.test_score_type}: {activeEval.test_score || 'N/A'}</div>
              </div>
              <button onClick={() => setActiveEval(null)} className="p-1 text-slate-500"><X className="w-5 h-5" /></button>
            </div>

            <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/60 text-xs text-slate-600 dark:text-slate-300 mb-4 max-h-28 overflow-y-auto">
              <strong>Statement of Purpose:</strong> {activeEval.statement_of_purpose}
            </div>

            <form onSubmit={submitEval} className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                {[
                  { key: 'academic_score', label: 'Academic Prep (1–25)' },
                  { key: 'essay_score', label: 'Statement / Essay (1–25)' },
                  { key: 'extracurricular_score', label: 'Extracurriculars (1–25)' },
                  { key: 'fit_score', label: 'Program Fit (1–25)' },
                ].map((f) => (
                  <div key={f.key}>
                    <label className="block text-xs font-medium mb-1">{f.label}</label>
                    <input
                      type="number"
                      min={1}
                      max={25}
                      required
                      value={evalForm[f.key as keyof typeof evalForm]}
                      onChange={(e) => setEvalForm({ ...evalForm, [f.key]: Number(e.target.value) })}
                      className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                    />
                  </div>
                ))}
              </div>

              <div className="flex items-center justify-between p-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/50 text-sm">
                <span className="font-medium">Total Rubric Score</span>
                <span className="font-mono font-bold tabular-nums text-blue-700 dark:text-blue-400">{totalPreview} / 100</span>
              </div>

              <div>
                <label className="block text-xs font-medium mb-1">Recommendation</label>
                <select value={evalForm.recommendation} onChange={(e) => setEvalForm({ ...evalForm, recommendation: e.target.value })} className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950">
                  <option value="Approve">Approve</option>
                  <option value="Waitlist">Waitlist</option>
                  <option value="Defer">Defer</option>
                  <option value="Reject">Reject</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Evaluation Comments</label>
                <textarea required rows={3} value={evalForm.comments} onChange={(e) => setEvalForm({ ...evalForm, comments: e.target.value })} className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" placeholder="Summarize strengths and areas of consideration..." />
              </div>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setActiveEval(null)} className="px-4 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg">Cancel</button>
                <button type="submit" className="px-4 py-2 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg">Submit Evaluation</button>
              </div>
            </form>
          </div>
        </div>
      )}

      <Toast toast={toast} onClose={() => setToast(null)} />
    </DashboardLayout>
  );
}
