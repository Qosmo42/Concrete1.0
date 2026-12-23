import { useEffect, useState } from 'react';
import { Award, Clock, CheckCircle2, XCircle } from 'lucide-react';
import { api } from '../lib/api';

export function ResultsScreen() {
  const [results, setResults] = useState<any[]>([]);
  const [detail, setDetail] = useState<any>(null);

  useEffect(() => {
    api.get('/assessments/student/results').then((res) => setResults(res.data));
  }, []);

  async function openDetail(attemptId: number) {
    const res = await api.get(`/assessments/attempts/${attemptId}/result`);
    setDetail(res.data);
  }

  if (detail) {
    if (!detail.isPublished) {
      return (
        <div className="p-4 space-y-4">
          <button onClick={() => setDetail(null)} className="text-xs font-semibold text-indigo-600">← Back to Results</button>
          <div className="bg-white p-6 rounded-3xl border text-center space-y-2">
            <Clock className="w-10 h-10 text-amber-500 mx-auto" />
            <h3 className="font-bold text-slate-900">Evaluation Pending</h3>
            <p className="text-xs text-slate-500">{detail.message}</p>
          </div>
        </div>
      );
    }

    const r = detail.result;
    return (
      <div className="p-4 space-y-4">
        <button onClick={() => setDetail(null)} className="text-xs font-semibold text-indigo-600">← Back to Results</button>

        <div className="bg-white p-5 rounded-3xl border border-slate-200 space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <div className="text-xs font-bold text-indigo-600">{detail.assessment.course.code}</div>
              <h2 className="text-base font-bold text-slate-900">{detail.assessment.title}</h2>
            </div>
            <span className={`px-3 py-1 rounded-full text-xs font-bold ${r.isPassed ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-700'}`}>
              {r.isPassed ? 'PASSED' : 'FAILED'}
            </span>
          </div>

          <div className="grid grid-cols-3 gap-2 text-center bg-slate-50 p-3 rounded-2xl">
            <div>
              <div className="text-lg font-bold text-indigo-600">{r.marksObtained}/{r.totalMarks}</div>
              <div className="text-[11px] text-slate-500">Score</div>
            </div>
            <div>
              <div className="text-lg font-bold text-slate-900">{r.percentage}%</div>
              <div className="text-[11px] text-slate-500">Percentage</div>
            </div>
            <div>
              <div className="text-lg font-bold text-emerald-600">{r.correctCount}</div>
              <div className="text-[11px] text-slate-500">Correct</div>
            </div>
          </div>
        </div>

        <div className="space-y-2.5">
          {(detail.breakdown || []).map((b: any, i: number) => (
            <div key={b.questionId} className="bg-white p-4 rounded-2xl border border-slate-200 space-y-2 text-xs">
              <div className="flex justify-between font-bold text-slate-800">
                <span>Q{i + 1} ({b.questionType})</span>
                <span className="text-indigo-600">{b.marksObtained} / {b.maxMarks} marks</span>
              </div>
              <div className="text-slate-700">{b.statement}</div>

              {b.questionType === 'MCQ' ? (
                <div className="space-y-1">
                  <div className="flex items-center gap-1.5">
                    {b.isCorrect ? <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" /> : <XCircle className="w-3.5 h-3.5 text-red-600" />}
                    <span>Your answer: <strong>{b.selectedLabel || 'Unanswered'}</strong></span>
                  </div>
                  {b.explanation && <div className="p-2 rounded-xl bg-emerald-50 text-emerald-800">Explanation: {b.explanation}</div>}
                </div>
              ) : (
                <div className="space-y-1.5">
                  <div className="p-2 rounded-xl bg-slate-50"><strong>Your Answer:</strong> {b.writtenAnswer || '(Unanswered)'}</div>
                  {b.feedback && <div className="p-2 rounded-xl bg-indigo-50 text-indigo-800"><strong>Evaluator Feedback:</strong> {b.feedback}</div>}
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="p-4 space-y-3">
      <h2 className="text-base font-bold text-slate-900">My Assessment Results</h2>
      {results.length === 0 ? (
        <div className="bg-white p-8 rounded-3xl border text-center text-sm text-slate-400">
          <Award className="w-8 h-8 mx-auto mb-2 opacity-40" />
          No assessment results yet.
        </div>
      ) : (
        results.map((r) => (
          <div key={r.id} onClick={() => openDetail(r.attemptId)} className="bg-white p-4 rounded-2xl border border-slate-200 flex items-center justify-between cursor-pointer">
            <div>
              <div className="text-xs font-bold text-indigo-600">{r.assessment?.course?.code} • Attempt #{r.attempt?.attemptNumber}</div>
              <div className="font-bold text-sm text-slate-900 mt-0.5">{r.assessment?.title}</div>
              <div className="text-xs text-slate-500 mt-0.5">
                {r.isPublished ? `${r.marksObtained}/${r.totalMarks} marks` : 'Pending release'}
              </div>
            </div>
            {r.isPublished ? (
              <span className={`px-3 py-1 rounded-xl text-xs font-bold ${r.isPassed ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-700'}`}>
                {r.percentage}%
              </span>
            ) : (
              <span className="px-2.5 py-1 rounded-xl bg-amber-50 text-amber-700 text-xs font-medium">Pending</span>
            )}
          </div>
        ))
      )}
    </div>
  );
}
