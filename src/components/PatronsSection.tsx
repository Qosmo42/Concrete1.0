import { useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { PATRON_QUOTES } from '../data/collections';

export function PatronsSection() {
  const [activeIndex, setActiveIndex] = useState(0);
  const current = PATRON_QUOTES[activeIndex];

  const prev = () =>
    setActiveIndex((i) => (i - 1 + PATRON_QUOTES.length) % PATRON_QUOTES.length);
  const next = () => setActiveIndex((i) => (i + 1) % PATRON_QUOTES.length);

  return (
    <section
      className="relative overflow-hidden border-t border-[var(--border-subtle)] bg-[var(--bg-page)] py-24 text-[var(--text-primary)] transition-colors duration-700 sm:py-32"
    >
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(circle at 80% 30%, rgba(201,167,109,0.08) 0%, transparent 55%)',
        }}
      />

      <div className="relative mx-auto max-w-[1200px] px-6 sm:px-10">
        <div className="mb-12 flex flex-wrap items-center justify-between gap-6 border-b border-[var(--border-subtle)] pb-6">
          <div>
            <p className="font-sans-ui text-[10px] font-semibold tracking-[0.34em] text-[var(--accent)] uppercase">
              06 / Private Patrons
            </p>
            <h2 className="font-serif-editorial mt-2 text-3xl font-light sm:text-4xl">
              Voices from the <span className="italic text-[var(--accent-bright)]">Salon</span>
            </h2>
          </div>

          <div className="flex items-center gap-4">
            <span className="font-sans-ui text-xs tracking-[0.26em] text-[var(--accent)]">
              {current.index}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={prev}
                aria-label="Previous patron quote"
                className="flex h-10 w-10 items-center justify-center rounded-full border border-[var(--border-subtle)] text-[var(--text-primary)] transition-all hover:border-[var(--accent-bright)] hover:bg-[var(--accent)] hover:text-[var(--bg-page)]"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={next}
                aria-label="Next patron quote"
                className="flex h-10 w-10 items-center justify-center rounded-full border border-[var(--border-subtle)] text-[var(--text-primary)] transition-all hover:border-[var(--accent-bright)] hover:bg-[var(--accent)] hover:text-[var(--bg-page)]"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>

        {/* Active Quote Display */}
        <div key={current.id} className="animate-[fadeSlide_0.65s_cubic-bezier(0.22,1,0.36,1)]">
          <p className="font-serif-editorial text-2xl leading-[1.35] font-light text-[var(--text-primary)] italic sm:text-4xl">
            &ldquo;{current.quote}&rdquo;
          </p>

          <div className="mt-10 flex flex-wrap items-center justify-between gap-6">
            <div>
              <p className="font-serif-editorial text-xl text-[var(--accent-bright)]">
                {current.patron}
              </p>
              <p className="font-sans-ui mt-1 text-[10px] tracking-[0.26em] text-[var(--text-secondary)] uppercase">
                {current.city} · Commission: {current.commission}
              </p>
            </div>

            {/* Dot Indicators */}
            <div className="flex items-center gap-2.5">
              {PATRON_QUOTES.map((q, idx) => (
                <button
                  key={q.id}
                  type="button"
                  onClick={() => setActiveIndex(idx)}
                  aria-label={`Select quote ${idx + 1}`}
                  className={`h-1.5 rounded-full transition-all duration-500 ${
                    idx === activeIndex
                      ? 'w-8 bg-[var(--accent-bright)]'
                      : 'w-2 bg-[var(--text-muted)]/35 hover:bg-[var(--accent)]/70'
                  }`}
                />
              ))}
            </div>
          </div>
        </div>
      </div>

      <style>{`
        @keyframes fadeSlide {
          from { opacity: 0; transform: translateY(14px); }
          to { opacity: 1; transform: translateY(0); }
        }
      `}</style>
    </section>
  );
}
