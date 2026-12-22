import type { StoredPhoto } from '../lib/imageDb';

interface PartyOriginLetterProps {
  featuredPhoto: StoredPhoto | null;
}

/**
 * Emotional centerpiece preserving the exact supplied personal message word-for-word,
 * with exact punctuation and emoji. Never generates fake photos of the couple.
 */
export function PartyOriginLetter({ featuredPhoto }: PartyOriginLetterProps) {
  return (
    <section
      id="party-letter"
      aria-label="It all started at a party"
      className="relative py-24 sm:py-36 bg-[#1e0f29] text-alabaster overflow-hidden border-y border-gold-champagne/30"
    >
      {/* Warm romantic ambient glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(circle at 22% 28%, rgba(212,32,106,0.22), transparent 46%), radial-gradient(circle at 80% 72%, rgba(198,150,58,0.20), transparent 48%)',
        }}
      />

      {/* Subtle floating hearts */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden select-none" aria-hidden="true">
        {[
          { left: '7%', top: '20%', delay: '0s', size: 'text-base' },
          { left: '88%', top: '18%', delay: '1.4s', size: 'text-lg' },
          { left: '14%', top: '78%', delay: '2.2s', size: 'text-sm' },
          { left: '82%', top: '76%', delay: '0.7s', size: 'text-base' },
          { left: '48%', top: '10%', delay: '1.9s', size: 'text-sm' },
        ].map((h, i) => (
          <span
            key={i}
            className={`soft-heart absolute text-rose-soft/55 ${h.size}`}
            style={{ left: h.left, top: h.top, animationDelay: h.delay }}
          >
            ♥
          </span>
        ))}
      </div>

      <div className="relative z-10 max-w-6xl mx-auto px-5 sm:px-8">
        <div
          className={`grid grid-cols-1 ${
            featuredPhoto ? 'lg:grid-cols-12 gap-12 items-center' : 'max-w-3xl mx-auto text-center'
          }`}
        >
          {/* Message Letter Block */}
          <div className={`${featuredPhoto ? 'lg:col-span-7 text-left' : ''} space-y-7`}>
            <div className="space-y-4">
              <h2
                className="font-serif font-medium tracking-tight text-alabaster leading-[1.06]"
                style={{ fontSize: 'clamp(2.2rem, 5vw, 4rem)' }}
              >
                IT ALL STARTED AT A PARTY...
              </h2>
              <p className="font-serif italic text-2xl sm:text-3xl text-gold-soft leading-snug">
                And the rest became history. ❤️
              </p>
            </div>

            <div
              className={`border-y border-gold-champagne/35 py-9 space-y-6 ${
                featuredPhoto ? '' : 'px-2 sm:px-8'
              }`}
            >
              <p className="font-serif text-xl sm:text-2xl leading-[1.78] text-alabaster/95 font-light">
                &ldquo;I still remember that party. Your energy was something else! Those dance moves? Absolutely unforgettable. 😂 You were so open, so easy to talk to, and somehow we just clicked. No awkward introductions, no struggling to find something to say. We simply vibed!
              </p>
              <p className="font-serif text-xl sm:text-2xl leading-[1.78] text-alabaster/95 font-light">
                Who would have thought that one party would introduce me to my pretty little girl? If I had known how much fun this friendship would bring, I would have requested an encore!&rdquo;
              </p>
            </div>
          </div>

          {/* Optional REAL uploaded photo only — never fake/stock people */}
          {featuredPhoto && (
            <div className="lg:col-span-5 flex justify-center">
              <figure className="bg-[#fdfaf5] p-3.5 pb-6 shadow-2xl border border-gold-champagne/45 max-w-sm w-full rotate-[0.8deg] hover:rotate-0 transition-transform duration-300">
                <div className="overflow-hidden aspect-[4/5] bg-linen">
                  <img
                    src={featuredPhoto.dataUrl}
                    alt={featuredPhoto.caption || 'Real friendship photograph'}
                    loading="lazy"
                    decoding="async"
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover object-top"
                  />
                </div>
                {featuredPhoto.caption && (
                  <figcaption className="pt-4 text-center font-serif italic text-base text-plum-ink">
                    {featuredPhoto.caption}
                  </figcaption>
                )}
              </figure>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
