import { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Award,
  CheckCircle2,
  RotateCcw,
  XCircle,
} from 'lucide-react';
import { RichText } from '@/components/RichText';
import { CHAPTERS } from '@/content/chapters';
import { QUIZ_QUESTIONS } from '@/content/quiz';
import type { StudyProgress } from '@/lib/progress';

export interface QuizPageProps {
  initialChapterId?: string;
  progress: StudyProgress;
  onRecordQuizScore: (quizKey: string, correct: number, total: number) => void;
}

export function QuizPage({
  initialChapterId,
  progress,
  onRecordQuizScore,
}: QuizPageProps) {
  const [selectedChapter, setSelectedChapter] = useState<string>(
    initialChapterId ?? 'all',
  );
  const [currentIndex, setCurrentIndex] = useState(0);
  const [selectedChoice, setSelectedChoice] = useState<number | null>(null);
  const [correctCount, setCorrectCount] = useState(0);
  const [finished, setFinished] = useState(false);

  useEffect(() => {
    setSelectedChapter(initialChapterId ?? 'all');
    setCurrentIndex(0);
    setSelectedChoice(null);
    setCorrectCount(0);
    setFinished(false);
  }, [initialChapterId]);

  const questions = useMemo(() => {
    if (selectedChapter === 'all') return QUIZ_QUESTIONS;
    return QUIZ_QUESTIONS.filter((q) => q.chapterId === selectedChapter);
  }, [selectedChapter]);

  const resetSession = (nextChapter?: string) => {
    if (nextChapter !== undefined) {
      setSelectedChapter(nextChapter);
    }
    setCurrentIndex(0);
    setSelectedChoice(null);
    setCorrectCount(0);
    setFinished(false);
  };

  const currentQuestion = questions[currentIndex];
  const bestRecord = progress.quizScores[selectedChapter];

  const handleSelectChoice = (choiceIdx: number) => {
    if (selectedChoice !== null || !currentQuestion) return;
    setSelectedChoice(choiceIdx);
    if (choiceIdx === currentQuestion.correctIndex) {
      setCorrectCount((c) => c + 1);
    }
  };

  const handleNext = () => {
    if (currentIndex + 1 < questions.length) {
      setCurrentIndex((i) => i + 1);
      setSelectedChoice(null);
    } else {
      onRecordQuizScore(selectedChapter, correctCount, questions.length);
      setFinished(true);
    }
  };

  return (
    <div className="mx-auto w-full max-w-2xl space-y-5">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-text sm:text-2xl">
            内部構造・障害診断クイズ
          </h1>
          <p className="mt-0.5 text-xs text-text-muted sm:text-sm">
            MySQL と PostgreSQL の挙動差・実行計画の読み方をケース問題で確認します。
          </p>
        </div>
        {bestRecord && (
          <div className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface px-3 py-1.5 text-xs text-text-muted tabular-nums">
            <Award className="h-4 w-4 text-primary" aria-hidden="true" />
            <span>
              ベスト:{' '}
              <strong className="font-mono text-text">
                {bestRecord.bestCorrect} / {bestRecord.total}
              </strong>
            </span>
          </div>
        )}
      </header>

      <section aria-label="チャプター絞り込み" className="flex flex-wrap gap-1.5">
        <button
          type="button"
          aria-pressed={selectedChapter === 'all'}
          onClick={() => resetSession('all')}
          className={`rounded-full border px-3 py-1 text-xs font-semibold transition-colors ${
            selectedChapter === 'all'
              ? 'border-primary bg-primary text-primary-fg'
              : 'border-border bg-surface text-text-muted hover:border-primary hover:text-text'
          }`}
        >
          すべて ({QUIZ_QUESTIONS.length})
        </button>
        {CHAPTERS.map((ch) => {
          const count = QUIZ_QUESTIONS.filter(
            (q) => q.chapterId === ch.id,
          ).length;
          const active = selectedChapter === ch.id;
          return (
            <button
              key={ch.id}
              type="button"
              aria-pressed={active}
              onClick={() => resetSession(ch.id)}
              className={`rounded-full border px-3 py-1 text-xs font-semibold transition-colors ${
                active
                  ? 'border-primary bg-primary text-primary-fg'
                  : 'border-border bg-surface text-text-muted hover:border-primary hover:text-text'
              }`}
            >
              Ch.{ch.number} ({count})
            </button>
          );
        })}
      </section>

      {questions.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border bg-surface p-6 text-center text-sm text-text-muted">
          このカテゴリの問題はまだ登録されていません。
        </div>
      ) : finished ? (
        <section className="rounded-2xl border border-border bg-surface p-6 text-center shadow-xs">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[var(--ok-soft)] text-[var(--ok)]">
            <Award className="h-6 w-6" aria-hidden="true" />
          </div>
          <h2 className="mt-3 text-lg font-bold text-text">クイズ完了！</h2>
          <p className="mt-1 font-mono text-2xl font-bold text-primary tabular-nums">
            {correctCount} / {questions.length} 正解（
            {Math.round((correctCount / questions.length) * 100)}%）
          </p>
          <p className="mt-2 text-xs text-text-muted">
            スコアはブラウザに自動保存されました。
          </p>
          <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => resetSession()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-primary-fg hover:bg-primary-hover"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>もう一度挑戦する</span>
            </button>
            <a
              href="#/chapters"
              className="rounded-lg border border-border bg-surface-2 px-4 py-2 text-xs font-semibold text-text no-underline hover:border-primary hover:text-primary"
            >
              チャプター一覧へ
            </a>
          </div>
        </section>
      ) : (
        currentQuestion && (
          <section className="rounded-2xl border border-border bg-surface p-5 shadow-xs">
            <div className="flex items-center justify-between gap-2 text-xs text-text-muted">
              <span className="font-mono font-semibold text-primary tabular-nums">
                Q {currentIndex + 1} / {questions.length}
              </span>
              {currentQuestion.engine && (
                <span className="rounded-full bg-surface-2 px-2 py-0.5 text-[11px] font-semibold text-text-muted">
                  {currentQuestion.engine === 'postgres'
                    ? 'PostgreSQL'
                    : currentQuestion.engine === 'mysql'
                      ? 'MySQL'
                      : 'PG & MySQL'}
                </span>
              )}
            </div>

            <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-surface-2">
              <div
                className="h-full rounded-full bg-primary transition-all"
                style={{
                  width: `${Math.round(((currentIndex + 1) / questions.length) * 100)}%`,
                }}
              />
            </div>

            <h2 className="mt-4 text-base font-bold leading-relaxed text-text">
              <RichText text={currentQuestion.prompt} />
            </h2>

            {currentQuestion.code && (
              <pre className="mt-3 overflow-x-auto rounded-lg border border-border bg-surface-2 p-3 font-mono text-xs leading-relaxed text-text">
                {currentQuestion.code}
              </pre>
            )}

            <div className="mt-4 space-y-2.5">
              {currentQuestion.choices.map((choice, idx) => {
                const answered = selectedChoice !== null;
                const isSelected = selectedChoice === idx;
                const isCorrect = idx === currentQuestion.correctIndex;

                let btnClass =
                  'border-border bg-surface text-text hover:border-primary hover:bg-surface-2/60';
                if (answered) {
                  if (isCorrect) {
                    btnClass =
                      'border-[var(--ok)] bg-[var(--ok-soft)]/50 text-text';
                  } else if (isSelected) {
                    btnClass =
                      'border-[var(--danger)] bg-[var(--danger-soft)]/50 text-text';
                  } else {
                    btnClass = 'border-border bg-surface text-text-muted opacity-70';
                  }
                }

                return (
                  <button
                    key={idx}
                    type="button"
                    disabled={answered}
                    onClick={() => handleSelectChoice(idx)}
                    className={`flex w-full items-start gap-2.5 rounded-xl border p-3.5 text-left text-sm transition-colors ${btnClass}`}
                  >
                    <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-current font-mono text-[11px] font-bold">
                      {String.fromCharCode(65 + idx)}
                    </span>
                    <span className="flex-1 leading-relaxed">
                      <RichText text={choice} />
                    </span>
                    {answered && isCorrect && (
                      <CheckCircle2
                        className="mt-0.5 h-5 w-5 shrink-0 text-[var(--ok)]"
                        aria-hidden="true"
                      />
                    )}
                    {answered && isSelected && !isCorrect && (
                      <XCircle
                        className="mt-0.5 h-5 w-5 shrink-0 text-[var(--danger)]"
                        aria-hidden="true"
                      />
                    )}
                  </button>
                );
              })}
            </div>

            {selectedChoice !== null && (
              <div className="mt-4 space-y-3">
                <div
                  className={`rounded-xl border p-4 text-sm leading-relaxed ${
                    selectedChoice === currentQuestion.correctIndex
                      ? 'border-[var(--ok)]/40 bg-[var(--ok-soft)]/35'
                      : 'border-[var(--danger)]/40 bg-[var(--danger-soft)]/35'
                  }`}
                >
                  <div className="font-bold text-text">
                    {selectedChoice === currentQuestion.correctIndex
                      ? '正解！'
                      : `不正解（正解は ${String.fromCharCode(65 + currentQuestion.correctIndex)}）`}
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-text sm:text-sm">
                    <RichText text={currentQuestion.explanation} />
                  </p>
                </div>

                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={handleNext}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-4 py-2.5 text-sm font-semibold text-primary-fg hover:bg-primary-hover"
                  >
                    <span>
                      {currentIndex + 1 < questions.length
                        ? '次の問題へ'
                        : '結果を見る'}
                    </span>
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              </div>
            )}
          </section>
        )
      )}
    </div>
  );
}
