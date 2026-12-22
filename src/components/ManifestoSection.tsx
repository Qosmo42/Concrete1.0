import { useEffect, useRef } from 'react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { handleImageFallback } from '../data/collections';

gsap.registerPlugin(ScrollTrigger);

const MANIFESTO_WORDS: Array<{ text: string; highlight?: boolean }> = [
  { text: 'Not' },
  { text: 'merely' },
  { text: 'ornament,' },
  { text: 'but' },
  { text: 'architecture' },
  { text: 'for' },
  { text: 'skin' },
  { text: 'and' },
  { text: 'shadow—', highlight: true },
  { text: 'forged' },
  { text: 'in' },
  { text: '18K' },
  { text: 'champagne' },
  { text: 'gold', highlight: true },
  { text: 'so' },
  { text: 'silence' },
  { text: 'itself' },
  { text: 'becomes' },
  { text: 'luminous.', highlight: true },
];

export function ManifestoSection({ theme }: { theme: 'dark' | 'light' }) {
  const sectionRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const ctx = gsap.context(() => {
      gsap.fromTo(
        '.manifesto-word',
        { opacity: 0.36, y: 6 },
        {
          opacity: 1,
          y: 0,
          stagger: 0.08,
          ease: 'none',
          scrollTrigger: {
            trigger: sectionRef.current,
            start: 'top 80%',
            end: 'top 30%',
            scrub: 0.7,
          },
        }
      );

      gsap.to('.manifesto-bg-img', {
        yPercent: 14,
        ease: 'none',
        scrollTrigger: {
          trigger: sectionRef.current,
          start: 'top bottom',
          end: 'bottom top',
          scrub: true,
        },
      });
    }, sectionRef);
    return () => ctx.revert();
  }, []);

  return (
    <section
      id="manifesto"
      ref={sectionRef}
      data-nav-theme={theme}
      className="relative flex min-h-[78vh] items-center overflow-hidden bg-[var(--bg-page)] py-28 text-[var(--text-primary)] transition-colors duration-700 sm:py-36"
    >
      {/* Parallax Macro Background */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        <img
          src="/images/manifesto-macro.jpg"
          onError={(e) => handleImageFallback(e, '/images/manifesto-macro.jpg')}
          alt="Pavé diamonds and 18K champagne gold macro texture"
          className={`manifesto-bg-img h-[120%] w-full -translate-y-[10%] object-cover transition-opacity duration-700 ${
            theme === 'light' ? 'opacity-15' : 'opacity-35'
          }`}
        />
        <div
          className="absolute inset-0"
          style={{
            background:
              theme === 'light'
                ? 'linear-gradient(180deg, #f6f1e7 0%, rgba(246,241,231,0.78) 50%, #f6f1e7 100%)'
                : 'linear-gradient(180deg, #0b0a0c 0%, rgba(18,12,18,0.68) 50%, #0b0a0c 100%)',
          }}
        />
      </div>

      <div className="relative z-10 mx-auto max-w-[1160px] px-6 text-center sm:px-10">
        <p className="font-sans-ui mb-8 text-[10px] font-semibold tracking-[0.38em] text-[var(--accent)] uppercase">
          05 / Maison Manifesto
        </p>

        <blockquote className="font-serif-editorial text-3xl leading-[1.24] font-light tracking-[-0.01em] sm:text-5xl lg:text-6xl">
          {MANIFESTO_WORDS.map((word, i) => (
            <span
              key={i}
              className={`manifesto-word mr-[0.26em] inline-block ${
                word.highlight
                  ? 'italic text-[var(--accent-bright)]'
                  : 'text-[var(--text-primary)]'
              }`}
            >
              {word.text}
            </span>
          ))}
        </blockquote>

        <div className="mt-12 flex flex-col items-center gap-3">
          <div className="h-[1px] w-16 bg-[var(--accent)]/55" />
          <p className="font-script-crest text-3xl text-[var(--rose-gold)]">
            Sélène — Haute Joaillerie
          </p>
        </div>
      </div>
    </section>
  );
}
