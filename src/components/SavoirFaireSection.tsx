import { useEffect, useRef } from 'react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { SAVOIR_FAIRE_STAGES, handleImageFallback } from '../data/collections';

gsap.registerPlugin(ScrollTrigger);

export function SavoirFaireSection() {
  const sectionRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const ctx = gsap.context(() => {
      gsap.fromTo(
        '.sf-stage-card',
        { x: 30, opacity: 0 },
        {
          x: 0,
          opacity: 1,
          duration: 0.9,
          stagger: 0.14,
          ease: 'power3.out',
          scrollTrigger: {
            trigger: sectionRef.current,
            start: 'top 72%',
            once: true,
          },
        }
      );
    }, sectionRef);
    return () => ctx.revert();
  }, []);

  return (
    <section
      id="savoir-faire"
      ref={sectionRef}
      className="relative bg-[var(--bg-page)] py-24 text-[var(--text-primary)] transition-colors duration-700 sm:py-32"
    >
      {/* Subtle Ambient Glow */}
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(ellipse 60% 55% at 20% 35%, rgba(169,109,94,0.11) 0%, transparent 70%)',
        }}
      />

      <div className="relative mx-auto max-w-[1440px] px-6 sm:px-10">
        <div className="grid grid-cols-1 gap-14 lg:grid-cols-12 lg:gap-16">
          {/* Left Sticky Editorial Bench Showcase */}
          <div className="lg:col-span-5">
            <div className="lg:sticky lg:top-28">
              <p className="font-sans-ui mb-3 text-[10px] font-semibold tracking-[0.34em] text-[var(--accent)] uppercase">
                04 / Savoir-Faire
              </p>
              <h2 className="font-serif-editorial text-4xl leading-[1.03] font-light sm:text-5xl">
                From Gouache <br />
                <span className="text-metallic-shimmer italic">
                  to Liquid Gold
                </span>
              </h2>

              <p className="font-sans-ui mt-5 text-sm leading-relaxed font-light text-[var(--text-secondary)]">
                Behind every clasp lies hundreds of unhurried hours inside our
                dual ateliers—where Parisian architectural setting meets royal
                lapidary heritage.
              </p>

              {/* Framed Bench Photo */}
              <div className="reticle-frame specular-sheen mt-8 overflow-hidden border border-[var(--border-gold)] bg-[var(--bg-elevated)]">
                <span className="reticle-corner tl" />
                <span className="reticle-corner tr" />
                <span className="reticle-corner bl" />
                <span className="reticle-corner br" />
                <div className="aspect-[4/3] overflow-hidden">
                  <img
                    src="/images/atelier-craft.jpg"
                    onError={(e) => handleImageFallback(e, '/images/atelier-craft.jpg')}
                    alt="Master Goldsmith Bench at Maison Sélène Place Vendôme"
                    className="h-full w-full object-cover transition-transform duration-[1400ms] hover:scale-105"
                  />
                </div>
                <div className="flex items-center justify-between border-t border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-5 py-3.5 transition-colors duration-700">
                  <span className="font-sans-ui text-[9px] tracking-[0.28em] text-[var(--text-muted)] uppercase">
                    Place Vendôme · Bench 04
                  </span>
                  <span className="font-script-crest text-xl text-[var(--accent-bright)]">
                    Atelier Sélène
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Right Scrolling 4-Stage Process Cards */}
          <div className="space-y-6 lg:col-span-7">
            {SAVOIR_FAIRE_STAGES.map((stage) => (
              <div
                key={stage.number}
                className="sf-stage-card group border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-7 transition-all duration-500 hover:border-[var(--accent)] hover:bg-[var(--bg-hover)] sm:p-10"
              >
                <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[var(--border-subtle)] pb-5">
                  <div className="flex items-center gap-4">
                    <span className="font-serif-editorial text-3xl font-light text-[var(--accent-bright)] italic sm:text-4xl">
                      {stage.number}
                    </span>
                    <span className="font-sans-ui text-[10px] font-semibold tracking-[0.28em] text-[var(--text-muted)] uppercase">
                      {stage.kicker}
                    </span>
                  </div>
                  <span className="rounded-full border border-[var(--border-gold)] bg-[var(--bg-page)]/80 px-3.5 py-1 font-sans-ui text-[9px] font-medium tracking-[0.22em] text-[var(--accent-bright)] uppercase">
                    {stage.metric}
                  </span>
                </div>

                <h3 className="font-serif-editorial mt-6 text-2xl font-normal text-[var(--text-primary)] transition-colors group-hover:text-[var(--accent-bright)] sm:text-3xl">
                  {stage.title}
                </h3>
                <p className="font-sans-ui mt-3 text-sm leading-relaxed font-light text-[var(--text-secondary)] sm:text-base">
                  {stage.description}
                </p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
