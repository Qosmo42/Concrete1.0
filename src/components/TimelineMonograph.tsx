import { memo } from 'react';
import { Play } from 'lucide-react';
import { TIMELINE_MILESTONES, formatTimecode } from '../film/chapters';

interface TimelineMonographProps {
  onSeekTo: (time: number) => void;
}

export const TimelineMonograph = memo(function TimelineMonograph({ onSeekTo }: TimelineMonographProps) {
  return (
    <section
      id="timeline"
      className="border-t border-white/8 bg-[#050505]"
    >
      <div className="mx-auto max-w-[1380px] px-6 py-20 lg:px-10 lg:py-24">
        <div className="mb-14 max-w-2xl">
          <p className="text-xs font-medium tracking-wide text-[#A1A1AA]">
            Chronology · 24 Milestones
          </p>
          <h2 className="mt-2 font-serif text-3xl font-light tracking-tight text-[#F5F5F7] text-balance sm:text-4xl">
            Three decades of connected firsts
          </h2>
          <p className="mt-3 text-sm leading-relaxed text-[#A1A1AA]">
            Each milestone builds on the architecture before it. Select any row
            to jump directly to that era in the film.
          </p>
        </div>

        <div className="divide-y divide-white/8 border-y border-white/8">
          {TIMELINE_MILESTONES.map((item) => (
            <button
              key={`${item.year}-${item.title}`}
              type="button"
              onClick={() => onSeekTo(item.seekTime)}
              className="group grid w-full grid-cols-1 items-center gap-4 py-6 text-left transition-colors hover:bg-white/[0.025] md:grid-cols-[120px_1fr_180px_auto] md:gap-6 md:px-4"
            >
              <span
                className="font-mono text-2xl font-medium tabular-nums"
                style={{ color: item.accent }}
              >
                {item.year}
              </span>

              <div>
                <h3 className="font-serif text-xl font-light text-[#F5F5F7] transition-colors group-hover:text-white">
                  {item.title}
                </h3>
                <p className="mt-1 max-w-2xl text-sm leading-relaxed text-[#A1A1AA]">
                  {item.description}
                </p>
              </div>

              <span className="text-xs text-[#71717A] md:text-right">
                {item.connection}
              </span>

              <span className="inline-flex items-center gap-2 whitespace-nowrap shrink-0 font-mono text-xs tabular-nums text-[#71717A] transition-colors group-hover:text-[#F5F5F7]">
                <Play className="h-3.5 w-3.5 fill-current" />
                {formatTimecode(item.seekTime)}
              </span>
            </button>
          ))}
        </div>
      </div>
    </section>
  );
});
