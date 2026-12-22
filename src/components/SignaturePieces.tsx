import { useEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { ArrowUpRight, Plus, Check } from 'lucide-react';
import { SIGNATURE_PIECES, handleImageFallback, type SignaturePiece } from '../data/collections';

gsap.registerPlugin(ScrollTrigger);

interface SignaturePiecesProps {
  trayIds: string[];
  onInspectPiece: (piece: SignaturePiece) => void;
  onToggleTray: (piece: SignaturePiece) => void;
}

const CATEGORIES: Array<'All' | SignaturePiece['category']> = [
  'All',
  'Colliers',
  'Rings',
  'Earrings',
];

export function SignaturePieces({
  trayIds,
  onInspectPiece,
  onToggleTray,
}: SignaturePiecesProps) {
  const [activeCategory, setActiveCategory] =
    useState<(typeof CATEGORIES)[number]>('All');
  const sectionRef = useRef<HTMLElement>(null);
  const gridRef = useRef<HTMLDivElement>(null);

  const visiblePieces =
    activeCategory === 'All'
      ? SIGNATURE_PIECES
      : SIGNATURE_PIECES.filter((p) => p.category === activeCategory);

  useEffect(() => {
    const ctx = gsap.context(() => {
      gsap.fromTo(
        '.piece-card',
        { y: 38, opacity: 0 },
        {
          y: 0,
          opacity: 1,
          duration: 0.9,
          stagger: 0.1,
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

  // Subtle re-stagger when switching categories
  useEffect(() => {
    if (!gridRef.current) return;
    gsap.fromTo(
      gridRef.current.children,
      { y: 18, opacity: 0 },
      { y: 0, opacity: 1, duration: 0.55, stagger: 0.06, ease: 'power2.out' }
    );
  }, [activeCategory]);

  return (
    <section
      id="creations"
      ref={sectionRef}
      className="relative overflow-hidden bg-[var(--bg-page)] py-24 text-[var(--text-primary)] transition-colors duration-700 sm:py-32"
    >
      {/* Subtle Ambient Vignette */}
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(ellipse 70% 50% at 50% 0%, rgba(169,109,94,0.13) 0%, transparent 70%)',
        }}
      />

      <div className="relative mx-auto max-w-[1440px] px-6 sm:px-10">
        {/* Header + Filter Bar */}
        <div className="mb-14 flex flex-col justify-between gap-8 border-b border-[var(--border-subtle)] pb-10 lg:flex-row lg:items-end">
          <div>
            <p className="font-sans-ui mb-3 text-[10px] font-semibold tracking-[0.34em] text-[var(--accent)] uppercase">
              02 / Signature Creations
            </p>
            <h2 className="font-serif-editorial text-4xl leading-[1.03] font-light sm:text-6xl">
              Sculpted for{' '}
              <span className="text-metallic-shimmer italic">Permanence</span>
            </h2>
          </div>

          {/* Interactive Category Filter Pills */}
          <div className="flex flex-wrap gap-2">
            {CATEGORIES.map((category) => {
              const active = activeCategory === category;
              return (
                <button
                  key={category}
                  type="button"
                  onClick={() => setActiveCategory(category)}
                  data-cursor="FILTER"
                  className={`rounded-full border px-5 py-2 font-sans-ui text-[10px] font-medium tracking-[0.24em] uppercase transition-all duration-400 ${
                    active
                      ? 'border-[var(--accent-bright)] bg-[var(--accent)] text-[var(--bg-page)]'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:border-[var(--accent)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {category}
                </button>
              );
            })}
          </div>
        </div>

        {/* Pieces Grid */}
        <div
          ref={gridRef}
          className="grid grid-cols-1 gap-8 sm:grid-cols-2 lg:grid-cols-3"
        >
          {visiblePieces.map((piece) => {
            const inTray = trayIds.includes(piece.id);
            return (
              <article
                key={piece.id}
                className="piece-card group relative flex flex-col border border-[var(--border-subtle)] bg-[var(--bg-surface)] transition-all duration-500 hover:border-[var(--accent)]"
              >
                {/* Framed Image */}
                <div
                  onClick={() => onInspectPiece(piece)}
                  data-cursor="INSPECT"
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onInspectPiece(piece);
                    }
                  }}
                  className="specular-sheen relative aspect-[4/5] cursor-pointer overflow-hidden bg-[#19161c] focus:outline-none"
                >
                  <img
                    src={piece.image}
                    onError={(e) => handleImageFallback(e, piece.image)}
                    alt={piece.name}
                    className="h-full w-full object-cover object-center transition-transform duration-[1300ms] ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:scale-107"
                  />
                  <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#0b0a0c]/88 via-[#0b0a0c]/10 to-[#0b0a0c]/65" />

                  {/* Top Index + Chapter Pill */}
                  <div className="absolute top-4 right-4 left-4 flex items-center justify-between">
                    <span className="font-sans-ui text-[10px] tracking-[0.28em] text-[#e6cfa2]">
                      NO. {piece.index}
                    </span>
                    <span className="border border-white/20 bg-[#0b0a0c]/65 px-2.5 py-1 font-sans-ui text-[9px] tracking-[0.22em] text-[#f6f1e7]/90 uppercase backdrop-blur-md">
                      {piece.chapter}
                    </span>
                  </div>

                  {/* Quick Save to Curated Tray */}
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onToggleTray(piece);
                    }}
                    data-cursor={inTray ? 'SAVED' : 'SAVE'}
                    aria-label={
                      inTray
                        ? `Remove ${piece.name} from Curated Tray`
                        : `Save ${piece.name} to Curated Tray`
                    }
                    className={`absolute right-4 bottom-4 z-20 flex h-10 w-10 items-center justify-center rounded-full border backdrop-blur-md transition-all duration-300 ${
                      inTray
                        ? 'border-[#e6cfa2] bg-[#c9a76d] text-[#0b0a0c]'
                        : 'border-white/25 bg-[#0b0a0c]/70 text-[#f6f1e7] hover:border-[#e6cfa2] hover:bg-[#c9a76d] hover:text-[#0b0a0c]'
                    }`}
                  >
                    {inTray ? (
                      <Check className="h-4 w-4" />
                    ) : (
                      <Plus className="h-4 w-4" />
                    )}
                  </button>
                </div>

                {/* Details */}
                <div className="flex flex-1 flex-col justify-between p-6">
                  <div>
                    <div className="flex items-baseline justify-between gap-4">
                      <h3 className="font-serif-editorial text-2xl font-light text-[var(--text-primary)] transition-colors group-hover:text-[var(--accent-bright)]">
                        {piece.name}
                      </h3>
                      <span className="font-sans-ui text-xs font-medium tracking-wider text-[var(--accent-bright)]">
                        {piece.priceFormatted}
                      </span>
                    </div>
                    <p className="font-sans-ui mt-2 text-xs font-light text-[var(--text-muted)]">
                      {piece.metal} · {piece.gemstones}
                    </p>
                  </div>

                  <div className="mt-6 flex items-center justify-between border-t border-[var(--border-subtle)] pt-4">
                    <span className="font-sans-ui text-[9px] tracking-[0.26em] text-[var(--text-muted)] uppercase">
                      {piece.atelierHours}
                    </span>
                    <button
                      type="button"
                      onClick={() => onInspectPiece(piece)}
                      data-cursor="DOSSIER"
                      className="luxury-underline inline-flex items-center gap-1.5 font-sans-ui text-[10px] font-medium tracking-[0.24em] text-[var(--accent-bright)] uppercase"
                    >
                      <span>Provenance</span>
                      <ArrowUpRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      </div>
    </section>
  );
}
