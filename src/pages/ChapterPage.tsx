import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Circle,
  Clock,
  HelpCircle,
  List,
} from 'lucide-react';
import { BlockRenderer } from '@/components/chapters/BlockRenderer';
import { CHAPTERS, getChapterById } from '@/content/chapters';
import type { StudyProgress } from '@/lib/progress';

export interface ChapterPageProps {
  chapterId: string;
  progress: StudyProgress;
  onToggleRead: (chapterId: string) => void;
}

export function ChapterPage({
  chapterId,
  progress,
  onToggleRead,
}: ChapterPageProps) {
  const chapter = getChapterById(chapterId);

  if (!chapter) {
    return (
      <div className="mx-auto w-full max-w-2xl rounded-xl border border-border bg-surface p-6 text-center">
        <h1 className="text-lg font-bold text-text">
          チャプターが見つかりません
        </h1>
        <p className="mt-2 text-sm text-text-muted">
          指定された ID（<code className="font-mono">{chapterId}</code>）は存在しません。
        </p>
        <a
          href="#/chapters"
          className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-primary-fg no-underline hover:bg-primary-hover"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>チャプター一覧へ戻る</span>
        </a>
      </div>
    );
  }

  const currentIdx = CHAPTERS.findIndex((c) => c.id === chapter.id);
  const prevChapter = currentIdx > 0 ? CHAPTERS[currentIdx - 1] : undefined;
  const nextChapter =
    currentIdx >= 0 && currentIdx < CHAPTERS.length - 1
      ? CHAPTERS[currentIdx + 1]
      : undefined;

  const isRead = progress.readChapters.includes(chapter.id);

  const scrollToSection = (sectionId: string) => {
    const el = document.getElementById(`sec-${sectionId}`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  return (
    <article className="mx-auto w-full max-w-2xl space-y-6">
      <div>
        <a
          href="#/chapters"
          className="inline-flex items-center gap-1 text-xs font-medium text-text-muted no-underline hover:text-primary"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          <span>チャプター一覧へ</span>
        </a>
      </div>

      <header className="rounded-2xl border border-border bg-surface p-5">
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-md bg-primary-soft px-2 py-0.5 font-mono text-xs font-bold text-primary">
            Chapter {chapter.number}
          </span>
          <span className="inline-flex items-center gap-1 text-xs text-text-muted">
            <Clock className="h-3.5 w-3.5" aria-hidden="true" />
            読了目安 約 {chapter.readingMinutes} 分
          </span>
          {isRead && (
            <span className="inline-flex items-center gap-1 rounded-full bg-[var(--ok-soft)] px-2 py-0.5 text-xs font-semibold text-[var(--ok)]">
              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
              完了済み
            </span>
          )}
        </div>

        <h1 className="mt-2.5 text-xl font-bold tracking-tight text-text sm:text-2xl">
          {chapter.title}
        </h1>
        <p className="mt-1.5 text-sm leading-relaxed text-text-muted">
          {chapter.subtitle}
        </p>

        {chapter.tags.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-1.5">
            {chapter.tags.map((tag) => (
              <span
                key={tag}
                className="rounded bg-surface-2 px-2 py-0.5 text-[11px] font-medium text-text-muted"
              >
                #{tag}
              </span>
            ))}
          </div>
        )}
      </header>

      {chapter.sections.length > 1 && (
        <nav
          aria-label="章内目次"
          className="rounded-xl border border-border bg-surface-2/60 p-4"
        >
          <div className="flex items-center gap-1.5 text-xs font-bold text-text-muted">
            <List className="h-3.5 w-3.5" aria-hidden="true" />
            <span>この章の目次</span>
          </div>
          <ol className="mt-2 space-y-1.5 text-xs">
            {chapter.sections.map((section) => (
              <li key={section.id}>
                <button
                  type="button"
                  onClick={() => scrollToSection(section.id)}
                  className="text-left font-medium text-text hover:text-primary hover:underline"
                >
                  {section.heading}
                </button>
              </li>
            ))}
          </ol>
        </nav>
      )}

      <div className="space-y-8">
        {chapter.sections.map((section) => (
          <section
            key={section.id}
            id={`sec-${section.id}`}
            className="scroll-mt-20 space-y-4"
          >
            <h2 className="border-b border-border pb-2 text-lg font-bold tracking-tight text-text">
              {section.heading}
            </h2>
            <BlockRenderer blocks={section.blocks} />
          </section>
        ))}
      </div>

      <section className="flex flex-col gap-3 rounded-2xl border border-border bg-surface p-4 sm:flex-row sm:items-center sm:justify-between">
        <button
          type="button"
          onClick={() => onToggleRead(chapter.id)}
          className={`inline-flex items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-sm font-semibold transition-colors ${
            isRead
              ? 'border border-[var(--ok)] bg-[var(--ok-soft)] text-[var(--ok)] hover:opacity-90'
              : 'bg-primary text-primary-fg hover:bg-primary-hover'
          }`}
        >
          {isRead ? (
            <>
              <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
              <span>完了済み（クリックで解除）</span>
            </>
          ) : (
            <>
              <Circle className="h-4 w-4" aria-hidden="true" />
              <span>この章を完了にする</span>
            </>
          )}
        </button>

        <a
          href={`#/quiz/${encodeURIComponent(chapter.id)}`}
          className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-border bg-surface-2 px-4 py-2.5 text-sm font-semibold text-text no-underline transition-colors hover:border-primary hover:text-primary"
        >
          <HelpCircle className="h-4 w-4" aria-hidden="true" />
          <span>この章のクイズに挑戦</span>
        </a>
      </section>

      <nav
        aria-label="前後のチャプター"
        className="grid grid-cols-1 gap-3 sm:grid-cols-2"
      >
        {prevChapter ? (
          <a
            href={`#/chapters/${encodeURIComponent(prevChapter.id)}`}
            className="flex items-center gap-2 rounded-xl border border-border bg-surface p-3.5 text-left no-underline transition-colors hover:border-primary"
          >
            <ArrowLeft
              className="h-4 w-4 shrink-0 text-text-muted"
              aria-hidden="true"
            />
            <div className="min-w-0">
              <div className="text-[11px] text-text-muted">前の章</div>
              <div className="truncate text-xs font-bold text-text">
                Ch.{prevChapter.number} {prevChapter.title}
              </div>
            </div>
          </a>
        ) : (
          <div />
        )}

        {nextChapter && (
          <a
            href={`#/chapters/${encodeURIComponent(nextChapter.id)}`}
            className="flex items-center justify-end gap-2 rounded-xl border border-border bg-surface p-3.5 text-right no-underline transition-colors hover:border-primary"
          >
            <div className="min-w-0">
              <div className="text-[11px] text-text-muted">次の章</div>
              <div className="truncate text-xs font-bold text-text">
                Ch.{nextChapter.number} {nextChapter.title}
              </div>
            </div>
            <ArrowRight
              className="h-4 w-4 shrink-0 text-text-muted"
              aria-hidden="true"
            />
          </a>
        )}
      </nav>
    </article>
  );
}
