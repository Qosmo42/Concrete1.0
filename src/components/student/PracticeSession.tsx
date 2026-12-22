import React, { useEffect, useState } from 'react';
import { ArrowRight, CheckCircle2, RotateCcw, Sparkles, X, XCircle } from 'lucide-react';
import { DIFFICULTY_LABELS } from '../../constants/assets';
import { Question } from '../../types';
import { MascotAvatar } from '../common/MascotAvatar';

interface PracticeResult {
  questionId: string;
  topic: string;
  isCorrect: boolean;
}

interface PracticeSessionProps {
  title: string;
  subtitle: string;
  questions: Question[];
  xpReward: number;
  isReviewMode?: boolean;
  onExit: () => void;
  onComplete: (results: PracticeResult[]) => void;
}

const LETTERS = ['A', 'B', 'C', 'D'];

export function PracticeSession({
  title,
  subtitle,
  questions,
  xpReward,
  isReviewMode = false,
  onExit,
  onComplete,
}: PracticeSessionProps) {
  const [index, setIndex] = useState(0);
  const [selected, setSelected] = useState<number | null>(null);
  const [checked, setChecked] = useState(false);
  const [results, setResults] = useState<PracticeResult[]>([]);
  const [finished, setFinished] = useState(false);

  const current = questions[index];
  const progressPercent = finished
    ? 100
    : Math.round(((index + (checked ? 1 : 0)) / Math.max(1, questions.length)) * 100);

  const handleCheck = () => {
    if (!current || selected === null || checked) return;
    const isCorrect = selected === current.correctIndex;
    setChecked(true);
    setResults((prev) => [...prev, { questionId: current.id, topic: current.topic, isCorrect }]);
  };

  const handleNext = () => {
    if (index + 1 >= questions.length) {
      setFinished(true);
      onComplete(results);
    } else {
      setIndex((i) => i + 1);
      setSelected(null);
      setChecked(false);
    }
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (finished || !current) return;
      if (!checked) {
        const keyMap: Record<string, number> = { '1': 0, '2': 1, '3': 2, '4': 3, a: 0, b: 1, c: 2, d: 3 };
        const mapped = keyMap[e.key.toLowerCase()];
        if (typeof mapped === 'number') setSelected(mapped);
      }
      if (e.key === 'Enter') {
        if (!checked && selected !== null) handleCheck();
        else if (checked) handleNext();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  if (questions.length === 0) {
    return (
      <div className="max-w-2xl mx-auto p-6 text-center bg-white border border-border-hairline rounded-2xl">
        <MascotAvatar mood="happy" size="lg" className="mx-auto mb-4" />
        <h2 className="text-xl font-bold text-navy-900 mb-2">Không có câu hỏi nào cần ôn lại</h2>
        <p className="text-sm text-navy-600 mb-6">Bạn đang làm rất tốt! Hãy chọn chặng tiếp theo trên lộ trình.</p>
        <button
          type="button"
          onClick={onExit}
          className="btn-tactile-primary px-5 py-2.5 rounded-lg text-sm font-semibold cursor-pointer"
        >
          Quay lại lộ trình
        </button>
      </div>
    );
  }

  if (finished) {
    const correctCount = results.filter((r) => r.isCorrect).length;
    const accuracy = Math.round((correctCount / questions.length) * 100);
    const earnedXp = isReviewMode ? correctCount * 10 : correctCount * 10 + (accuracy >= 60 ? xpReward : 15);

    return (
      <div className="max-w-2xl mx-auto py-8 px-4">
        <div className="bg-white border border-border-hairline rounded-2xl p-6 sm:p-10 text-center animate-pop-in">
          <MascotAvatar mood={accuracy >= 60 ? 'celebrate' : 'thinking'} size="lg" className="mx-auto mb-4" />
          <p className="text-sm font-medium text-brand-600 mb-1">{title}</p>
          <h2 className="text-2xl sm:text-3xl font-extrabold text-navy-900 mb-2">
            {accuracy === 100
              ? 'Xuất sắc! Hoàn thành tuyệt đối'
              : accuracy >= 60
                ? 'Hoàn thành chặng ôn tập!'
                : 'Cố lên! Thử ôn lại nhé'}
          </h2>
          <p className="text-sm text-navy-600 mb-6">
            Tiến độ học tập và điểm XP đã được lưu tự động vào tài khoản của bạn.
          </p>

          <div className="grid grid-cols-3 gap-3 max-w-md mx-auto mb-8">
            <div className="bg-surface-subtle rounded-xl p-3.5 border border-border-hairline">
              <div className="text-xs text-navy-600 mb-1">Số câu đúng</div>
              <div className="text-xl font-extrabold text-navy-900 tabular-nums">
                {correctCount}/{questions.length}
              </div>
            </div>
            <div className="bg-brand-50 rounded-xl p-3.5 border border-brand-100">
              <div className="text-xs text-brand-700 mb-1">Độ chính xác</div>
              <div className="text-xl font-extrabold text-brand-700 tabular-nums">{accuracy}%</div>
            </div>
            <div className="bg-amber-50 rounded-xl p-3.5 border border-amber-200">
              <div className="text-xs text-amber-800 mb-1">XP nhận được</div>
              <div className="text-xl font-extrabold text-amber-800 tabular-nums">+{earnedXp}</div>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row gap-3 justify-center">
            <button
              type="button"
              onClick={onExit}
              className="btn-tactile-primary px-6 py-3 rounded-xl text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <Sparkles className="w-4 h-4" />
              Quay lại lộ trình
            </button>
            <button
              type="button"
              onClick={() => {
                setIndex(0);
                setSelected(null);
                setChecked(false);
                setResults([]);
                setFinished(false);
              }}
              className="btn-tactile-outline px-6 py-3 rounded-xl text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              Làm lại chặng này
            </button>
          </div>
        </div>
      </div>
    );
  }

  const isCorrectNow = checked && selected === current.correctIndex;

  return (
    <div className="min-h-[calc(100vh-64px)] flex flex-col justify-between bg-canvas">
      {/* Top Progress Header */}
      <div className="max-w-3xl w-full mx-auto px-4 pt-6 pb-2 flex items-center gap-4">
        <button
          type="button"
          onClick={onExit}
          aria-label="Thoát chế độ ôn tập"
          className="p-2 rounded-lg text-navy-600 hover:bg-surface-subtle transition-colors cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>
        <div className="flex-1">
          <div className="flex items-center justify-between text-xs text-navy-600 mb-1.5">
            <span className="font-semibold truncate">{title}</span>
            <span className="tabular-nums shrink-0 ml-2">
              Câu {index + 1}/{questions.length}
            </span>
          </div>
          <div className="h-3 rounded-full bg-border-hairline overflow-hidden">
            <div
              className="h-full bg-brand-500 rounded-full transition-transform duration-300 origin-left"
              style={{ width: `${progressPercent}%` }}
            />
          </div>
        </div>
      </div>

      {/* Main Question Body */}
      <div className="max-w-3xl w-full mx-auto px-4 py-6 flex-1">
        <div className="mb-3 flex flex-wrap items-center gap-2 text-xs text-navy-600">
          <span className="font-medium">{current.topic}</span>
          <span aria-hidden="true">·</span>
          <span>{DIFFICULTY_LABELS[current.difficulty] || 'Nhận biết'}</span>
          {isReviewMode && (
            <>
              <span aria-hidden="true">·</span>
              <span className="text-amber-700 font-semibold">Ôn lại câu sai</span>
            </>
          )}
        </div>

        <h1 className="text-xl sm:text-2xl font-bold text-navy-900 leading-snug mb-5">
          {current.prompt}
        </h1>

        {current.codeSnippet && (
          <pre className="mb-6 bg-navy-900 text-emerald-100 rounded-xl p-4 overflow-x-auto text-sm font-mono leading-relaxed border border-navy-800">
            <code>{current.codeSnippet}</code>
          </pre>
        )}

        <div className="space-y-3" role="radiogroup" aria-label="Chọn đáp án đúng">
          {current.options.map((opt, i) => {
            const isSelected = selected === i;
            const isRightOption = i === current.correctIndex;

            let classes = 'bg-white border-border-hairline hover:border-navy-400 text-navy-900';
            if (checked) {
              if (isRightOption) {
                classes = 'bg-emerald-50 border-emerald-600 text-emerald-950';
              } else if (isSelected && !isRightOption) {
                classes = 'bg-red-50 border-red-500 text-red-950';
              } else {
                classes = 'bg-white border-border-hairline text-navy-400 opacity-75';
              }
            } else if (isSelected) {
              classes = 'bg-brand-50 border-brand-600 text-navy-900 ring-1 ring-brand-500';
            }

            return (
              <button
                key={i}
                type="button"
                role="radio"
                aria-checked={isSelected}
                disabled={checked}
                onClick={() => setSelected(i)}
                className={`w-full text-left rounded-xl border-2 p-4 flex items-start gap-3.5 transition-colors min-h-[56px] cursor-pointer disabled:cursor-default ${classes}`}
              >
                <span
                  className={`w-7 h-7 rounded-lg font-mono text-xs font-bold flex items-center justify-center shrink-0 mt-0.5 ${
                    checked && isRightOption
                      ? 'bg-emerald-600 text-white'
                      : checked && isSelected && !isRightOption
                        ? 'bg-red-500 text-white'
                        : isSelected
                          ? 'bg-brand-600 text-white'
                          : 'bg-surface-subtle text-navy-600'
                  }`}
                >
                  {LETTERS[i]}
                </span>
                <span className="text-sm sm:text-base font-medium leading-snug flex-1">{opt}</span>
                {checked && isRightOption && (
                  <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
                )}
                {checked && isSelected && !isRightOption && (
                  <XCircle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
                )}
              </button>
            );
          })}
        </div>
        <p className="mt-4 text-xs text-navy-400">{subtitle} · Mẹo: Nhấn phím 1–4 hoặc A–D để chọn nhanh, Enter để kiểm tra.</p>
      </div>

      {/* Bottom Sticky Action / Feedback Bar */}
      <div
        className={`border-t transition-colors sticky bottom-0 z-20 ${
          checked
            ? isCorrectNow
              ? 'bg-emerald-50 border-emerald-200'
              : 'bg-red-50 border-red-200'
            : 'bg-white border-border-hairline'
        }`}
      >
        <div className="max-w-3xl mx-auto px-4 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          {checked ? (
            <div className="flex items-start gap-3 animate-feedback-slide flex-1">
              <MascotAvatar mood={isCorrectNow ? 'celebrate' : 'thinking'} size="sm" />
              <div className="min-w-0">
                <div
                  className={`font-bold text-base flex items-center gap-1.5 ${
                    isCorrectNow ? 'text-emerald-800' : 'text-red-800'
                  }`}
                >
                  {isCorrectNow ? (
                    <>
                      <CheckCircle2 className="w-5 h-5 shrink-0" />
                      Chính xác! +10 XP
                    </>
                  ) : (
                    <>
                      <XCircle className="w-5 h-5 shrink-0" />
                      Chưa đúng. Đáp án đúng là {LETTERS[current.correctIndex]}
                    </>
                  )}
                </div>
                <p className={`text-sm mt-1 leading-relaxed ${isCorrectNow ? 'text-emerald-900' : 'text-red-900'}`}>
                  {current.explanation}
                </p>
              </div>
            </div>
          ) : (
            <div className="text-sm text-navy-600 hidden sm:block">
              Chọn một đáp án A, B, C hoặc D để kiểm tra kết quả ngay.
            </div>
          )}

          <div className="flex justify-end shrink-0">
            {!checked ? (
              <button
                type="button"
                disabled={selected === null}
                onClick={handleCheck}
                className="btn-tactile-primary w-full sm:w-auto px-7 py-3 rounded-xl text-sm font-bold disabled:opacity-40 cursor-pointer"
              >
                Kiểm tra
              </button>
            ) : (
              <button
                type="button"
                onClick={handleNext}
                className={`w-full sm:w-auto px-7 py-3 rounded-xl text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer text-white ${
                  isCorrectNow
                    ? 'bg-emerald-600 hover:bg-emerald-700 border-b-[3px] border-emerald-800'
                    : 'bg-red-600 hover:bg-red-700 border-b-[3px] border-red-800'
                }`}
              >
                {index + 1 >= questions.length ? 'Xem tổng kết' : 'Câu tiếp theo'}
                <ArrowRight className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
