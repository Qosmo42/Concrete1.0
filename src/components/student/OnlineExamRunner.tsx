import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Clock,
  Flag,
  Lock,
  Save,
  Send,
  XCircle,
} from 'lucide-react';
import { api, ApiError } from '../../services/api';
import { ExamAttempt } from '../../types';
import { formatDurationClock } from '../../utils/examLogic';
import { useToast } from '../common/Toast';
import { MascotAvatar } from '../common/MascotAvatar';

interface OnlineExamRunnerProps {
  initialAttempt: ExamAttempt;
  serverOffsetMs: number;
  resumed: boolean;
  onFinished: (attempt: ExamAttempt) => void;
  onExit: () => void;
}

const LETTERS = ['A', 'B', 'C', 'D'];

export function OnlineExamRunner({
  initialAttempt,
  serverOffsetMs,
  resumed,
  onFinished,
  onExit,
}: OnlineExamRunnerProps) {
  const { showToast } = useToast();
  const [attempt, setAttempt] = useState<ExamAttempt>(initialAttempt);
  const [currentIdx, setCurrentIdx] = useState(0);
  const [answers, setAnswers] = useState<Record<string, number>>(initialAttempt.answers || {});
  const [flaggedIds, setFlaggedIds] = useState<string[]>(initialAttempt.flaggedIds || []);
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [lastSavedAt, setLastSavedAt] = useState<string>('');
  const [remainingSeconds, setRemainingSeconds] = useState<number>(() => {
    const endMs = Date.parse(initialAttempt.expiresAt);
    const serverNow = Date.now() + serverOffsetMs;
    return Math.max(0, Math.floor((endMs - serverNow) / 1000));
  });
  const [submitting, setSubmitting] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);

  const submittedRef = useRef(initialAttempt.status !== 'in_progress');
  const answersRef = useRef(answers);
  const flagsRef = useRef(flaggedIds);
  answersRef.current = answers;
  flagsRef.current = flaggedIds;

  useEffect(() => {
    if (resumed && initialAttempt.status === 'in_progress') {
      showToast('Đã khôi phục bài thi đang làm cùng các đáp án đã lưu tự động.', 'info');
    }
  }, [resumed, initialAttempt.status, showToast]);

  const performSubmit = useCallback(
    async (isAuto: boolean) => {
      if (submittedRef.current) return;
      submittedRef.current = true;
      setSubmitting(true);
      setConfirmOpen(false);
      try {
        const res = await api.submitExam({
          attemptId: attempt.id,
          answers: answersRef.current,
          flaggedIds: flagsRef.current,
          isAutoSubmit: isAuto,
        });
        setAttempt(res.attempt);
        onFinished(res.attempt);
        showToast(isAuto ? 'Hết giờ! Hệ thống đã tự động nộp bài của bạn.' : 'Nộp bài thành công!', 'success');
      } catch (err) {
        if (err instanceof ApiError && err.code === 'ALREADY_SUBMITTED') {
          showToast('Bài thi này đã được nộp trước đó.', 'info');
          const latest = await api.getAttempt(attempt.id).catch(() => null);
          if (latest) {
            setAttempt(latest.attempt);
            onFinished(latest.attempt);
          }
        } else {
          submittedRef.current = false;
          showToast(err instanceof Error ? err.message : 'Không thể nộp bài. Vui lòng thử lại.', 'error');
        }
      } finally {
        setSubmitting(false);
      }
    },
    [attempt.id, onFinished, showToast],
  );

  // Authoritative server countdown
  useEffect(() => {
    if (attempt.status !== 'in_progress') return;
    const endMs = Date.parse(attempt.expiresAt);
    const tick = () => {
      const serverNow = Date.now() + serverOffsetMs;
      const secs = Math.max(0, Math.floor((endMs - serverNow) / 1000));
      setRemainingSeconds(secs);
      if (secs <= 0 && !submittedRef.current) {
        performSubmit(true);
      }
    };
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [attempt.expiresAt, attempt.status, serverOffsetMs, performSubmit]);

  // Debounced autosave to server
  const saveTimerRef = useRef<number | null>(null);
  const triggerAutosave = useCallback(
    (nextAnswers: Record<string, number>, nextFlags: string[]) => {
      if (submittedRef.current || attempt.status !== 'in_progress') return;
      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
      setSaveState('saving');
      saveTimerRef.current = window.setTimeout(async () => {
        try {
          const res = await api.autosaveExam({
            attemptId: attempt.id,
            answers: nextAnswers,
            flaggedIds: nextFlags,
          });
          if (res.expired && !submittedRef.current) {
            performSubmit(true);
            return;
          }
          setSaveState('saved');
          setLastSavedAt(new Date(res.savedAt).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', second: '2-digit' }));
        } catch {
          setSaveState('error');
        }
      }, 450);
    },
    [attempt.id, attempt.status, performSubmit],
  );

  useEffect(() => {
    return () => {
      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    };
  }, []);

  const handleSelectOption = (questionId: string, optionIdx: number) => {
    if (attempt.status !== 'in_progress') return;
    const next = { ...answers, [questionId]: optionIdx };
    setAnswers(next);
    triggerAutosave(next, flaggedIds);
  };

  const toggleFlag = (questionId: string) => {
    if (attempt.status !== 'in_progress') return;
    const nextFlags = flaggedIds.includes(questionId)
      ? flaggedIds.filter((id) => id !== questionId)
      : [...flaggedIds, questionId];
    setFlaggedIds(nextFlags);
    triggerAutosave(answers, nextFlags);
  };

  // ---- Result View after Submission ----
  if (attempt.status === 'submitted') {
    const mode = attempt.showResultMode || 'score_and_review';
    const pct = attempt.totalQuestions > 0 ? Math.round((attempt.correctCount / attempt.totalQuestions) * 100) : 0;

    return (
      <div className="max-w-4xl mx-auto px-4 py-8">
        <div className="bg-white border border-border-hairline rounded-2xl p-6 sm:p-8 animate-pop-in">
          <div className="flex flex-col sm:flex-row items-center gap-5 border-b border-border-hairline pb-6 mb-6">
            <MascotAvatar mood={mode === 'hidden' ? 'happy' : pct >= 60 ? 'celebrate' : 'thinking'} size="lg" />
            <div className="text-center sm:text-left flex-1">
              <p className="text-xs font-mono text-navy-600 mb-1">
                Phòng {attempt.roomCode} · Lần thi #{attempt.attemptNumber}
              </p>
              <h1 className="text-2xl font-extrabold text-navy-900">{attempt.examTitle}</h1>
              <p className="text-sm text-navy-600 mt-1">
                Bài thi đã được ghi nhận và khóa chống chỉnh sửa trên máy chủ.
              </p>
            </div>
            <button
              type="button"
              onClick={onExit}
              className="btn-tactile-primary px-5 py-2.5 rounded-lg text-sm font-semibold whitespace-nowrap shrink-0 cursor-pointer"
            >
              Về phòng thi
            </button>
          </div>

          {mode === 'hidden' ? (
            <div className="bg-surface-subtle border border-border-hairline rounded-xl p-6 text-center space-y-2">
              <Lock className="w-8 h-8 text-navy-600 mx-auto" />
              <h2 className="text-lg font-bold text-navy-900">Điểm số đang được giáo viên ẩn</h2>
              <p className="text-sm text-navy-600">
                Bài làm của bạn đã nộp thành công lúc{' '}
                {attempt.submittedAt ? new Date(attempt.submittedAt).toLocaleString('vi-VN') : 'vừa xong'}.
                Giáo viên sẽ công bố điểm sau khi kết thúc đợt thi.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-8">
              <div className="bg-brand-50 border border-brand-100 rounded-xl p-4">
                <div className="text-xs text-brand-700 mb-1">Điểm số</div>
                <div className="text-2xl font-extrabold text-brand-700 tabular-nums">{attempt.score}/10</div>
              </div>
              <div className="bg-surface-subtle border border-border-hairline rounded-xl p-4">
                <div className="text-xs text-navy-600 mb-1">Câu đúng</div>
                <div className="text-2xl font-extrabold text-navy-900 tabular-nums">
                  {attempt.correctCount}/{attempt.totalQuestions}
                </div>
              </div>
              <div className="bg-surface-subtle border border-border-hairline rounded-xl p-4">
                <div className="text-xs text-navy-600 mb-1">Tỷ lệ đúng</div>
                <div className="text-2xl font-extrabold text-navy-900 tabular-nums">{pct}%</div>
              </div>
              <div className="bg-surface-subtle border border-border-hairline rounded-xl p-4">
                <div className="text-xs text-navy-600 mb-1">Thời gian làm</div>
                <div className="text-2xl font-extrabold text-navy-900 tabular-nums font-mono">
                  {formatDurationClock(attempt.timeSpentSeconds)}
                </div>
              </div>
            </div>
          )}

          {mode === 'score_and_review' && Array.isArray(attempt.review) && attempt.review.length > 0 && (
            <div className="space-y-4">
              <h2 className="text-lg font-bold text-navy-900">Chi tiết bài làm &amp; giải thích</h2>
              {attempt.review.map((rev, idx) => (
                <div
                  key={rev.questionId}
                  className={`rounded-xl border p-4 sm:p-5 ${
                    rev.isCorrect ? 'border-emerald-200 bg-emerald-50/40' : 'border-red-200 bg-red-50/40'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3 mb-2">
                    <div className="text-sm font-bold text-navy-900">
                      Câu {idx + 1}. {rev.prompt}
                    </div>
                    <span
                      className={`text-xs font-semibold shrink-0 inline-flex items-center gap-1 ${
                        rev.isCorrect ? 'text-emerald-700' : 'text-red-700'
                      }`}
                    >
                      {rev.isCorrect ? <CheckCircle2 className="w-4 h-4" /> : <XCircle className="w-4 h-4" />}
                      {rev.isCorrect ? 'Đúng' : 'Sai'}
                    </span>
                  </div>
                  {rev.codeSnippet && (
                    <pre className="mb-3 bg-navy-900 text-emerald-100 p-3 rounded-lg text-xs font-mono overflow-x-auto">
                      <code>{rev.codeSnippet}</code>
                    </pre>
                  )}
                  <div className="text-xs text-navy-600 space-y-1">
                    <div>
                      Bạn chọn:{' '}
                      <strong className={rev.isCorrect ? 'text-emerald-800' : 'text-red-800'}>
                        {rev.selectedIndex >= 0
                          ? `${LETTERS[rev.selectedIndex]}. ${rev.options[rev.selectedIndex]}`
                          : 'Chưa trả lời'}
                      </strong>
                    </div>
                    {!rev.isCorrect && (
                      <div>
                        Đáp án đúng:{' '}
                        <strong className="text-emerald-800">
                          {LETTERS[rev.correctIndex]}. {rev.options[rev.correctIndex]}
                        </strong>
                      </div>
                    )}
                    <p className="pt-1.5 text-navy-800 leading-relaxed">
                      <strong>Giải thích:</strong> {rev.explanation}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    );
  }

  // ---- Active Exam Runner ----
  const questions = attempt.questions || [];
  const currentQ = questions[currentIdx];
  const answeredCount = questions.filter((q) => typeof answers[q.id] === 'number' && answers[q.id] >= 0).length;
  const isUrgent = remainingSeconds <= 60;

  return (
    <div className="min-h-[calc(100vh-64px)] bg-canvas flex flex-col">
      {/* Sticky Exam Top Bar */}
      <div className="sticky top-0 z-20 bg-white border-b border-border-hairline">
        <div className="max-w-7xl mx-auto px-4 py-3 flex items-center justify-between gap-4">
          <div className="min-w-0">
            <div className="text-xs font-mono text-navy-600 truncate">
              Phòng {attempt.roomCode} · Lần {attempt.attemptNumber}
            </div>
            <div className="text-sm sm:text-base font-bold text-navy-900 truncate">{attempt.examTitle}</div>
          </div>

          <div className="flex items-center gap-2 sm:gap-4 shrink-0">
            <div className="hidden md:flex items-center gap-1.5 text-xs text-navy-600">
              <Save className="w-3.5 h-3.5" />
              {saveState === 'saving'
                ? 'Đang lưu...'
                : saveState === 'error'
                  ? 'Lỗi lưu tự động'
                  : lastSavedAt
                    ? `Đã lưu ${lastSavedAt}`
                    : 'Tự động lưu'}
            </div>

            <div
              className={`px-3 py-1.5 rounded-lg font-mono text-sm font-bold flex items-center gap-1.5 tabular-nums border ${
                isUrgent
                  ? 'bg-red-50 text-red-700 border-red-200'
                  : 'bg-navy-900 text-white border-navy-900'
              }`}
              aria-label="Thời gian còn lại"
            >
              <Clock className="w-4 h-4 shrink-0" />
              {formatDurationClock(remainingSeconds)}
            </div>

            <button
              type="button"
              onClick={() => setConfirmOpen(true)}
              disabled={submitting}
              className="btn-tactile-primary px-3.5 sm:px-5 py-2 rounded-lg text-sm font-semibold flex items-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-50"
            >
              <Send className="w-4 h-4" />
              Nộp bài
            </button>
          </div>
        </div>
      </div>

      {/* Main Split Grid */}
      <div className="max-w-7xl w-full mx-auto px-4 py-6 grid grid-cols-1 lg:grid-cols-12 gap-6 flex-1">
        {/* Question Card */}
        <div className="lg:col-span-8">
          {currentQ ? (
            <div className="bg-white border border-border-hairline rounded-2xl p-5 sm:p-8">
              <div className="flex items-center justify-between gap-3 mb-4">
                <div className="text-xs font-medium text-navy-600">
                  Câu {currentIdx + 1}/{questions.length} · {currentQ.topic}
                </div>
                <button
                  type="button"
                  onClick={() => toggleFlag(currentQ.id)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                    flaggedIds.includes(currentQ.id)
                      ? 'bg-amber-50 border-amber-400 text-amber-800'
                      : 'bg-white border-border-hairline text-navy-600 hover:text-navy-900'
                  }`}
                >
                  <Flag className="w-3.5 h-3.5" />
                  {flaggedIds.includes(currentQ.id) ? 'Đã đánh dấu' : 'Xem lại sau'}
                </button>
              </div>

              <h2 className="text-lg sm:text-xl font-bold text-navy-900 leading-snug mb-5">
                {currentQ.prompt}
              </h2>

              {currentQ.codeSnippet && (
                <pre className="mb-5 bg-navy-900 text-emerald-100 rounded-xl p-4 overflow-x-auto text-sm font-mono leading-relaxed">
                  <code>{currentQ.codeSnippet}</code>
                </pre>
              )}

              <div className="space-y-3" role="radiogroup" aria-label={`Đáp án câu ${currentIdx + 1}`}>
                {currentQ.options.map((opt, idx) => {
                  const chosen = answers[currentQ.id] === idx;
                  return (
                    <button
                      key={idx}
                      type="button"
                      role="radio"
                      aria-checked={chosen}
                      onClick={() => handleSelectOption(currentQ.id, idx)}
                      className={`w-full text-left p-4 rounded-xl border-2 flex items-start gap-3 transition-colors min-h-[54px] cursor-pointer ${
                        chosen
                          ? 'bg-brand-50 border-brand-600 text-navy-900'
                          : 'bg-white border-border-hairline hover:border-navy-400 text-navy-900'
                      }`}
                    >
                      <span
                        className={`w-7 h-7 rounded-lg font-mono text-xs font-bold flex items-center justify-center shrink-0 mt-0.5 ${
                          chosen ? 'bg-brand-600 text-white' : 'bg-surface-subtle text-navy-600'
                        }`}
                      >
                        {LETTERS[idx]}
                      </span>
                      <span className="text-sm sm:text-base font-medium leading-snug">{opt}</span>
                    </button>
                  );
                })}
              </div>

              <div className="mt-7 pt-5 border-t border-border-hairline flex items-center justify-between gap-3">
                <button
                  type="button"
                  disabled={currentIdx === 0}
                  onClick={() => setCurrentIdx((i) => Math.max(0, i - 1))}
                  className="btn-tactile-outline px-4 py-2 rounded-lg text-sm font-semibold inline-flex items-center gap-1.5 disabled:opacity-40 cursor-pointer"
                >
                  <ArrowLeft className="w-4 h-4" />
                  Câu trước
                </button>
                <button
                  type="button"
                  disabled={currentIdx >= questions.length - 1}
                  onClick={() => setCurrentIdx((i) => Math.min(questions.length - 1, i + 1))}
                  className="btn-tactile-navy px-4 py-2 rounded-lg text-sm font-semibold inline-flex items-center gap-1.5 disabled:opacity-40 cursor-pointer"
                >
                  Câu tiếp
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          ) : null}
        </div>

        {/* Question Palette Sidebar */}
        <aside className="lg:col-span-4 space-y-4">
          <div className="bg-white border border-border-hairline rounded-2xl p-5">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-sm font-bold text-navy-900">Danh sách câu hỏi</h3>
              <span className="text-xs font-mono text-navy-600 tabular-nums">
                {answeredCount}/{questions.length} đã làm
              </span>
            </div>

            <div className="grid grid-cols-5 gap-2">
              {questions.map((q, idx) => {
                const isDone = typeof answers[q.id] === 'number' && answers[q.id] >= 0;
                const isFlagged = flaggedIds.includes(q.id);
                const isCurrent = idx === currentIdx;

                let style = 'bg-surface-subtle text-navy-600 border-border-hairline';
                if (isFlagged) style = 'bg-amber-50 text-amber-800 border-amber-400';
                else if (isDone) style = 'bg-brand-50 text-brand-700 border-brand-500';
                if (isCurrent) style += ' ring-2 ring-navy-900';

                return (
                  <button
                    key={q.id}
                    type="button"
                    onClick={() => setCurrentIdx(idx)}
                    className={`h-10 rounded-lg border text-xs font-mono font-bold tabular-nums cursor-pointer ${style}`}
                    aria-label={`Chuyển tới câu ${idx + 1}${isFlagged ? ', đã đánh dấu' : isDone ? ', đã trả lời' : ', chưa trả lời'}`}
                  >
                    {idx + 1}
                  </button>
                );
              })}
            </div>

            <div className="mt-4 pt-3 border-t border-border-hairline flex flex-wrap gap-3 text-xs text-navy-600">
              <span>Xanh: Đã chọn</span>
              <span>·</span>
              <span>Vàng: Xem lại</span>
              <span>·</span>
              <span>Xám: Chưa làm</span>
            </div>

            <p className="mt-3 text-xs text-navy-400 flex items-start gap-1.5">
              <Lock className="w-3.5 h-3.5 shrink-0 mt-0.5" />
              Đáp án đúng được giữ bí mật trên máy chủ cho tới khi bạn nộp bài.
            </p>
          </div>
        </aside>
      </div>

      {/* Confirm Submit Dialog */}
      {confirmOpen && (
        <div
          className="fixed inset-0 z-50 bg-navy-900/60 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Xác nhận nộp bài"
        >
          <div className="bg-white rounded-2xl border border-border-hairline max-w-md w-full p-6 animate-pop-in">
            <div className="flex items-start gap-3 mb-4">
              <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-lg font-bold text-navy-900">Xác nhận nộp bài thi?</h3>
                <p className="text-sm text-navy-600 mt-1">
                  Bạn đã trả lời <strong className="tabular-nums">{answeredCount}/{questions.length}</strong> câu
                  {flaggedIds.length > 0 ? ` và đánh dấu ${flaggedIds.length} câu cần xem lại.` : '.'} Sau khi nộp bạn không thể sửa đáp án.
                </p>
              </div>
            </div>
            <div className="flex justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setConfirmOpen(false)}
                className="btn-tactile-outline px-4 py-2 rounded-lg text-sm font-semibold cursor-pointer"
              >
                Làm tiếp
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => performSubmit(false)}
                className="btn-tactile-primary px-5 py-2 rounded-lg text-sm font-semibold cursor-pointer disabled:opacity-50"
              >
                {submitting ? 'Đang chấm...' : 'Nộp bài ngay'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
