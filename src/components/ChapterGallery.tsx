import { memo, useState } from 'react';
import { BookOpen, Play } from 'lucide-react';
import {
  FILM_CHAPTERS,
  formatTimecode,
  type EraGroup,
  type FilmChapter,
} from '../film/chapters';

interface ChapterGalleryProps {
  activeChapterId: string;
  onJumpToChapter: (chapter: FilmChapter) => void;
  onOpenStory: (chapter: FilmChapter) => void;
}

const FILTER_OPTIONS: Array<{ id: EraGroup; label: string }> = [
  { id: 'all', label: 'All 18 Chapters' },
  { id: 'foundations', label: 'Foundations' },
  { id: 'media', label: 'Web & Media' },
  { id: 'hardware', label: 'Hardware' },
  { id: 'frontiers', label: 'Frontiers & AI' },
];

export const ChapterGallery = memo(function ChapterGallery({
  activeChapterId,
  onJumpToChapter,
  onOpenStory,
}: ChapterGalleryProps) {
  const [filter, setFilter] = useState<EraGroup>('all');

  const coreChapters = FILM_CHAPTERS.filter((ch) => ch.id !== 'finale');
  const visibleChapters =
    filter === 'all'
      ? coreChapters
      : coreChapters.filter((ch) => ch.eraGroup === filter);

  return (
    <section
      id="chapters"
      className="mx-auto max-w-[1380px] px-6 py-20 lg:px-10 lg:py-24"
    >
      <div className="mb-12 flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
        <div>
          <p className="text-xs font-medium tracking-wide text-[#A1A1AA]">
            Eighteen Chapters · 1996 to 2026
          </p>
          <h2 className="mt-2 font-serif text-3xl font-light tracking-tight text-[#F5F5F7] text-balance sm:text-4xl">
            Every breakthrough connected
          </h2>
        </div>

        {/* Interactive segmented filter tabs */}
        <div
          role="tablist"
          aria-label="Filter film chapters by era"
          className="inline-flex w-fit flex-wrap items-center gap-1 rounded-lg bg-[#111319] p-1 ring-1 ring-white/8"
        >
          {FILTER_OPTIONS.map((opt) => {
            const active = filter === opt.id;
            return (
              <button
                key={opt.id}
                role="tab"
                type="button"
                aria-selected={active}
                onClick={() => setFilter(opt.id)}
                className={`whitespace-nowrap shrink-0 rounded-md px-3.5 py-1.5 text-xs font-medium transition-colors ${
                  active
                    ? 'bg-[#F5F5F7] text-[#050505]'
                    : 'text-[#A1A1AA] hover:text-[#F5F5F7]'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Media-first Bento Grid */}
      <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
        {visibleChapters.map((ch) => {
          const isCurrent = ch.id === activeChapterId;
          const isWide =
            filter === 'all' &&
            (ch.id === 'search' ||
              ch.id === 'youtube' ||
              ch.id === 'pixel' ||
              ch.id === 'deepmind' ||
              ch.id === 'quantum' ||
              ch.id === 'ai');

          return (
            <article
              key={ch.id}
              className={`group relative flex flex-col overflow-hidden rounded-2xl bg-[#0D0E12] text-left ring-1 transition-all duration-300 hover:-translate-y-0.5 hover:ring-white/25 ${
                isCurrent ? 'ring-[#4285F4]/60' : 'ring-white/8'
              } ${isWide ? 'lg:col-span-2' : ''}`}
            >
              <button
                type="button"
                onClick={() => onJumpToChapter(ch)}
                aria-label={`Play ${ch.title} scene at ${formatTimecode(ch.start)}`}
                className={`relative block w-full overflow-hidden bg-[#12141A] text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#4285F4] ${
                  isWide ? 'aspect-[16/8]' : 'aspect-[16/10]'
                }`}
              >
                <img
                  src={ch.image}
                  alt={`${ch.title} — ${ch.eraLabel}`}
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover transition-transform duration-700 ease-out group-hover:scale-105"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#0D0E12] via-[#0D0E12]/35 to-transparent" />

                <span className="absolute right-4 top-4 flex h-9 w-9 items-center justify-center rounded-full bg-black/55 text-[#F5F5F7] backdrop-blur-sm transition-transform duration-200 group-hover:scale-110">
                  <Play className="ml-0.5 h-3.5 w-3.5 fill-current" />
                </span>
              </button>

              <div className="flex flex-1 flex-col justify-between p-6">
                <div>
                  <div className="flex items-center gap-2 text-xs text-[#A1A1AA]">
                    <span className="font-mono tabular-nums">{ch.index}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">{ch.year}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">
                      {formatTimecode(ch.start)}
                    </span>
                  </div>

                  <h3 className="mt-2 font-serif text-2xl font-light tracking-tight text-[#F5F5F7]">
                    {ch.title}
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-[#A1A1AA]">
                    {ch.summary}
                  </p>
                  {ch.bridgeNote && (
                    <p className="mt-3 text-xs text-[#71717A]">
                      → {ch.bridgeNote}
                    </p>
                  )}
                </div>

                <div className="mt-6 space-y-4 border-t border-white/8 pt-4">
                  <div className="flex items-baseline justify-between gap-4">
                    <span
                      className="font-mono text-lg font-medium tabular-nums"
                      style={{ color: ch.accent }}
                    >
                      {ch.metric}
                    </span>
                    <span className="text-right text-xs text-[#71717A]">
                      {ch.metricDetail}
                    </span>
                  </div>

                  <div className="flex items-center justify-between gap-4 pt-1 text-xs">
                    <button
                      type="button"
                      onClick={() => onJumpToChapter(ch)}
                      className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 font-medium text-[#D4D4D8] transition-colors hover:text-white"
                    >
                      <Play className="h-3 w-3 fill-current" />
                      Jump to Scene
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenStory(ch)}
                      className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 font-medium text-[#93C5FD] transition-colors hover:text-white"
                    >
                      <BookOpen className="h-3.5 w-3.5" />
                      Read Story
                    </button>
                  </div>
                </div>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
});
