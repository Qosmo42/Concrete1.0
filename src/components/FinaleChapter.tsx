import { PenLine } from 'lucide-react';
import { EDITORIAL_ASSETS } from '../lib/assets';
import type { StoredPhoto } from '../lib/imageDb';

interface FinaleChapterProps {
  recipientName: string;
  senderName: string;
  letter: string;
  featuredPhoto: StoredPhoto | null;
  onOpenPersonalize: () => void;
  onBackToTop: () => void;
}

export function FinaleChapter({
  recipientName,
  senderName,
  letter,
  featuredPhoto,
  onOpenPersonalize,
  onBackToTop,
}: FinaleChapterProps) {
  const paragraphs = letter
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean);

  return (
    <section id="finale" className="bg-alabaster paper-grain py-24 sm:py-32">
      <div className="max-w-7xl mx-auto px-5 sm:px-8">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-16 items-start">
          {/* Left: Featured Photograph OR Golden Hour Editorial Still Life */}
          <div className="lg:col-span-5 lg:sticky lg:top-24 space-y-4">
            <div className="bg-[#fdfaf5] p-3.5 pb-6 border border-parchment shadow-lg">
              <div className="overflow-hidden aspect-[4/5] sm:aspect-[4/4] lg:aspect-[4/5] bg-linen">
                {featuredPhoto ? (
                  <img
                    src={featuredPhoto.dataUrl}
                    alt={featuredPhoto.caption || `Featured photograph for ${recipientName}`}
                    loading="lazy"
                    decoding="async"
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover object-top"
                  />
                ) : (
                  <img
                    src={EDITORIAL_ASSETS.finaleStillLife}
                    alt="Golden hour garden roses, soft lavender stems, and a champagne coupe on warm travertine"
                    loading="lazy"
                    decoding="async"
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                )}
              </div>
              <div className="pt-4 flex items-baseline justify-between gap-4 text-xs font-serif italic text-plum-muted">
                <span>
                  {featuredPhoto
                    ? featuredPhoto.caption || `For ${recipientName}`
                    : 'Golden hour still life — upload a photo in Memory Vault to feature it here'}
                </span>
                {featuredPhoto?.dateLabel && (
                  <span className="font-mono not-italic text-[11px] shrink-0">
                    {featuredPhoto.dateLabel}
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Right: Heartfelt Final Letter */}
          <div className="lg:col-span-7 space-y-8">
            <div className="flex flex-wrap items-center justify-between gap-4 pb-6 border-b border-parchment">
              <div>
                <div className="text-xs font-mono text-plum-muted tracking-wide mb-2">
                  Destination 06 · The Final Chapter
                </div>
                <h2
                  className="font-serif font-light text-plum-ink tracking-tight leading-[1.08]"
                  style={{ fontSize: 'clamp(2.2rem, 4vw, 3.4rem)' }}
                >
                  Before you go…
                </h2>
              </div>

              <button
                type="button"
                onClick={onOpenPersonalize}
                className="inline-flex items-center gap-2 text-xs font-medium text-plum-ink border border-parchment px-3.5 py-2 rounded-sm hover:border-rose-electric hover:text-rose-electric transition-colors"
              >
                <PenLine className="w-3.5 h-3.5" />
                <span>Edit letter</span>
              </button>
            </div>

            <div className="space-y-6 max-w-2xl">
              {paragraphs.map((para, idx) => (
                <p
                  key={idx}
                  className={`font-serif text-lg sm:text-xl leading-[1.78] text-plum-ink/90 whitespace-pre-line ${
                    idx === 1 ? 'editorial-drop-cap' : ''
                  }`}
                >
                  {para}
                </p>
              ))}
            </div>

            <div className="pt-8 border-t border-parchment space-y-3">
              <p className="font-serif italic text-2xl sm:text-3xl text-rose-electric">
                Happy Birthday, {recipientName}!
              </p>
              <p className="text-sm text-plum-muted font-medium">
                Always cheering for you — {senderName}
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Quiet Editorial Footer */}
      <footer className="mt-24 pt-10 border-t border-parchment max-w-7xl mx-auto px-5 sm:px-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-plum-muted">
        <span>Made exclusively for {recipientName} · Private Birthday Edition</span>
        <div className="flex items-center gap-6">
          <button
            type="button"
            onClick={onOpenPersonalize}
            className="hover:text-plum-ink underline underline-offset-4 transition-colors"
          >
            Personalize
          </button>
          <button
            type="button"
            onClick={onBackToTop}
            className="hover:text-plum-ink underline underline-offset-4 transition-colors"
          >
            Back to passport
          </button>
        </div>
      </footer>
    </section>
  );
}
