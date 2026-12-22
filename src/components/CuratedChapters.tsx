import { useEffect, useRef } from 'react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { ArrowUpRight } from 'lucide-react';
import { CHAPTERS, handleImageFallback, type Chapter } from '../data/collections';

gsap.registerPlugin(ScrollTrigger);

interface CuratedChaptersProps {
  onSelectChapter: (chapter: Chapter) => void;
}

export function CuratedChapters({ onSelectChapter }: CuratedChaptersProps) {
  const sectionRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const ctx = gsap.context(() => {
      gsap.fromTo(
        '.chapter-reveal',
        { y: 46, opacity: 0 },
        {
          y: 0,
          opacity: 1,
          duration: 1.05,
          stagger: 0.16,
          ease: 'power3.out',
          scrollTrigger: {
            trigger: sectionRef.current,
            start: 'top 76%',
            once: true,
          },
        }
      );
    }, sectionRef);

    return () => ctx.revert();
  }, []);

  return (
    <section
      id="collections"
      ref={sectionRef}
      className="relative overflow-hidden bg-[var(--bg-page)] py-24 text-[var(--text-primary)] transition-colors duration-700 sm:py-32"
    >
      {/* Subtle Ambient Vignette */}
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(ellipse 65% 50% at 80% 20%, rgba(169,109,94,0.12) 0%, transparent 70%), radial-gradient(ellipse 55% 45% at 15% 80%, rgba(201,167,109,0.06) 0%, transparent 70%)',
        }}
      />

      {/* Subtle Architectural Background Rule */}
      <div className="pointer-events-none absolute top-0 left-1/2 h-full w-[1px] -translate-x-1/2 bg-[var(--border-subtle)]/40" />

      <div className="relative mx-auto max-w-[1440px] px-6 sm:px-10">
        {/* Section Heading */}
        <div className="mb-16 grid grid-cols-1 items-end gap-8 border-b border-[var(--border-subtle)] pb-10 lg:grid-cols-12">
          <div className="lg:col-span-7">
            <p className="font-sans-ui mb-3 text-[10px] font-semibold tracking-[0.34em] text-[var(--accent)] uppercase">
              01 / Curated Chapters
            </p>
            <h2 className="font-serif-editorial text-4xl leading-[1.03] font-light tracking-[-0.015em] sm:text-6xl">
              Three Worlds of{' '}
              <span className="text-metallic-shimmer italic">Sculpted Light</span>
            </h2>
          </div>
          <div className="lg:col-span-5">
            <p className="font-sans-ui text-sm leading-relaxed font-light text-[var(--text-secondary)] sm:text-base">
              Each chapter embodies a distinct nocturnal or sunlit cadence—from
              travertine Parisian minimalism to blackened-rhodium chiaroscuro and
              sovereign heirloom proportions.
            </p>
          </div>
        </div>

        {/* Staggered 3-Column Asymmetrical Chapter Cards */}
        <div className="grid grid-cols-1 gap-10 md:grid-cols-3 md:gap-8 md:pb-12 lg:gap-12">
          {CHAPTERS.map((chapter, idx) => (
            <article
              key={chapter.id}
              onClick={() => onSelectChapter(chapter)}
              data-cursor="DISCOVER"
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onSelectChapter(chapter);
                }
              }}
              className={`chapter-reveal group cursor-pointer focus:outline-none ${
                idx === 1 ? 'md:translate-y-12' : ''
              }`}
            >
              {/* Framed Editorial Image */}
              <div className="reticle-frame specular-sheen relative aspect-[3/4] overflow-hidden border border-[var(--border-gold)] bg-[var(--bg-elevated)]">
                <span className="reticle-corner tl" />
                <span className="reticle-corner tr" />
                <span className="reticle-corner bl" />
                <span className="reticle-corner br" />

                <img
                  src={chapter.image}
                  onError={(e) => handleImageFallback(e, chapter.image)}
                  alt={chapter.title}
                  className="h-full w-full object-cover object-center transition-transform duration-[1400ms] ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:scale-105"
                />

                <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#0b0a0c]/85 via-transparent to-[#0b0a0c]/20 opacity-85 transition-opacity duration-700 group-hover:opacity-95" />

                {/* Floating Chapter Roman Badge */}
                <div className="absolute top-5 left-5 flex items-center gap-2 border border-white/20 bg-[#0b0a0c]/75 px-3 py-1 backdrop-blur-md">
                  <span className="font-serif-editorial text-sm italic text-[#e6cfa2]">
                    {chapter.roman}
                  </span>
                  <span className="h-3 w-[1px] bg-white/25" />
                  <span className="font-sans-ui text-[9px] tracking-[0.26em] text-[#f6f1e7] uppercase">
                    {chapter.mood}
                  </span>
                </div>

                {/* Bottom Hover Action Strip */}
                <div className="absolute right-5 bottom-5 left-5 flex items-center justify-between text-[#f6f1e7]">
                  <span className="font-sans-ui text-[10px] tracking-[0.24em] text-[#e6cfa2] uppercase">
                    {chapter.pieceCount}
                  </span>
                  <span className="flex h-9 w-9 items-center justify-center rounded-full border border-[#e6cfa2]/50 bg-[#0b0a0c]/65 backdrop-blur-md transition-all duration-500 group-hover:scale-110 group-hover:border-[#e6cfa2] group-hover:bg-[#c9a76d] group-hover:text-[#0b0a0c]">
                    <ArrowUpRight className="h-4 w-4" />
                  </span>
                </div>
              </div>

              {/* Typography Metadata Below */}
              <div className="mt-5 flex items-baseline justify-between border-b border-[var(--border-subtle)] pb-4">
                <div>
                  <h3 className="font-serif-editorial text-2xl font-normal tracking-tight text-[var(--text-primary)] transition-colors duration-300 group-hover:text-[var(--accent-bright)] sm:text-3xl">
                    {chapter.title}
                  </h3>
                  <p className="font-sans-ui mt-1 text-xs font-light tracking-wide text-[var(--text-muted)]">
                    {chapter.subtitle}
                  </p>
                </div>
                <span className="font-serif-editorial text-lg italic text-[var(--accent)]">
                  Explore
                </span>
              </div>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
