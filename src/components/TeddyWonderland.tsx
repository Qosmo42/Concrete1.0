import { useEffect, useRef, useState } from 'react';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Heart,
  Sparkles,
  X,
} from 'lucide-react';
import {
  TEDDY_CATEGORIES,
  TEDDY_COLLECTION,
  type TeddyCategory,
  type TeddyItem,
} from '../lib/specialInterests';
import { audioEngine } from '../lib/audio';

interface TeddyWonderlandProps {
  recipientName: string;
  selectedTeddyId: string | null;
  onSelectTeddy: (id: string) => void;
  onJumpToPair: () => void;
  onTriggerConfetti: (intensity: 'light' | 'medium') => void;
}

export function TeddyWonderland({
  recipientName,
  selectedTeddyId,
  onSelectTeddy,
  onJumpToPair,
  onTriggerConfetti,
}: TeddyWonderlandProps) {
  const [category, setCategory] = useState<TeddyCategory>('All');
  const [lightboxIdx, setLightboxIdx] = useState<number | null>(null);
  const [failedIds, setFailedIds] = useState<Set<string>>(() => new Set());
  const touchStartX = useRef<number | null>(null);

  const filtered =
    category === 'All'
      ? TEDDY_COLLECTION
      : TEDDY_COLLECTION.filter((t) => t.category === category);

  const selectedTeddy: TeddyItem | null =
    TEDDY_COLLECTION.find((t) => t.id === selectedTeddyId) ?? null;

  useEffect(() => {
    if (lightboxIdx === null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLightboxIdx(null);
      if (e.key === 'ArrowRight') {
        setLightboxIdx((p) => (p === null ? null : (p + 1) % filtered.length));
      }
      if (e.key === 'ArrowLeft') {
        setLightboxIdx((p) =>
          p === null ? null : (p - 1 + filtered.length) % filtered.length
        );
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [lightboxIdx, filtered.length]);

  const handleChooseTeddy = (teddy: TeddyItem) => {
    const isNew = selectedTeddyId !== teddy.id;
    onSelectTeddy(teddy.id);
    if (isNew) {
      audioEngine.playSfx('chime');
      onTriggerConfetti('light');
    } else {
      audioEngine.playSfx('pop');
    }
  };

  const handleImgError = (id: string) => {
    setFailedIds((prev) => {
      const next = new Set(prev);
      next.add(id);
      return next;
    });
  };

  const activeLightboxTeddy =
    lightboxIdx !== null ? filtered[lightboxIdx] ?? null : null;

  return (
    <section
      id="teddy-wonderland"
      aria-label="The Teddy Bear Wonderland"
      className="relative bg-gradient-to-b from-[#fff6f8] via-[#fdf1e8] to-[#f9ecf2] text-plum-ink py-20 sm:py-28 border-b border-parchment overflow-hidden"
    >
      {/* Subtle floating hearts decorative ambience */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute top-14 left-6 sm:left-16 text-rose-electric/20 soft-heart"
      >
        <Heart className="w-7 h-7 fill-current" />
      </div>
      <div
        aria-hidden="true"
        className="pointer-events-none absolute top-32 right-8 sm:right-20 text-[#d98da9]/28 soft-heart"
        style={{ animationDelay: '1.4s' }}
      >
        <Heart className="w-5 h-5 fill-current" />
      </div>
      <div
        aria-hidden="true"
        className="pointer-events-none absolute bottom-20 left-1/4 text-gold-champagne/25 soft-heart"
        style={{ animationDelay: '2.2s' }}
      >
        <Heart className="w-6 h-6 fill-current" />
      </div>

      <div className="relative z-10 max-w-7xl mx-auto px-5 sm:px-8">
        {/* Header */}
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 pb-8 border-b border-[#e9d5cc]">
          <div className="max-w-3xl space-y-3">
            <div className="inline-flex items-center gap-2 text-xs font-mono text-rose-electric tracking-wide">
              <Heart className="w-3.5 h-3.5 fill-rose-electric/25" aria-hidden="true" />
              <span>Soft Corner · Just for {recipientName}</span>
            </div>
            <h2
              className="font-serif font-light text-plum-ink tracking-tight leading-[1.08]"
              style={{ fontSize: 'clamp(1.85rem, 3.8vw, 3.1rem)' }}
            >
              THE TEDDY BEAR WONDERLAND – A LITTLE WORLD OF CUDDLES
            </h2>
            <p className="text-sm sm:text-base text-plum-muted max-w-2xl leading-relaxed">
              Cream fluffies, red-bow sweethearts, rose-bouquet bears, and giant hugs — every single one collected to bring a warm smile to your birthday.
            </p>
          </div>
          <span className="font-mono text-xs text-plum-muted tabular-nums shrink-0">
            {filtered.length} {filtered.length === 1 ? 'teddy' : 'teddies'} waiting
          </span>
        </div>

        {/* Category Filter Tabs */}
        <div
          role="tablist"
          aria-label="Teddy bear categories"
          className="flex flex-wrap items-center gap-2 py-6"
        >
          {TEDDY_CATEGORIES.map((cat) => {
            const active = category === cat;
            return (
              <button
                key={cat}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  setCategory(cat);
                  setLightboxIdx(null);
                  audioEngine.playSfx('pop');
                }}
                className={`min-h-[40px] px-4 py-2 text-xs font-medium rounded-full border transition-all whitespace-nowrap ${
                  active
                    ? 'bg-rose-electric text-alabaster border-rose-electric shadow-xs'
                    : 'bg-alabaster/80 text-plum-ink/80 border-[#e7cfd7] hover:border-rose-electric/60 hover:text-rose-electric'
                }`}
              >
                {cat === 'All' ? 'All Teddies' : cat}
              </button>
            );
          })}
        </div>

        {/* Interactive "Choose Your Teddy Bear" Spotlight */}
        <div className="mb-10 bg-alabaster/92 border border-[#ead0d8] rounded-2xl p-5 sm:p-6 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-5">
          {selectedTeddy ? (
            <>
              <div className="flex items-center gap-4 min-w-0">
                <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-xl overflow-hidden border border-rose-soft bg-[#fceef2] shrink-0">
                  {failedIds.has(selectedTeddy.id) ? (
                    <div className="w-full h-full flex items-center justify-center text-rose-electric">
                      <Heart className="w-6 h-6" />
                    </div>
                  ) : (
                    <img
                      src={selectedTeddy.imageUrl}
                      alt={selectedTeddy.name}
                      loading="lazy"
                      decoding="async"
                      referrerPolicy="no-referrer"
                      onError={() => handleImgError(selectedTeddy.id)}
                      className="w-full h-full object-cover"
                    />
                  )}
                </div>
                <div className="space-y-1 min-w-0">
                  <div className="inline-flex items-center gap-1.5 font-mono text-[11px] text-rose-electric">
                    <Heart className="w-3.5 h-3.5 fill-current" />
                    <span>Your Chosen Teddy · {selectedTeddy.name}</span>
                  </div>
                  <p className="font-serif italic text-base sm:text-lg text-plum-ink leading-snug card-reveal">
                    &ldquo;{selectedTeddy.selectionMessage}&rdquo;
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onJumpToPair}
                className="inline-flex items-center justify-center gap-2 min-h-[42px] px-5 py-2.5 text-xs font-medium bg-rose-electric text-alabaster rounded-full hover:bg-[#b8195b] transition-colors whitespace-nowrap shrink-0 shadow-xs"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>See The Perfect Pair</span>
              </button>
            </>
          ) : (
            <div className="space-y-1">
              <div className="inline-flex items-center gap-1.5 font-mono text-xs text-rose-electric">
                <Heart className="w-3.5 h-3.5" />
                <span>Choose Your Teddy Bear</span>
              </div>
              <p className="text-sm text-plum-muted">
                Someone as adorable as you deserves the entire teddy bear collection — tap{' '}
                <strong className="text-plum-ink font-medium">&ldquo;Adopt This Teddy&rdquo;</strong>{' '}
                on your favourite one to see your sweet birthday note!
              </p>
            </div>
          )}
        </div>

        {/* Dreamy Boutique Editorial Masonry Grid */}
        <div className="columns-1 sm:columns-2 lg:columns-3 gap-6 space-y-6">
          {filtered.map((teddy, idx) => {
            const isPicked = selectedTeddyId === teddy.id;
            const imgFailed = failedIds.has(teddy.id);
            const subtleTilt =
              idx % 3 === 0 ? 'hover:-rotate-[0.6deg]' : idx % 3 === 1 ? 'hover:rotate-[0.6deg]' : 'hover:-rotate-[0.3deg]';
            return (
              <article
                key={teddy.id}
                className={`break-inside-avoid bg-alabaster rounded-2xl p-3 pb-4 border transition-all duration-300 shadow-sm hover:shadow-xl ${subtleTilt} ${
                  isPicked
                    ? 'border-rose-electric ring-2 ring-rose-electric/25'
                    : 'border-[#edd9df] hover:border-rose-electric/50'
                }`}
              >
                <button
                  type="button"
                  onClick={() => {
                    setLightboxIdx(idx);
                    audioEngine.playSfx('pop');
                  }}
                  aria-label={`View larger photo of ${teddy.name}`}
                  className={`block w-full overflow-hidden rounded-xl bg-[#f9ebf0] ${
                    teddy.orientation === 'portrait' ? 'aspect-[4/5]' : 'aspect-[4/3]'
                  }`}
                >
                  {imgFailed ? (
                    <div className="w-full h-full flex flex-col items-center justify-center gap-2 text-rose-electric/75 p-4 text-center">
                      <Heart className="w-8 h-8" />
                      <span className="font-serif text-base text-plum-ink">
                        {teddy.name}
                      </span>
                      <span className="font-mono text-[10px] text-plum-muted">
                        Preview unavailable offline
                      </span>
                    </div>
                  ) : (
                    <img
                      src={teddy.imageUrl}
                      alt={`${teddy.name} — ${teddy.caption}`}
                      loading="lazy"
                      decoding="async"
                      referrerPolicy="no-referrer"
                      onError={() => handleImgError(teddy.id)}
                      className="w-full h-full object-cover transition-transform duration-700 hover:scale-105"
                    />
                  )}
                </button>

                <div className="px-2 pt-4 space-y-2.5">
                  <div className="flex items-center justify-between gap-2 text-[11px] font-mono text-rose-electric/85">
                    <span>{teddy.category}</span>
                    {isPicked && (
                      <span className="inline-flex items-center gap-1 font-semibold text-rose-electric">
                        <Heart className="w-3 h-3 fill-current" />
                        Picked
                      </span>
                    )}
                  </div>
                  <h3 className="font-serif text-xl font-normal text-plum-ink leading-snug">
                    {teddy.name}
                  </h3>
                  <p className="text-xs sm:text-sm text-plum-muted leading-relaxed">
                    {teddy.caption}
                  </p>
                  <p className="font-serif italic text-xs text-[#8f5d6c]">
                    &ldquo;{teddy.birthdayNote}&rdquo;
                  </p>

                  <div className="pt-2.5 border-t border-[#f0dde2] flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => handleChooseTeddy(teddy)}
                      className={`inline-flex items-center justify-center gap-1.5 min-h-[38px] px-4 py-2 text-xs font-medium rounded-full transition-colors ${
                        isPicked
                          ? 'bg-rose-electric text-alabaster'
                          : 'bg-[#fae7ee] text-rose-electric hover:bg-rose-electric hover:text-alabaster'
                      }`}
                    >
                      {isPicked ? (
                        <>
                          <Check className="w-3.5 h-3.5" />
                          <span>My Favourite</span>
                        </>
                      ) : (
                        <>
                          <Heart className="w-3.5 h-3.5" />
                          <span>Adopt This Teddy</span>
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => setLightboxIdx(idx)}
                      className="min-h-[38px] px-2 text-[11px] font-mono text-plum-muted hover:text-rose-electric underline underline-offset-4 transition-colors"
                    >
                      Larger view
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>

        <p className="mt-8 text-center font-mono text-[11px] text-plum-muted/65">
          Photography sourced from Unsplash &amp; Pexels under free-use licenses.
        </p>
      </div>

      {/* Fullscreen Teddy Viewer */}
      {activeLightboxTeddy && lightboxIdx !== null && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`${activeLightboxTeddy.name} fullscreen viewer`}
          className="fixed inset-0 z-50 bg-[#241320]/96 text-alabaster flex flex-col justify-between p-4 sm:p-8 backdrop-blur-sm"
          onTouchStart={(e) => {
            touchStartX.current = e.touches[0].clientX;
          }}
          onTouchEnd={(e) => {
            if (touchStartX.current === null) return;
            const delta = e.changedTouches[0].clientX - touchStartX.current;
            if (delta > 50) {
              setLightboxIdx((lightboxIdx - 1 + filtered.length) % filtered.length);
            } else if (delta < -50) {
              setLightboxIdx((lightboxIdx + 1) % filtered.length);
            }
            touchStartX.current = null;
          }}
        >
          <div className="flex items-center justify-between gap-4 text-xs font-mono text-alabaster/75">
            <span>
              {lightboxIdx + 1} / {filtered.length} · {activeLightboxTeddy.category}
            </span>
            <button
              type="button"
              onClick={() => setLightboxIdx(null)}
              className="inline-flex items-center gap-1.5 min-h-[40px] px-2 hover:text-rose-soft transition-colors"
            >
              <span>Close</span>
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className="relative flex-1 flex items-center justify-center my-4 min-h-0">
            <button
              type="button"
              aria-label="Previous teddy bear"
              onClick={() =>
                setLightboxIdx((lightboxIdx - 1 + filtered.length) % filtered.length)
              }
              className="absolute left-0 sm:left-2 z-10 w-11 h-11 rounded-full bg-[#331a2c]/85 border border-alabaster/20 hover:border-rose-soft flex items-center justify-center transition-colors"
            >
              <ChevronLeft className="w-5 h-5" />
            </button>

            <img
              src={activeLightboxTeddy.imageUrl}
              alt={activeLightboxTeddy.name}
              referrerPolicy="no-referrer"
              className="max-h-[68vh] max-w-[88%] sm:max-w-[80%] object-contain rounded-xl shadow-2xl"
            />

            <button
              type="button"
              aria-label="Next teddy bear"
              onClick={() => setLightboxIdx((lightboxIdx + 1) % filtered.length)}
              className="absolute right-0 sm:right-2 z-10 w-11 h-11 rounded-full bg-[#331a2c]/85 border border-alabaster/20 hover:border-rose-soft flex items-center justify-center transition-colors"
            >
              <ChevronRight className="w-5 h-5" />
            </button>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 max-w-4xl w-full mx-auto pt-3 border-t border-alabaster/15">
            <div>
              <p className="font-serif text-xl sm:text-2xl text-alabaster">
                {activeLightboxTeddy.name}
              </p>
              <p className="font-serif italic text-sm text-rose-soft/90 mt-0.5">
                {activeLightboxTeddy.birthdayNote}
              </p>
            </div>
            <button
              type="button"
              onClick={() => handleChooseTeddy(activeLightboxTeddy)}
              className="inline-flex items-center justify-center gap-2 min-h-[44px] px-5 py-2.5 text-xs font-semibold bg-rose-electric text-alabaster rounded-full hover:bg-rose-soft hover:text-plum-ink transition-colors"
            >
              {selectedTeddyId === activeLightboxTeddy.id ? (
                <>
                  <Check className="w-4 h-4" />
                  <span>My Favourite Teddy</span>
                </>
              ) : (
                <>
                  <Heart className="w-4 h-4" />
                  <span>Adopt This Teddy</span>
                </>
              )}
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
