import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Clock,
  GitCompareArrows,
  Layers,
  Terminal,
} from 'lucide-react';
import { CHAPTERS } from '@/content/chapters';
import { QUIZ_QUESTIONS } from '@/content/quiz';
import type { StudyProgress } from '@/lib/progress';
import type { Chapter } from '@/types/domain';

export interface HomePageProps {
  progress: StudyProgress;
}

interface ChapterCardProps {
  chapter: Chapter;
  isRead: boolean;
}

function ChapterCard({ chapter, isRead }: ChapterCardProps) {
  return (
    <a
      href={`#/chapters/${encodeURIComponent(chapter.id)}`}
      className="group block rounded-xl border border-border bg-surface p-4 no-underline transition-colors hover:border-primary"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-md bg-surface-2 px-2 py-0.5 font-mono text-[11px] font-bold text-primary">
              Ch.{chapter.number}
            </span>
            <span className="inline-flex items-center gap-1 text-[11px] text-text-muted">
              <Clock className="h-3 w-3" aria-hidden="true" />
              約 {chapter.readingMinutes} 分
            </span>
            {isRead && (
              <span className="inline-flex items-center gap-1 rounded-full bg-[var(--ok-soft)] px-2 py-0.5 text-[11px] font-semibold text-[var(--ok)]">
                <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                完了
              </span>
            )}
          </div>

          <h4 className="mt-1.5 text-sm font-bold text-text group-hover:text-primary sm:text-base">
            {chapter.title}
          </h4>
          <p className="mt-1 text-xs leading-relaxed text-text-muted">
            {chapter.subtitle}
          </p>

          {chapter.tags.length > 0 && (
            <div className="mt-2.5 flex flex-wrap gap-1.5">
              {chapter.tags.map((tag) => (
                <span
                  key={tag}
                  className="rounded bg-surface-2 px-1.5 py-0.5 text-[10px] font-medium text-text-muted"
                >
                  #{tag}
                </span>
              ))}
            </div>
          )}
        </div>

        <ArrowRight
          className="mt-1 h-4 w-4 shrink-0 text-text-muted transition-transform group-hover:translate-x-0.5 group-hover:text-primary"
          aria-hidden="true"
        />
      </div>
    </a>
  );
}

export function HomePage({ progress }: HomePageProps) {
  const totalChapters = CHAPTERS.length;
  const readCount = CHAPTERS.filter((ch) =>
    progress.readChapters.includes(ch.id),
  ).length;
  const chapterPct =
    totalChapters > 0 ? Math.round((readCount / totalChapters) * 100) : 0;

  const foundationChapters = CHAPTERS.filter((ch) => ch.number <= 5);
  const scaleChapters = CHAPTERS.filter((ch) => ch.number >= 6);

  const totalQuestions = QUIZ_QUESTIONS.length;
  const allQuizRecord = progress.quizScores['all'];
  const bestQuizCorrect = allQuizRecord
    ? allQuizRecord.bestCorrect
    : Object.values(progress.quizScores).reduce(
        (sum, rec) => sum + rec.bestCorrect,
        0,
      );
  const clampedQuizCorrect = Math.min(bestQuizCorrect, totalQuestions);
  const quizPct =
    totalQuestions > 0
      ? Math.round((clampedQuizCorrect / totalQuestions) * 100)
      : 0;

  return (
    <div className="mx-auto w-full max-w-2xl space-y-6">
      <section className="rounded-2xl border border-border bg-surface p-5 shadow-xs">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-primary">
              MySQL (InnoDB) &amp; PostgreSQL 17
            </p>
            <h1 className="mt-1 text-xl font-bold tracking-tight text-text sm:text-2xl">
              大量データと内部構造の実践ガイド
            </h1>
            <p className="mt-1.5 text-sm leading-relaxed text-text-muted">
              ストレージ構造・インデックス・MVCC・EXPLAIN を両エンジンの実測データとブラウザ内 PostgreSQL で体感する学習帳です。
            </p>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-3 border-t border-border pt-4 sm:grid-cols-2">
          <div>
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-text-muted">チャプター進捗</span>
              <span className="font-mono font-semibold text-text tabular-nums">
                {readCount} / {totalChapters} ({chapterPct}%)
              </span>
            </div>
            <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-surface-2">
              <div
                className="h-full rounded-full bg-primary transition-all"
                style={{ width: `${chapterPct}%` }}
              />
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-text-muted">クイズ到達度</span>
              <span className="font-mono font-semibold text-text tabular-nums">
                {clampedQuizCorrect} / {totalQuestions} ({quizPct}%)
              </span>
            </div>
            <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-surface-2">
              <div
                className="h-full rounded-full bg-pg transition-all"
                style={{ width: `${quizPct}%` }}
              />
            </div>
          </div>
        </div>
      </section>

      <section aria-label="実践ツール" className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <a
          href="#/compare"
          className="group flex flex-col justify-between rounded-xl border border-border bg-surface p-4 no-underline transition-colors hover:border-primary"
        >
          <div>
            <div className="flex items-center justify-between">
              <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-pg-soft text-pg">
                <GitCompareArrows className="h-5 w-5" aria-hidden="true" />
              </span>
              <ArrowRight
                className="h-4 w-4 text-text-muted transition-transform group-hover:translate-x-0.5 group-hover:text-primary"
                aria-hidden="true"
              />
            </div>
            <h2 className="mt-3 text-sm font-bold text-text">
              EXPLAIN 実測比較
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-text-muted">
              OFFSET 地獄・偏りフィルタ・カバリング等を PostgreSQL と MySQL の実行計画で並べて比較。
            </p>
          </div>
        </a>

        <a
          href="#/lab"
          className="group flex flex-col justify-between rounded-xl border border-border bg-surface p-4 no-underline transition-colors hover:border-primary"
        >
          <div>
            <div className="flex items-center justify-between">
              <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary-soft text-primary">
                <Terminal className="h-5 w-5" aria-hidden="true" />
              </span>
              <ArrowRight
                className="h-4 w-4 text-text-muted transition-transform group-hover:translate-x-0.5 group-hover:text-primary"
                aria-hidden="true"
              />
            </div>
            <h2 className="mt-3 text-sm font-bold text-text">
              SQL を試す (PGlite)
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-text-muted">
              ブラウザ内の本物 PostgreSQL (WASM) に5万行を生成し、EXPLAIN ANALYZE をライブ実行。
            </p>
          </div>
        </a>
      </section>

      <section aria-labelledby="chapters-heading" className="space-y-6">
        <div className="flex items-center justify-between">
          <h2
            id="chapters-heading"
            className="flex items-center gap-2 text-base font-bold text-text"
          >
            <BookOpen className="h-4 w-4 text-primary" aria-hidden="true" />
            <span>カリキュラム（全 {totalChapters} 章）</span>
          </h2>
          <a
            href="#/quiz"
            className="text-xs font-medium text-primary hover:underline"
          >
            総復習クイズへ →
          </a>
        </div>

        <div className="space-y-3">
          <div>
            <h3 className="text-sm font-bold text-text">基礎・内部構造編</h3>
            <p className="mt-0.5 text-xs leading-relaxed text-text-muted">
              ページ物理構造、B-Tree インデックス、MVCC、実行計画、メモリと永続化の基礎を両エンジンの実測データで学びます。
            </p>
          </div>

          <div className="space-y-2.5">
            {foundationChapters.map((chapter) => (
              <ChapterCard
                key={chapter.id}
                chapter={chapter}
                isRead={progress.readChapters.includes(chapter.id)}
              />
            ))}
          </div>
        </div>

        {scaleChapters.length > 0 && (
          <div className="space-y-3 border-t border-border pt-5">
            <div>
              <div className="flex items-center gap-2">
                <Layers className="h-4 w-4 text-pg" aria-hidden="true" />
                <h3 className="text-sm font-bold text-text">
                  大規模・20TB実務編
                </h3>
              </div>
              <p className="mt-0.5 text-xs leading-relaxed text-text-muted">
                マルチTB級の容量設計、無停止DDLとパーティション運用、クラウドマネージドDBの分散ストレージ設計を扱います。
              </p>
            </div>

            <div className="space-y-2.5">
              {scaleChapters.map((chapter) => (
                <ChapterCard
                  key={chapter.id}
                  chapter={chapter}
                  isRead={progress.readChapters.includes(chapter.id)}
                />
              ))}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
