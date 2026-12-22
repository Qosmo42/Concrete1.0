import { useEffect } from 'react';
import { ArrowLeft, ArrowRight, Play, X } from 'lucide-react';
import {
  FILM_CHAPTERS,
  formatTimecode,
  type ChapterId,
  type FilmChapter,
} from '../film/chapters';

interface ChapterModalProps {
  chapter: FilmChapter | null;
  onClose: () => void;
  onPlayScene: (chapter: FilmChapter) => void;
  onSelectChapterById: (id: ChapterId) => void;
}

export function ChapterModal({
  chapter,
  onClose,
  onPlayScene,
  onSelectChapterById,
}: ChapterModalProps) {
  useEffect(() => {
    if (!chapter) return;

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);

    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [chapter, onClose]);

  if (!chapter) return null;

  const prevChapter = chapter.connectsFrom
    ? FILM_CHAPTERS.find((c) => c.id === chapter.connectsFrom)
    : undefined;
  const nextChapter = chapter.connectsTo
    ? FILM_CHAPTERS.find((c) => c.id === chapter.connectsTo)
    : undefined;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-md sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="chapter-modal-title"
      onClick={onClose}
    >
      <div
        className="relative max-h-[90vh] w-full max-w-4xl overflow-y-auto rounded-2xl bg-[#0B0C10] ring-1 ring-white/12 shadow-[0_32px_90px_rgba(0,0,0,0.85)]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top-right close button */}
        <button
          type="button"
          onClick={onClose}
          aria-label="Close chapter story"
          className="absolute right-4 top-4 z-10 flex h-10 w-10 items-center justify-center rounded-full bg-black/65 text-[#F5F5F7] backdrop-blur-sm transition-colors hover:bg-black/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4285F4]"
        >
          <X className="h-4 w-4" />
        </button>

        {/* Full-bleed chapter plate */}
        <div className="relative aspect-[16/9] w-full overflow-hidden bg-[#12141A]">
          <img
            src={chapter.image}
            alt={`${chapter.title} — ${chapter.eraLabel}`}
            referrerPolicy="no-referrer"
            className="h-full w-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#0B0C10] via-[#0B0C10]/30 to-transparent" />
          <div className="absolute inset-x-0 bottom-0 p-6 sm:p-8">
            <div className="flex flex-wrap items-center gap-2 text-xs text-[#D4D4D8]">
              <span
                className="font-mono tabular-nums"
                style={{ color: chapter.accent }}
              >
                {chapter.index}
              </span>
              <span aria-hidden="true" className="text-white/30">
                ·
              </span>
              <span className="font-mono tabular-nums">{chapter.year}</span>
              <span aria-hidden="true" className="text-white/30">
                ·
              </span>
              <span>{chapter.eraLabel}</span>
              <span aria-hidden="true" className="text-white/30">
                ·
              </span>
              <span className="font-mono tabular-nums text-[#A1A1AA]">
                {formatTimecode(chapter.start)} – {formatTimecode(chapter.end)}
              </span>
            </div>

            <h2
              id="chapter-modal-title"
              className="mt-2 font-serif text-3xl font-light tracking-tight text-[#F5F5F7] sm:text-5xl"
            >
              {chapter.title}
            </h2>
          </div>
        </div>

        {/* Monograph essay body */}
        <div className="p-6 sm:p-8">
          <div className="grid grid-cols-1 gap-8 md:grid-cols-[1fr_240px]">
            <div className="space-y-6">
              <p className="text-lg font-light leading-snug text-[#F5F5F7]">
                {chapter.headline}
              </p>
              <p className="text-sm leading-relaxed text-[#A1A1AA] sm:text-[15px]">
                {chapter.longStory}
              </p>

              <div className="border-t border-white/8 pt-5">
                <p className="text-xs font-medium tracking-wide text-[#71717A]">
                  Defining Breakthrough
                </p>
                <p className="mt-1.5 text-sm text-[#E4E4E7]">
                  {chapter.breakthrough}
                </p>
              </div>

              <div className="border-t border-white/8 pt-5">
                <p className="text-xs font-medium tracking-wide text-[#71717A]">
                  Key Projects &amp; Pillars
                </p>
                <p className="mt-2 text-sm leading-relaxed text-[#D4D4D8]">
                  {chapter.subProjects.join('  ·  ')}
                </p>
              </div>
            </div>

            {/* Quiet right spec column */}
            <div className="flex flex-col justify-between gap-6 border-t border-white/8 pt-6 md:border-l md:border-t-0 md:pl-8 md:pt-0">
              <div>
                <p className="text-xs text-[#71717A]">Scale &amp; Reach</p>
                <p
                  className="mt-1 font-mono text-3xl font-medium tabular-nums"
                  style={{ color: chapter.accent }}
                >
                  {chapter.metric}
                </p>
                <p className="mt-1 text-xs leading-relaxed text-[#A1A1AA]">
                  {chapter.metricDetail}
                </p>

                {chapter.bridgeNote && (
                  <div className="mt-6 border-t border-white/8 pt-4">
                    <p className="text-xs text-[#71717A]">Thread Forward</p>
                    <p className="mt-1 text-xs leading-relaxed text-[#D4D4D8]">
                      → {chapter.bridgeNote}
                    </p>
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={() => onPlayScene(chapter)}
                className="inline-flex w-full items-center justify-center gap-2 whitespace-nowrap rounded-lg bg-[#F5F5F7] px-4 py-2.5 text-sm font-semibold text-[#050505] transition-colors hover:bg-white"
              >
                <Play className="h-4 w-4 fill-current" />
                Play Scene · {formatTimecode(chapter.start)}
              </button>
            </div>
          </div>

          {/* Lineage traversal footer */}
          {(prevChapter || nextChapter) && (
            <div className="mt-8 flex flex-wrap items-center justify-between gap-4 border-t border-white/8 pt-5 text-xs">
              <div>
                {prevChapter && (
                  <button
                    type="button"
                    onClick={() => onSelectChapterById(prevChapter.id)}
                    className="inline-flex items-center gap-2 text-[#A1A1AA] transition-colors hover:text-[#F5F5F7]"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" />
                    <span>
                      <span className="text-[#71717A]">From</span>{' '}
                      {prevChapter.title}
                    </span>
                  </button>
                )}
              </div>

              <div>
                {nextChapter && (
                  <button
                    type="button"
                    onClick={() => onSelectChapterById(nextChapter.id)}
                    className="inline-flex items-center gap-2 text-[#A1A1AA] transition-colors hover:text-[#F5F5F7]"
                  >
                    <span>
                      <span className="text-[#71717A]">Leads to</span>{' '}
                      {nextChapter.title}
                    </span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
