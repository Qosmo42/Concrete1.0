import { useEffect, useRef } from 'react';
import gsap from 'gsap';
import { ArrowDown, ArrowUpRight, Sparkles } from 'lucide-react';
import { handleImageFallback } from '../data/collections';

interface HeroSectionProps {
  ready: boolean;
  onExploreAtelier: () => void;
  theme: 'dark' | 'light';
}

export function HeroSection({ ready, onExploreAtelier, theme }: HeroSectionProps) {
  const themeRef = useRef(theme);
  themeRef.current = theme;
  const heroRef = useRef<HTMLElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const glowRef = useRef<HTMLDivElement>(null);

  // Subtle celestial starlight dust particles canvas
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let width = (canvas.width = window.innerWidth);
    let height = (canvas.height = window.innerHeight);

    const particles = Array.from({ length: 58 }, () => ({
      x: Math.random() * width,
      y: Math.random() * height,
      r: Math.random() * 1.45 + 0.35,
      vx: (Math.random() - 0.5) * 0.16,
      vy: (Math.random() - 0.5) * 0.16 - 0.05,
      alpha: Math.random() * 0.55 + 0.15,
      phase: Math.random() * Math.PI * 2,
      warm: Math.random() > 0.35,
    }));

    let rafId = 0;
    let frame = 0;

    const resize = () => {
      width = canvas.width = window.innerWidth;
      height = canvas.height = window.innerHeight;
    };
    window.addEventListener('resize', resize);

    const render = () => {
      ctx.clearRect(0, 0, width, height);
      frame += 0.014;
      for (const p of particles) {
        if (!prefersReduced) {
          p.x += p.vx;
          p.y += p.vy;
          if (p.x < 0) p.x = width;
          if (p.x > width) p.x = 0;
          if (p.y < 0) p.y = height;
          if (p.y > height) p.y = 0;
        }
        const twinkle = 0.55 + 0.45 * Math.sin(frame + p.phase);
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        const isLight = themeRef.current === 'light';
        ctx.fillStyle = p.warm
          ? isLight
            ? `rgba(143, 110, 57, ${p.alpha * twinkle * 0.85})`
            : `rgba(230, 207, 162, ${p.alpha * twinkle})`
          : isLight
            ? `rgba(169, 109, 94, ${p.alpha * twinkle * 0.65})`
            : `rgba(207, 218, 255, ${p.alpha * twinkle * 0.7})`;
        ctx.fill();
      }
      if (!prefersReduced) {
        rafId = requestAnimationFrame(render);
      }
    };

    render();

    return () => {
      window.removeEventListener('resize', resize);
      cancelAnimationFrame(rafId);
    };
  }, []);

  // Mouse-driven parallax spotlight & subtle frame tilt
  useEffect(() => {
    const hero = heroRef.current;
    if (!hero) return;

    const onMove = (e: MouseEvent) => {
      const rect = hero.getBoundingClientRect();
      const nx = (e.clientX - rect.left) / rect.width - 0.5;
      const ny = (e.clientY - rect.top) / rect.height - 0.5;

      if (glowRef.current) {
        glowRef.current.style.transform = `translate3d(${nx * 80}px, ${ny * 60}px, 0)`;
      }
      if (frameRef.current) {
        frameRef.current.style.transform = `perspective(1200px) rotateY(${nx * 4.5}deg) rotateX(${-ny * 4.5}deg) translate3d(${nx * -12}px, ${ny * -10}px, 0)`;
      }
    };

    hero.addEventListener('mousemove', onMove, { passive: true });
    return () => hero.removeEventListener('mousemove', onMove);
  }, []);

  // GSAP Masked Baseline Reveal
  useEffect(() => {
    if (!ready) return;
    const ctx = gsap.context(() => {
      gsap.fromTo(
        '.hero-line-inner',
        { yPercent: 112, opacity: 0 },
        {
          yPercent: 0,
          opacity: 1,
          duration: 1.2,
          stagger: 0.14,
          ease: 'power4.out',
        }
      );
      gsap.fromTo(
        '.hero-fade-in',
        { y: 24, opacity: 0 },
        {
          y: 0,
          opacity: 1,
          duration: 1,
          stagger: 0.1,
          delay: 0.35,
          ease: 'power3.out',
        }
      );
    }, heroRef);
    return () => ctx.revert();
  }, [ready]);

  return (
    <section
      id="top"
      ref={heroRef}
      data-nav-theme={theme}
      className="relative flex min-h-screen items-center overflow-hidden bg-[var(--bg-page)] pt-28 pb-20 text-[var(--text-primary)] transition-colors duration-700 sm:pt-32"
    >
      {/* Atmospheric Radial Burgundy-Plum & Champagne Glows */}
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            theme === 'light'
              ? 'radial-gradient(ellipse 75% 65% at 72% 40%, rgba(169,109,94,0.12) 0%, rgba(246,241,231,0) 68%), radial-gradient(ellipse 55% 55% at 22% 75%, rgba(143,110,57,0.11) 0%, rgba(246,241,231,0) 70%)'
              : 'radial-gradient(ellipse 75% 65% at 72% 40%, rgba(66,22,43,0.34) 0%, rgba(11,10,12,0) 68%), radial-gradient(ellipse 55% 55% at 22% 75%, rgba(16,51,38,0.22) 0%, rgba(11,10,12,0) 70%)',
        }}
      />

      {/* Breathing Halo & Mouse Spotlight */}
      <div
        ref={glowRef}
        className="pointer-events-none absolute top-1/2 left-1/2 h-[680px] w-[680px] -translate-x-1/2 -translate-y-1/2 transition-transform duration-700 ease-out"
      >
        <div
          className="animate-halo absolute top-1/2 left-1/2 h-full w-full rounded-full blur-[95px]"
          style={{
            background:
              theme === 'light'
                ? 'radial-gradient(circle, rgba(166,124,59,0.14) 0%, rgba(169,109,94,0.08) 45%, transparent 72%)'
                : 'radial-gradient(circle, rgba(201,167,109,0.22) 0%, rgba(207,160,147,0.12) 45%, transparent 72%)',
          }}
        />
      </div>

      {/* Frosted Architectural Glass Columns (Homage to Over the Moon) */}
      <div className="pointer-events-none absolute inset-y-0 left-[6%] hidden w-[18%] border-x border-[var(--border-subtle)] bg-[#42162b]/[0.05] backdrop-blur-[2px] lg:block" />
      <div className="pointer-events-none absolute inset-y-0 right-[6%] hidden w-[22%] border-x border-[var(--border-subtle)] bg-[#103326]/[0.05] backdrop-blur-[2px] lg:block" />

      {/* Architectural Horizontal Hairlines */}
      <div className="pointer-events-none absolute top-32 right-0 left-0 h-[1px] bg-[var(--border-subtle)]" />
      <div className="pointer-events-none absolute right-0 bottom-14 left-0 h-[1px] bg-[var(--border-subtle)]" />

      {/* Twinkling Celestial Dust Canvas */}
      <canvas
        ref={canvasRef}
        className="pointer-events-none absolute inset-0 h-full w-full"
      />

      {/* Translucent Editorial Watermark */}
      <div className="pointer-events-none absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 select-none">
        <span
          className={`font-serif-editorial text-[22vw] font-light tracking-[0.06em] whitespace-nowrap italic ${
            theme === 'light' ? 'text-[#8f6e39]/[0.05]' : 'text-white/[0.022]'
          }`}
        >
          Sélène
        </span>
      </div>

      <div className="relative z-10 mx-auto grid w-full max-w-[1440px] grid-cols-1 items-center gap-12 px-6 sm:px-10 lg:grid-cols-12 lg:gap-8">
        {/* Left Editorial Typography Stack */}
        <div className="lg:col-span-7">
          <div className="hero-fade-in mb-7 inline-flex items-center gap-3 rounded-full border border-[var(--border-gold)] bg-[var(--bg-surface)]/80 px-4 py-1.5 backdrop-blur-md">
            <span className="h-1.5 w-1.5 rounded-full bg-[var(--accent)]" />
            <span className="font-sans-ui text-[10px] font-medium tracking-[0.34em] text-[var(--accent-bright)] uppercase">
              High Jewellery Maison · Edition MMXXVI
            </span>
          </div>

          <h1 className="font-serif-editorial text-[clamp(3.3rem,7.2vw,6.8rem)] leading-[0.94] font-light tracking-[-0.02em] text-[var(--text-primary)]">
            <span className="block overflow-hidden pb-1">
              <span className="hero-line-inner block">Elegance,</span>
            </span>
            <span className="block overflow-hidden pb-1">
              <span className="hero-line-inner block">Crafted in</span>
            </span>
            <span className="block overflow-hidden pb-2">
              <span className="hero-line-inner text-metallic-shimmer block italic">
                Moonlight &amp; Gold.
              </span>
            </span>
          </h1>

          <p className="hero-fade-in mt-7 max-w-xl font-sans-ui text-sm leading-relaxed font-light tracking-wide text-[var(--text-secondary)] sm:text-base">
            True luxury is felt in stillness. From hand-painted gouache silhouettes in
            Place Vendôme to 18K champagne gold colliers set under 40x loupe—every
            creation captures fire without noise.
          </p>

          <div className="hero-fade-in mt-10 flex flex-wrap items-center gap-4 sm:gap-6">
            <a
              href="#collections"
              data-cursor="EXPLORE"
              className="btn-luxury btn-luxury-adaptive group inline-flex items-center gap-3 border border-[var(--border-gold)] bg-transparent px-7 py-4 font-sans-ui text-[11px] font-semibold tracking-[0.26em] text-[var(--text-primary)] uppercase"
            >
              <span>Discover Collections</span>
              <ArrowUpRight className="h-4 w-4 transition-transform duration-500 group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
            </a>

            <button
              type="button"
              onClick={onExploreAtelier}
              data-cursor="3D STUDIO"
              className="group inline-flex items-center gap-3 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)]/75 px-6 py-4 font-sans-ui text-[11px] font-medium tracking-[0.22em] text-[var(--accent-bright)] uppercase backdrop-blur-md transition-all duration-500 hover:border-[var(--accent)] hover:bg-[var(--bg-hover)]"
            >
              <Sparkles className="h-3.5 w-3.5 text-[var(--accent)] transition-transform duration-700 group-hover:rotate-90" />
              <span>Enter 3D Atelier</span>
            </button>
          </div>

          {/* Architectural Hero Metadata Ledger */}
          <div className="hero-fade-in mt-12 grid max-w-lg grid-cols-3 gap-6 border-t border-[var(--border-subtle)] pt-6">
            <div>
              <p className="font-serif-editorial text-2xl font-light text-[var(--accent-bright)]">
                18K
              </p>
              <p className="font-sans-ui mt-1 text-[9px] tracking-[0.26em] text-[var(--text-muted)] uppercase">
                Champagne Alloy
              </p>
            </div>
            <div>
              <p className="font-serif-editorial text-2xl font-light text-[var(--accent-bright)]">
                VVS1
              </p>
              <p className="font-sans-ui mt-1 text-[9px] tracking-[0.26em] text-[var(--text-muted)] uppercase">
                Natural Provenance
              </p>
            </div>
            <div>
              <p className="font-serif-editorial text-2xl font-light text-[var(--accent-bright)]">
                140h+
              </p>
              <p className="font-sans-ui mt-1 text-[9px] tracking-[0.26em] text-[var(--text-muted)] uppercase">
                Bench Craftsmanship
              </p>
            </div>
          </div>
        </div>

        {/* Right Framed Campaign Plate with Tilted Polaroid Note & L-Reticles */}
        <div className="relative flex justify-center lg:col-span-5 lg:justify-end">
          {/* Subtle Celestial Orbital Dashed Ring Behind Frame */}
          <svg
            viewBox="0 0 520 520"
            className="pointer-events-none absolute -inset-8 -z-0 hidden animate-[spin_46s_linear_infinite] text-[var(--accent)]/25 sm:block"
            fill="none"
          >
            <circle
              cx="260"
              cy="260"
              r="242"
              stroke="currentColor"
              strokeWidth="0.75"
              strokeDasharray="3 9"
            />
            <circle
              cx="260"
              cy="18"
              r="3"
              fill={theme === 'light' ? '#8f6e39' : '#e6cfa2'}
            />
          </svg>

          <div
            ref={frameRef}
            className="hero-fade-in reticle-frame specular-sheen group relative z-10 w-full max-w-[440px] transition-transform duration-300 ease-out"
          >
            {/* L-Shaped Reticle Brackets */}
            <span className="reticle-corner tl" />
            <span className="reticle-corner tr" />
            <span className="reticle-corner bl" />
            <span className="reticle-corner br" />

            <div className="relative aspect-[3/4] overflow-hidden border border-[var(--border-gold)] bg-[var(--bg-elevated)] p-3 shadow-2xl">
              <div className="relative h-full w-full overflow-hidden">
                <img
                  src="/images/hero-collar.jpg"
                  onError={(e) => handleImageFallback(e, '/images/hero-collar.jpg')}
                  alt="Maison Sélène Celestial Collier in 18K Champagne Gold"
                  className="h-full w-full scale-[1.03] object-cover object-center transition-transform duration-[1600ms] ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:scale-110"
                />
                <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#0b0a0c]/85 via-transparent to-[#0b0a0c]/20" />
              </div>

              {/* Bottom Plate Caption */}
              <div className="absolute right-6 bottom-6 left-6 flex items-end justify-between border-t border-white/15 pt-4">
                <div>
                  <p className="font-sans-ui text-[9px] tracking-[0.3em] text-[#c9a76d] uppercase">
                    Campaign Plate 01
                  </p>
                  <p className="font-serif-editorial mt-0.5 text-xl font-light text-[#f6f1e7] italic">
                    Collier L&apos;Étoile Nocturne
                  </p>
                </div>
                <span className="font-sans-ui text-[10px] tracking-[0.2em] text-[#e6cfa2]">
                  MMXXVI
                </span>
              </div>
            </div>

            {/* Tilted Frosted Editorial Stamp (Homage to Over the Moon Polaroid) */}
            <div className="pointer-events-none absolute -top-5 -left-4 hidden -rotate-6 border border-[var(--border-gold)] bg-[var(--bg-glass)] px-4 py-2.5 shadow-2xl backdrop-blur-md sm:block">
              <p className="font-script-crest text-xl text-[var(--accent-bright)]">
                Atelier Vendôme
              </p>
              <p className="font-sans-ui text-[8px] tracking-[0.32em] text-[var(--text-secondary)] uppercase">
                Signed Edition · No. 01/12
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Scroll Indicator */}
      <a
        href="#collections"
        className="hero-fade-in absolute bottom-6 left-1/2 hidden -translate-x-1/2 flex-col items-center gap-2 text-[var(--text-secondary)] transition-colors hover:text-[var(--accent-bright)] sm:flex"
      >
        <span className="font-sans-ui text-[9px] tracking-[0.36em] uppercase">
          Scroll to Discover
        </span>
        <ArrowDown className="h-3.5 w-3.5 animate-bounce text-[var(--accent)]" />
      </a>
    </section>
  );
}
