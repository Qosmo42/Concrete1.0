import { useEffect, useState } from 'react';
import { CheckSquare, Send, Save } from 'lucide-react';
import { api } from '../lib/api';
import { useToast } from '../components/Toast';

export function EvaluationPage() {
  const { showToast } = useToast();
  const [attempts, setAttempts] = useState<any[]>([]);
  const [statusFilter, setStatusFilter] = useState('');
  const [selectedAttempt, setSelectedAttempt] = useState<any>(null);
  const [grades, setGrades] = useState<Record<number, { marksAwarded: number; feedback: string }>>({});

  async function loadAttempts() {
    const res = await api.get('/evaluations/attempts', {
      params: statusFilter ? { status: statusFilter } : {},
    });
    setAttempts(res.data);
  }

  useEffect(() => {
    loadAttempts();
  }, [statusFilter]);

  async function openAttempt(id: number) {
    const res = await api.get(`/evaluations/attempts/${id}`);
    const att = res.data;
    setSelectedAttempt(att);

    const init: Record<number, { marksAwarded: number; feedback: string }> = {};
    for (const aq of att.assessment.questions) {
      const resp = att.responses.find((r: any) => r.questionId === aq.questionId);
      init[aq.questionId] = {
        marksAwarded: resp?.theoryEvaluation?.marksAwarded ?? resp?.marksObtained ?? 0,
        feedback: resp?.theoryEvaluation?.feedback ?? '',
      };
    }
    setGrades(init);
  }

  async function submitGrade(publish: boolean) {
    if (!selectedAttempt) return;

    // Rule: If Wrong / less than full marks, remarks are mandatory
    for (let i = 0; i < selectedAttempt.assessment.questions.length; i++) {
      const aq = selectedAttempt.assessment.questions[i];
      const g = grades[aq.questionId] || { marksAwarded: 0, feedback: '' };
      if (Number(g.marksAwarded) < Number(aq.marks) && !g.feedback.trim()) {
        showToast(`Q${i + 1}: Remarks are mandatory when marks are less than ${aq.marks} (wrong/partial answer).`, 'error');
        return;
      }
    }

    const evaluations = Object.entries(grades).map(([qId, val]) => ({
      questionId: Number(qId),
      marksAwarded: Number(val.marksAwarded),
      feedback: val.feedback,
    }));
    try {
      await api.post(`/evaluations/attempts/${selectedAttempt.id}/grade`, { evaluations, publish });
      showToast(publish ? 'Evaluation saved and result published!' : 'Evaluation saved as draft');
      setSelectedAttempt(null);
      loadAttempts();
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { error?: string } } })?.response?.data?.error ||
        'Could not reach the server (it may be waking up). Please try again in a few seconds.';
      showToast(msg, 'error');
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <p className="text-sm text-slate-600">Review and grade submitted written/theory responses and publish results.</p>
        <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm">
          <option value="">All Submissions</option>
          <option value="PENDING">Pending Evaluation</option>
          <option value="EVALUATED">Evaluated (Unpublished)</option>
          <option value="PUBLISHED">Published</option>
        </select>
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
        <table className="w-full text-sm text-left">
          <thead className="bg-slate-50 border-b text-slate-600 font-medium">
            <tr>
              <th className="px-4 py-3">Student</th>
              <th className="px-4 py-3">Assessment</th>
              <th className="px-4 py-3">Submitted At</th>
              <th className="px-4 py-3">Score</th>
              <th className="px-4 py-3">Evaluation Status</th>
              <th className="px-4 py-3 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {attempts.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-12 text-center text-slate-400">
                  <CheckSquare className="w-8 h-8 mx-auto mb-2 opacity-40" />
                  No submitted attempts found.
                </td>
              </tr>
            ) : (
              attempts.map((a) => (
                <tr key={a.id} className="hover:bg-slate-50/70">
                  <td className="px-4 py-3">
                    <div className="font-medium text-slate-900">{a.student?.name}</div>
                    <div className="text-xs text-slate-500">{a.student?.rollNumber || a.student?.email}</div>
                  </td>
                  <td className="px-4 py-3">
                    <div className="font-medium text-slate-800">{a.assessment?.title}</div>
                    <div className="text-xs text-indigo-600">{a.assessment?.course?.code} • Attempt #{a.attemptNumber}</div>
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-500">
                    {a.submittedAt ? new Date(a.submittedAt).toLocaleString() : '-'}
                  </td>
                  <td className="px-4 py-3 font-medium">
                    {a.result ? `${a.result.marksObtained} / ${a.result.totalMarks} (${a.result.percentage}%)` : '-'}
                  </td>
                  <td className="px-4 py-3">
                    <span className={`px-2.5 py-0.5 rounded-full text-xs font-medium ${
                      a.result?.evaluationStatus === 'PUBLISHED'
                        ? 'bg-emerald-50 text-emerald-700'
                        : a.result?.evaluationStatus === 'EVALUATED'
                        ? 'bg-blue-50 text-blue-700'
                        : 'bg-amber-50 text-amber-700'
                    }`}>
                      {a.result?.evaluationStatus || 'PENDING'}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <button onClick={() => openAttempt(a.id)} className="px-3 py-1.5 rounded-xl bg-indigo-600 text-white text-xs font-medium">
                      Evaluate
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {selectedAttempt && (
        <div className="fixed inset-0 bg-slate-900/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-4xl w-full p-6 shadow-xl max-h-[90vh] flex flex-col">
            <div className="flex items-center justify-between pb-3 border-b">
              <div>
                <h2 className="text-lg font-bold text-slate-900">{selectedAttempt.assessment.title} — Evaluation</h2>
                <p className="text-xs text-slate-500">
                  Student: {selectedAttempt.student.name} ({selectedAttempt.student.email})
                </p>
              </div>
              <button onClick={() => setSelectedAttempt(null)} className="px-3 py-1 rounded-lg bg-slate-100 text-sm">Close</button>
            </div>

            <div className="flex-1 overflow-y-auto py-4 space-y-4">
              {selectedAttempt.assessment.questions.map((aq: any, idx: number) => {
                const q = aq.question;
                const resp = selectedAttempt.responses.find((r: any) => r.questionId === q.id);

                const g = grades[q.id] || { marksAwarded: 0, feedback: '' };
                const needsRemark = Number(g.marksAwarded) < Number(aq.marks);
                const correctOpt = q.questionType === 'MCQ' ? q.options?.find((o: any) => o.isCorrect) : null;
                return (
                  <div
                    key={q.id}
                    className={`p-4 rounded-xl border space-y-3 ${
                      needsRemark ? 'border-amber-200 bg-amber-50/20' : 'border-emerald-200 bg-emerald-50/20'
                    }`}
                  >
                    <div className="flex justify-between items-start gap-4">
                      <div className="font-semibold text-slate-900 text-sm">
                        Q{idx + 1} ({q.questionType} • Max {aq.marks} marks): {q.statement}
                      </div>
                      <span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold shrink-0 ${needsRemark ? 'bg-amber-100 text-amber-800' : 'bg-emerald-100 text-emerald-800'}`}>
                        {needsRemark ? 'Wrong / Partial (Remarks Required)' : 'Correct (Remarks Optional)'}
                      </span>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                      <div className="p-3 rounded-xl bg-white border">
                        <div className="font-bold text-slate-700 mb-1">Student's Submitted Answer:</div>
                        <div className="text-slate-800 whitespace-pre-wrap">
                          {q.questionType === 'MCQ'
                            ? resp?.selectedLabel || '(Unanswered)'
                            : resp?.writtenAnswer || '(No answer submitted)'}
                        </div>
                      </div>
                      <div className="p-3 rounded-xl bg-emerald-50/60 border border-emerald-200">
                        <div className="font-bold text-emerald-800 mb-1">Expected / Correct Answer:</div>
                        <div className="text-emerald-900 whitespace-pre-wrap">
                          {q.questionType === 'MCQ'
                            ? correctOpt ? `${correctOpt.label}: ${correctOpt.text}` : '-'
                            : q.expectedAnswer || '-'}
                        </div>
                        {q.evalGuidelines && <div className="text-emerald-700 mt-2 italic">Guidelines: {q.evalGuidelines}</div>}
                      </div>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3 items-center">
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">Marks Awarded (0 - {aq.marks})</label>
                        <input
                          type="number"
                          min={0}
                          max={aq.marks}
                          step="0.5"
                          value={g.marksAwarded}
                          onChange={(e) => setGrades({ ...grades, [q.id]: { ...g, marksAwarded: Number(e.target.value) } })}
                          className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
                        />
                      </div>
                      <div className="md:col-span-2">
                        <label className="block text-xs font-medium text-slate-700 mb-1">
                          Remarks / Feedback {needsRemark ? <span className="text-red-600 font-bold">* (Mandatory)</span> : <span className="text-slate-400">(Optional)</span>}
                        </label>
                        <input
                          value={g.feedback}
                          onChange={(e) => setGrades({ ...grades, [q.id]: { ...g, feedback: e.target.value } })}
                          className={`w-full px-3 py-2 rounded-xl border text-sm bg-white ${
                            needsRemark && !g.feedback.trim() ? 'border-red-400 ring-1 ring-red-200' : 'border-slate-300'
                          }`}
                          placeholder={needsRemark ? 'Required: explain why marks were deducted...' : 'Optional feedback...'}
                        />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="pt-3 border-t flex justify-end gap-2">
              <button onClick={() => submitGrade(false)} className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-slate-300 text-sm font-medium">
                <Save className="w-4 h-4" /> Save Draft Evaluation
              </button>
              <button onClick={() => submitGrade(true)} className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 text-white text-sm font-medium">
                <Send className="w-4 h-4" /> Submit & Publish Result
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
