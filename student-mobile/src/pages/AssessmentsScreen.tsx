import { useEffect, useState } from 'react';
import { Clock, Play, ChevronLeft, ChevronRight, CheckCircle, AlertCircle, Send } from 'lucide-react';
import { api } from '../lib/api';

export function AssessmentsScreen({ onSubmitted }: { onSubmitted: () => void }) {
  const [assessments, setAssessments] = useState<any[]>([]);
  const [detail, setDetail] = useState<any>(null);
  const [runner, setRunner] = useState<any>(null);
  const [currentIdx, setCurrentIdx] = useState(0);
  const [answers, setAnswers] = useState<Record<number, { selectedOptionId?: number; selectedLabel?: string; writtenAnswer?: string }>>({});
  const [remainingSecs, setRemainingSecs] = useState(0);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [error, setError] = useState('');

  async function loadAssessments() {
    const res = await api.get('/assessments/student/available');
    setAssessments(res.data);
  }

  useEffect(() => {
    loadAssessments();
  }, []);

  // Countdown timer
  useEffect(() => {
    if (!runner) return;
    const timer = setInterval(() => {
      setRemainingSecs((prev) => {
        if (prev <= 1) {
          clearInterval(timer);
          handleFinalSubmit();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [runner?.attempt?.id]);

  async function startAssessment(assessmentId: number) {
    setError('');
    try {
      const res = await api.post(`/assessments/${assessmentId}/start`);
      const data = res.data;
      const initAnswers: Record<number, any> = {};
      for (const r of data.savedResponses || []) {
        initAnswers[r.questionId] = {
          selectedOptionId: r.selectedOptionId,
          selectedLabel: r.selectedLabel,
          writtenAnswer: r.writtenAnswer || '',
        };
      }
      setAnswers(initAnswers);
      setRemainingSecs(data.attempt.remainingSeconds);
      setCurrentIdx(0);
      setRunner(data);
      setDetail(null);
    } catch (err: any) {
      setError(err.response?.data?.error || 'Cannot start assessment');
    }
  }

  async function saveAnswer(questionId: number, payload: { selectedOptionId?: number; selectedLabel?: string; writtenAnswer?: string }) {
    setAnswers((prev) => ({ ...prev, [questionId]: payload }));
    try {
      const res = await api.post(`/assessments/attempts/${runner.attempt.id}/save`, {
        questionId,
        ...payload,
      });
      if (res.data.remainingSeconds !== undefined) {
        setRemainingSecs(res.data.remainingSeconds);
      }
    } catch (err: any) {
      if (err.response?.data?.autoSubmitted) {
        setRunner(null);
        loadAssessments();
        onSubmitted();
      }
    }
  }

  async function handleFinalSubmit() {
    if (!runner) return;
    try {
      await api.post(`/assessments/attempts/${runner.attempt.id}/submit`);
      setConfirmOpen(false);
      setRunner(null);
      loadAssessments();
      onSubmitted();
    } catch (err: any) {
      setError(err.response?.data?.error || 'Submit failed');
    }
  }

  const formatTime = (s: number) => {
    const m = Math.floor(s / 60);
    const sec = s % 60;
    return `${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
  };

  // Assessment Runner UI
  if (runner) {
    const questions = runner.questions || [];
    const q = questions[currentIdx];
    const settings = runner.assessment.settings || {};
    const ans = answers[q?.questionId] || {};

    return (
      <div className="p-4 space-y-4">
        {/* Top Timer Bar */}
        <div className="bg-slate-900 text-white p-3.5 rounded-2xl flex items-center justify-between sticky top-2 z-20 shadow-md">
          <div className="min-w-0">
            <div className="text-xs font-bold truncate">{runner.assessment.title}</div>
            <div className="text-[11px] text-slate-300">
              Question {currentIdx + 1} of {questions.length}
            </div>
          </div>
          <div className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-mono font-bold ${remainingSecs < 60 ? 'bg-red-600' : 'bg-indigo-600'}`}>
            <Clock className="w-3.5 h-3.5" /> {formatTime(remainingSecs)}
          </div>
        </div>

        {/* Question Palette */}
        {settings.allowNavigation !== false && (
          <div className="bg-white p-3 rounded-2xl border border-slate-200">
            <div className="text-[11px] font-semibold text-slate-500 mb-2">Question Palette</div>
            <div className="flex flex-wrap gap-1.5">
              {questions.map((item: any, idx: number) => {
                const a = answers[item.questionId];
                const isAnswered = Boolean(a?.selectedOptionId || (a?.writtenAnswer && a.writtenAnswer.trim()));
                return (
                  <button
                    key={item.questionId}
                    disabled={!settings.allowRevisit && idx < currentIdx}
                    onClick={() => setCurrentIdx(idx)}
                    className={`w-8 h-8 rounded-lg text-xs font-bold transition ${
                      idx === currentIdx
                        ? 'bg-indigo-600 text-white ring-2 ring-indigo-300'
                        : isAnswered
                        ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                        : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    {idx + 1}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Current Question */}
        {q && (
          <div className="bg-white p-4 rounded-2xl border border-slate-200 space-y-4">
            <div className="flex items-center justify-between text-xs">
              <span className="px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 font-semibold">{q.questionType}</span>
              <span className="font-semibold text-slate-600">{q.marks} Marks</span>
            </div>

            <div className="text-sm font-medium text-slate-900 leading-relaxed">{q.statement}</div>

            {q.questionType === 'MCQ' ? (
              <div className="space-y-2.5">
                {q.options.map((opt: any) => {
                  const selected = ans.selectedOptionId === opt.id;
                  return (
                    <button
                      key={opt.id}
                      onClick={() => saveAnswer(q.questionId, { selectedOptionId: opt.id, selectedLabel: opt.label })}
                      className={`w-full text-left p-3.5 rounded-2xl border text-sm flex items-start gap-3 transition ${
                        selected
                          ? 'bg-indigo-50 border-indigo-500 text-indigo-900 font-medium'
                          : 'bg-white border-slate-200 text-slate-700'
                      }`}
                    >
                      <span className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold shrink-0 ${selected ? 'bg-indigo-600 text-white' : 'bg-slate-100 text-slate-600'}`}>
                        {opt.label}
                      </span>
                      <span>{opt.text}</span>
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="space-y-2">
                <label className="text-xs font-medium text-slate-600">Your Written Answer (Auto-saved)</label>
                <textarea
                  rows={6}
                  value={ans.writtenAnswer || ''}
                  onChange={(e) => setAnswers((prev) => ({ ...prev, [q.questionId]: { writtenAnswer: e.target.value } }))}
                  onBlur={(e) => saveAnswer(q.questionId, { writtenAnswer: e.target.value })}
                  className="w-full p-3 rounded-2xl border border-slate-300 text-sm focus:ring-2 focus:ring-indigo-500"
                  placeholder="Write your detailed answer here..."
                />
                <button
                  type="button"
                  onClick={() => saveAnswer(q.questionId, { writtenAnswer: ans.writtenAnswer || '' })}
                  className="text-xs font-medium text-indigo-600"
                >
                  Save Answer Now
                </button>
              </div>
            )}
          </div>
        )}

        {/* Controls */}
        <div className="flex items-center justify-between gap-2">
          <button
            disabled={currentIdx === 0 || settings.allowRevisit === false}
            onClick={() => setCurrentIdx((i) => i - 1)}
            className="px-4 py-2.5 rounded-xl border border-slate-200 bg-white text-sm font-medium disabled:opacity-40 inline-flex items-center gap-1"
          >
            <ChevronLeft className="w-4 h-4" /> Prev
          </button>

          {currentIdx < questions.length - 1 ? (
            <button
              onClick={() => setCurrentIdx((i) => i + 1)}
              className="px-5 py-2.5 rounded-xl bg-indigo-600 text-white text-sm font-medium inline-flex items-center gap-1"
            >
              Next <ChevronRight className="w-4 h-4" />
            </button>
          ) : (
            <button
              onClick={() => setConfirmOpen(true)}
              className="px-5 py-2.5 rounded-xl bg-emerald-600 text-white text-sm font-semibold inline-flex items-center gap-1.5"
            >
              <Send className="w-4 h-4" /> Submit Exam
            </button>
          )}
        </div>

        {/* Submit Confirmation Modal */}
        {confirmOpen && (
          <div className="fixed inset-0 bg-slate-900/60 z-50 flex items-center justify-center p-4">
            <div className="bg-white rounded-3xl p-6 max-w-sm w-full space-y-4">
              <h3 className="text-base font-bold text-slate-900">Submit Assessment?</h3>
              <p className="text-xs text-slate-600">
                You have answered {Object.values(answers).filter((a) => a.selectedOptionId || a.writtenAnswer?.trim()).length} of {questions.length} questions. Once submitted, answers cannot be modified.
              </p>
              <div className="flex gap-2 justify-end">
                <button onClick={() => setConfirmOpen(false)} className="px-4 py-2 rounded-xl border text-xs font-medium">Review</button>
                <button onClick={handleFinalSubmit} className="px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-semibold">Confirm Submit</button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // Assessment Details Screen
  if (detail) {
    const usedAttempts = detail.attempts?.length || 0;
    const maxAttempts = detail.settings?.allowMultipleAttempts ? detail.maxAttempts : 1;
    const canStart = usedAttempts < maxAttempts || detail.attempts?.some((a: any) => a.status === 'IN_PROGRESS');

    return (
      <div className="p-4 space-y-4">
        <button onClick={() => { setDetail(null); setError(''); }} className="text-xs font-semibold text-indigo-600">
          ← Back to Assessments
        </button>

        {error && <div className="p-3 rounded-xl bg-red-50 text-red-700 text-xs flex items-center gap-2"><AlertCircle className="w-4 h-4" /> {error}</div>}

        <div className="bg-white p-5 rounded-3xl border border-slate-200 space-y-4">
          <div>
            <span className="px-2.5 py-0.5 rounded-full bg-indigo-50 text-indigo-700 text-xs font-semibold">{detail.course?.code} • {detail.assessmentType}</span>
            <h2 className="text-lg font-bold text-slate-900 mt-2">{detail.title}</h2>
            {detail.description && <p className="text-xs text-slate-500 mt-1">{detail.description}</p>}
          </div>

          <div className="grid grid-cols-2 gap-3 text-xs bg-slate-50 p-3.5 rounded-2xl">
            <div><span className="text-slate-500">Questions:</span> <strong>{detail._count?.questions ?? 0}</strong></div>
            <div><span className="text-slate-500">Total Marks:</span> <strong>{detail.totalMarks}</strong></div>
            <div><span className="text-slate-500">Duration:</span> <strong>{detail.durationMins} mins</strong></div>
            <div><span className="text-slate-500">Attempts:</span> <strong>{usedAttempts} / {maxAttempts}</strong></div>
          </div>

          {detail.instructions && (
            <div className="text-xs text-slate-600 bg-amber-50/70 border border-amber-200 p-3 rounded-2xl">
              <strong className="block text-amber-800 mb-1">Instructions:</strong>
              {detail.instructions}
            </div>
          )}

          <button
            disabled={!canStart}
            onClick={() => startAssessment(detail.id)}
            className="w-full py-3 rounded-2xl bg-indigo-600 text-white font-semibold text-sm flex items-center justify-center gap-2 disabled:opacity-50"
          >
            <Play className="w-4 h-4" /> {canStart ? 'Start Assessment' : 'Maximum Attempts Reached'}
          </button>
        </div>
      </div>
    );
  }

  // Assessment List
  return (
    <div className="p-4 space-y-3">
      <h2 className="text-base font-bold text-slate-900">Assessments</h2>
      {assessments.length === 0 ? (
        <div className="bg-white p-8 rounded-3xl border text-center text-sm text-slate-400">No published assessments available.</div>
      ) : (
        assessments.map((a) => {
          const completed = a.attempts?.some((at: any) => ['SUBMITTED', 'AUTO_SUBMITTED', 'EVALUATED'].includes(at.status));
          return (
            <div key={a.id} onClick={() => setDetail(a)} className="bg-white p-4 rounded-2xl border border-slate-200 flex items-center justify-between cursor-pointer">
              <div>
                <div className="text-xs font-bold text-indigo-600">{a.course?.code} • {a.assessmentType}</div>
                <div className="font-bold text-sm text-slate-900 mt-0.5">{a.title}</div>
                <div className="text-xs text-slate-500 mt-1">{a.durationMins} mins • {a.totalMarks} marks</div>
              </div>
              {completed ? (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-emerald-50 text-emerald-700 text-xs font-medium">
                  <CheckCircle className="w-3.5 h-3.5" /> Attempted
                </span>
              ) : (
                <span className="px-3 py-1.5 rounded-xl bg-indigo-600 text-white text-xs font-medium">Open</span>
              )}
            </div>
          );
        })
      )}
    </div>
  );
}
