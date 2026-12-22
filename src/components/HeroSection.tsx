import React, { useCallback, useEffect, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { DharmachakraSVG, LotusFlowerSVG } from './BuddhistMotifs';
import { ScratchDateHearts } from './ScratchDateHearts';
import { VENUE_DATA } from '../data/weddingData';

const HERO_ASSETS = {
  backdrop: '/src/assets/images/royal_wedding_backdrop_1797768120397.jpg',
  buddha: '/src/assets/images/buddha_lotus_hero_1797768120172.jpg',
  ashoka: '/src/assets/images/ashoka_pillar_gold_1797768121901.jpg',
  ambedkar: '/assets/aistudio/dr-ambedkar-color.png',
} as const;

type HeroSlideId = 'buddha' | 'ambedkar' | 'invitation';

const HERO_SLIDES: { id: HeroSlideId; durationMs: number }[] = [
  { id: 'buddha', durationMs: 3400 },
  { id: 'ambedkar', durationMs: 3800 },
  { id: 'invitation', durationMs: 4400 },
];

const FlourishDivider: React.FC<{ className?: string; delay?: number; reduced?: boolean | null }> = ({
  className = '',
  delay = 0.14,
  reduced = false,
}) => (
  <motion.svg
    viewBox="0 0 240 22"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    initial={{ opacity: 0, scaleX: 0.45 }}
    animate={{ opacity: 1, scaleX: 1 }}
    transition={{ duration: reduced ? 0 : 0.7, delay: reduced ? 0 : delay, ease: [0.16, 1, 0.3, 1] }}
    className={`h-4 w-48 sm:w-64 ${className}`}
    aria-hidden="true"
  >
    <path d="M4 11H90" stroke="url(#flourishGoldL4)" strokeWidth="1.25" strokeLinecap="round" />
    <path d="M150 11H236" stroke="url(#flourishGoldR4)" strokeWidth="1.25" strokeLinecap="round" />
    <path
      d="M120 2.5C113 7 111.5 13 120 19.5C128.5 13 127 7 120 2.5Z"
      fill="#D4AF65"
      fillOpacity="0.4"
      stroke="#9C7328"
      strokeWidth="1.15"
    />
    <path d="M101 11L109 6.5L112 11L109 15.5L101 11Z" fill="#B8903D" />
    <path d="M139 11L131 6.5L128 11L131 15.5L139 11Z" fill="#B8903D" />
    <circle cx="94" cy="11" r="1.6" fill="#9C7328" />
    <circle cx="146" cy="11" r="1.6" fill="#9C7328" />
    <defs>
      <linearGradient id="flourishGoldL4" x1="4" y1="11" x2="90" y2="11" gradientUnits="userSpaceOnUse">
        <stop stopColor="#D4AF65" stopOpacity="0" />
        <stop offset="1" stopColor="#9C7328" />
      </linearGradient>
      <linearGradient id="flourishGoldR4" x1="150" y1="11" x2="236" y2="11" gradientUnits="userSpaceOnUse">
        <stop stopColor="#9C7328" />
        <stop offset="1" stopColor="#D4AF65" stopOpacity="0" />
      </linearGradient>
    </defs>
  </motion.svg>
);

const MobileCornerGarland: React.FC<{ side: 'left' | 'right' }> = ({ side }) => (
  <svg
    viewBox="0 0 120 160"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    aria-hidden="true"
    className={`pointer-events-none absolute top-0 z-[2] h-24 w-16 sm:h-32 sm:w-24 md:hidden ${
      side === 'right' ? 'right-0 -scale-x-100' : 'left-0'
    }`}
  >
    <path d="M4 4C36 6 66 22 88 48" stroke="#1B4B8A" strokeWidth="1.6" strokeOpacity="0.7" />
    <path d="M4 12C22 38 30 72 24 110" stroke="#A68238" strokeWidth="1.4" strokeOpacity="0.75" />
    <path d="M14 26C24 20 34 22 36 30C28 36 18 34 14 26Z" fill="#1B4B8A" fillOpacity="0.78" />
    <path d="M42 20C50 12 60 14 62 22C54 28 44 26 42 20Z" fill="#1B4B8A" fillOpacity="0.58" />
    <path d="M10 56C18 48 28 50 30 58C22 64 12 62 10 56Z" fill="#D4AF65" fillOpacity="0.82" />
    <path d="M22 84C28 76 36 78 38 86C30 90 24 88 22 84Z" fill="#1B4B8A" fillOpacity="0.5" />
    <line x1="66" y1="26" x2="66" y2="66" stroke="#A68238" strokeWidth="1" strokeDasharray="2 2" />
    <path
      d="M60 76C60 70 62.5 66 66 66C69.5 66 72 70 72 76H60Z"
      fill="#D4AF65"
      stroke="#8C6B28"
      strokeWidth="0.9"
    />
    <circle cx="66" cy="78" r="2.2" fill="#8C6B28" />
    <line x1="42" y1="16" x2="42" y2="92" stroke="#A68238" strokeWidth="0.9" strokeDasharray="2 2" />
    <circle cx="42" cy="95" r="3.8" fill="#E8C984" stroke="#8C6B28" strokeWidth="0.9" />
  </svg>
);

const MobileBottomCorner: React.FC<{ side: 'left' | 'right' }> = ({ side }) => (
  <svg
    viewBox="0 0 80 80"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    aria-hidden="true"
    className={`pointer-events-none absolute bottom-2.5 z-[2] h-10 w-10 md:hidden ${
      side === 'right' ? 'right-2.5 -scale-x-100' : 'left-2.5'
    }`}
  >
    <path d="M6 12V74H68" stroke="#A68238" strokeOpacity="0.55" strokeWidth="1.2" />
    <path d="M12 28V68H52" stroke="#1B4B8A" strokeOpacity="0.4" strokeWidth="0.9" />
    <path d="M14 54C24 46 32 52 24 62C16 64 12 60 14 54Z" fill="#D4AF65" fillOpacity="0.55" />
    <circle cx="12" cy="68" r="2.5" fill="#1B4B8A" fillOpacity="0.65" />
  </svg>
);

export const HeroSection: React.FC = () => {
  const prefersReducedMotion = useReducedMotion();
  const [activeSlideIndex, setActiveSlideIndex] = useState(0);
  const [cycleKey, setCycleKey] = useState(0);
  const [imgErrors, setImgErrors] = useState<Record<string, boolean>>({});

  useEffect(() => {
    Object.values(HERO_ASSETS).forEach((src) => {
      const img = new Image();
      img.decoding = 'sync';
      img.src = src;
    });
  }, []);

  useEffect(() => {
    if (prefersReducedMotion) return;
    const duration = HERO_SLIDES[activeSlideIndex].durationMs;
    const timer = window.setTimeout(() => {
      setActiveSlideIndex((prev) => (prev + 1) % HERO_SLIDES.length);
      setCycleKey((k) => k + 1);
    }, duration);
    return () => window.clearTimeout(timer);
  }, [activeSlideIndex, prefersReducedMotion]);

  const markError = useCallback((key: string) => {
    setImgErrors((prev) => ({ ...prev, [key]: true }));
  }, []);

  const activeSlide = HERO_SLIDES[activeSlideIndex];

  return (
    <>
      <section
        id="hero"
        aria-label="Sacred Buddhist wedding invitation opening"
        className="relative isolate flex h-[448px] flex-col justify-center overflow-hidden border-b-2 border-[#D4AF65]/80 bg-[#FFFDF7] text-[#071B3A] sm:h-[560px] md:h-[600px]"
      >
        {/* Seamless Hidden Eager Preloader for Zero-Delay Portrait Switch */}
        <div className="pointer-events-none sr-only" aria-hidden="true">
          <img src={HERO_ASSETS.ambedkar} alt="" loading="eager" decoding="sync" />
          <img src={HERO_ASSETS.ashoka} alt="" loading="eager" decoding="sync" />
        </div>

        {/* Luminous Warm Ivory Silk Paper Base */}
        <div
          className="pointer-events-none absolute inset-0"
          aria-hidden="true"
          style={{
            backgroundImage:
              'radial-gradient(ellipse at 50% 42%, rgba(255,253,247,1) 0%, rgba(252,245,230,0.95) 54%, rgba(240,227,196,0.92) 100%)',
          }}
        />

        {/* Soft Ethereal Celestial Sunburst Rays (Exact 12-Ray Seamless 360°) */}
        <div
          className="pointer-events-none absolute inset-0 opacity-55"
          aria-hidden="true"
          style={{
            backgroundImage:
              'repeating-conic-gradient(from -15deg at 50% 46%, transparent 0deg, transparent 8deg, rgba(212,175,101,0.12) 15deg, transparent 22deg, transparent 30deg)',
            maskImage:
              'radial-gradient(ellipse at 50% 46%, rgba(0,0,0,0.95) 0%, rgba(0,0,0,0.45) 58%, transparent 88%)',
            WebkitMaskImage:
              'radial-gradient(ellipse at 50% 46%, rgba(0,0,0,0.95) 0%, rgba(0,0,0,0.45) 58%, transparent 88%)',
          }}
        />

        {/* Ornate Royal-Blue & Antique-Gold Floral Border Backdrop */}
        {!imgErrors.backdrop && (
          <img
            src={HERO_ASSETS.backdrop}
            alt=""
            aria-hidden="true"
            referrerPolicy="no-referrer"
            loading="eager"
            decoding="sync"
            onError={() => markError('backdrop')}
            className="pointer-events-none absolute inset-0 hidden h-full w-full object-cover object-center opacity-95 md:block"
          />
        )}

        {/* Balanced Royal Garlands & Corners on Mobile Viewports */}
        <MobileCornerGarland side="left" />
        <MobileCornerGarland side="right" />
        <MobileBottomCorner side="left" />
        <MobileBottomCorner side="right" />

        {/* Regal Double-Line Inner Silk Frame */}
        <div
          className="pointer-events-none absolute inset-2.5 z-[2] rounded-sm border border-[#D4AF65]/45 sm:inset-5 md:inset-x-10 md:inset-y-5 md:border-[#D4AF65]/28"
          aria-hidden="true"
        />

        {/* Golden Silk Light Sweep Transition */}
        {!prefersReducedMotion && (
          <div
            key={`sweep-${cycleKey}`}
            aria-hidden="true"
            className="animate-silk-shimmer pointer-events-none absolute inset-y-0 left-0 z-[4] w-1/3 bg-gradient-to-r from-transparent via-[#F7E5B4]/50 to-transparent"
          />
        )}

        {/* Soft Ivory Bottom Mist for Effortless Legibility */}
        <div
          className="pointer-events-none absolute inset-x-0 bottom-0 z-[2] h-28 bg-gradient-to-t from-[#FFFDF7]/94 via-[#FFFDF7]/46 to-transparent"
          aria-hidden="true"
        />

        {/* Clean Centered Fade Stage (Zero Top Gap, No Overlapping Slides) */}
        <div className="relative z-10 mx-auto flex w-full max-w-5xl items-center justify-center px-5 py-4 text-center sm:px-10 sm:py-6">
          <AnimatePresence mode="wait" initial={false}>
            {activeSlide.id === 'buddha' && (
              <motion.div
                key={`slide-buddha-${cycleKey}`}
                initial={{ opacity: 0, scale: 0.98, y: 6 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 1.01, y: -4 }}
                transition={{ duration: prefersReducedMotion ? 0 : 0.45, ease: [0.16, 1, 0.3, 1] }}
                className="flex w-full flex-col items-center"
              >
                <motion.p
                  initial={{ opacity: 0, y: -8 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: prefersReducedMotion ? 0 : 0.55, delay: prefersReducedMotion ? 0 : 0.08 }}
                  className="font-devanagari text-[1.55rem] font-bold tracking-wide text-[#0F3568] drop-shadow-[0_1px_0_rgba(255,255,255,0.95)] sm:text-4xl"
                >
                  ॥ नमो बुद्धाय ॥
                </motion.p>
                <FlourishDivider className="mt-1 sm:mt-1.5" delay={0.12} reduced={prefersReducedMotion} />

                <div className="relative my-2 flex items-center justify-center sm:my-3.5">
                  <div
                    className="animate-aura-pulse pointer-events-none absolute h-[230px] w-[230px] rounded-full bg-[radial-gradient(circle,rgba(232,193,108,0.52)_0%,rgba(232,193,108,0.18)_46%,transparent_72%)] sm:h-[345px] sm:w-[345px]"
                    aria-hidden="true"
                  />
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute h-[246px] w-[246px] rounded-full border border-[#D4AF65]/30 sm:h-[365px] sm:w-[365px]"
                  />
                  <DharmachakraSVG className="animate-spin-dharma pointer-events-none absolute h-[236px] w-[236px] opacity-22 sm:h-[355px] sm:w-[355px]" />

                  {!imgErrors.buddha ? (
                    <img
                      src={HERO_ASSETS.buddha}
                      alt="Lord Gautama Buddha meditating peacefully on a blooming pink lotus flower"
                      referrerPolicy="no-referrer"
                      loading="eager"
                      decoding="sync"
                      onError={() => markError('buddha')}
                      className={`relative z-10 h-[238px] w-auto max-w-[82vw] object-contain mix-blend-multiply [mask-image:radial-gradient(ellipse_at_center,black_58%,transparent_96%)] sm:h-[315px] md:h-[345px] ${
                        prefersReducedMotion ? '' : 'animate-ken-burns'
                      }`}
                    />
                  ) : (
                    <div className="relative z-10 flex h-56 w-52 flex-col items-center justify-center rounded-t-full border border-[#D4AF65]/50 bg-[#FFF9ED] p-6 text-[#0F3568]">
                      <LotusFlowerSVG className="h-14 w-20 text-[#B8903D]" />
                      <p className="mt-3 font-devanagari text-xl font-semibold">तथागत गौतम बुद्ध</p>
                    </div>
                  )}
                </div>

                <motion.p
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: prefersReducedMotion ? 0 : 0.6, delay: prefersReducedMotion ? 0 : 0.16 }}
                  className="font-devanagari text-[1.8rem] font-bold tracking-wide text-[#0F3568] drop-shadow-[0_1px_0_rgba(255,255,255,0.95)] sm:text-4xl md:text-5xl"
                >
                  भवतु सब्ब मंगलम
                </motion.p>
                <p className="mt-1 font-serif text-xs font-semibold uppercase tracking-[0.26em] text-[#8C6B28] sm:mt-1.5 sm:text-sm">
                  Tushar &amp; Sakshi
                </p>
              </motion.div>
            )}

            {activeSlide.id === 'ambedkar' && (
              <motion.div
                key={`slide-ambedkar-${cycleKey}`}
                initial={{ opacity: 0, scale: 0.98, y: 6 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 1.01, y: -4 }}
                transition={{ duration: prefersReducedMotion ? 0 : 0.45, ease: [0.16, 1, 0.3, 1] }}
                className="flex w-full flex-col items-center"
              >
                {!imgErrors.ashoka && (
                  <img
                    src={HERO_ASSETS.ashoka}
                    alt="Golden Ashoka Lion Capital emblem"
                    referrerPolicy="no-referrer"
                    loading="eager"
                    decoding="sync"
                    onError={() => markError('ashoka')}
                    className="h-10 w-10 object-contain mix-blend-multiply sm:h-14 sm:w-14"
                  />
                )}

                <motion.p
                  initial={{ opacity: 0, y: -8 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: prefersReducedMotion ? 0 : 0.55, delay: prefersReducedMotion ? 0 : 0.08 }}
                  className="mt-0.5 font-devanagari text-[1.55rem] font-bold tracking-wide text-[#0F3568] drop-shadow-[0_1px_0_rgba(255,255,255,0.95)] sm:mt-1 sm:text-4xl"
                >
                  ॥ जय भीम ॥
                </motion.p>
                <FlourishDivider className="mt-1" delay={0.12} reduced={prefersReducedMotion} />

                <div className="relative my-2 flex items-center justify-center sm:my-3.5">
                  <div
                    className="animate-aura-pulse pointer-events-none absolute h-[222px] w-[222px] rounded-full bg-[radial-gradient(circle,rgba(232,193,108,0.48)_0%,rgba(27,75,138,0.14)_52%,transparent_74%)] sm:h-[345px] sm:w-[345px]"
                    aria-hidden="true"
                  />
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute h-[238px] w-[238px] rounded-full border border-[#D4AF65]/30 sm:h-[365px] sm:w-[365px]"
                  />
                  <DharmachakraSVG className="animate-spin-dharma pointer-events-none absolute h-[228px] w-[228px] opacity-25 sm:h-[355px] sm:w-[355px]" />

                  <div className="relative z-10 rounded-t-full border-2 border-[#C89D48] bg-gradient-to-b from-[#FFFDF7] via-[#F7E8C6] to-[#E3C88E] p-1.5 shadow-[0_22px_52px_rgba(15,53,104,0.26)]">
                    <div className="relative h-[202px] w-[164px] overflow-hidden rounded-t-full border border-[#123D75]/45 bg-[#0C1D33] sm:h-[282px] sm:w-[230px] md:h-[294px] md:w-[240px]">
                      {!imgErrors.ambedkar ? (
                        <img
                          src={HERO_ASSETS.ambedkar}
                          alt="Color portrait of Vishwaratna Dr. Babasaheb Ambedkar"
                          referrerPolicy="no-referrer"
                          loading="eager"
                          decoding="sync"
                          onError={() => markError('ambedkar')}
                          style={{ objectPosition: '50% 18%' }}
                          className={`h-full w-full object-cover brightness-[1.04] contrast-[1.05] saturate-[1.08] ${
                            prefersReducedMotion ? '' : 'animate-ken-burns'
                          }`}
                        />
                      ) : (
                        <div className="flex h-full w-full flex-col items-center justify-center p-4 text-[#FFF9ED]">
                          <p className="font-devanagari text-xl font-semibold">डॉ. बाबासाहेब आंबेडकर</p>
                        </div>
                      )}
                      <div
                        className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#071B3A]/45 via-transparent to-[#D4AF65]/10"
                        aria-hidden="true"
                      />
                    </div>
                  </div>
                </div>

                <motion.div
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: prefersReducedMotion ? 0 : 0.6, delay: prefersReducedMotion ? 0 : 0.16 }}
                  className="text-center"
                >
                  <p className="font-devanagari text-xs font-semibold tracking-wider text-[#8C6B28] sm:text-lg">
                    प्रज्ञा · शील · करुणा
                  </p>
                  <p className="mt-0.5 font-devanagari text-[1.75rem] font-bold tracking-wide text-[#0F3568] drop-shadow-[0_1px_0_rgba(255,255,255,0.95)] sm:text-4xl md:text-5xl">
                    सविनय जय भीम
                  </p>
                </motion.div>
                <p className="mt-1 font-serif text-xs font-semibold uppercase tracking-[0.26em] text-[#8C6B28] sm:mt-1.5 sm:text-sm">
                  Tushar &amp; Sakshi
                </p>
              </motion.div>
            )}

            {activeSlide.id === 'invitation' && (
              <motion.div
                key={`slide-invitation-${cycleKey}`}
                initial={{ opacity: 0, scale: 0.98, y: 6 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 1.01, y: -4 }}
                transition={{ duration: prefersReducedMotion ? 0 : 0.45, ease: [0.16, 1, 0.3, 1] }}
                className="flex w-full flex-col items-center py-6 sm:py-10"
              >
                <LotusFlowerSVG className="mb-3 h-9 w-14 text-[#B8903D]" />
                <p className="font-devanagari text-3xl font-bold text-[#0F3568] drop-shadow-[0_1px_0_rgba(255,255,255,0.95)] sm:text-4xl md:text-5xl">
                  सस्नेह निमंत्रण
                </p>
                <FlourishDivider className="my-2.5" delay={0.14} reduced={prefersReducedMotion} />

                <p className="font-serif text-lg italic text-[#123D75] sm:text-2xl">
                  Together with Our Families
                </p>

                <h1 className="mt-2 whitespace-nowrap font-serif text-[clamp(1.75rem,8vw,5.2rem)] font-bold leading-[1.04] tracking-[0.04em] text-[#071B3A] drop-shadow-[0_2px_0_rgba(255,255,255,0.85)]">
                  TUSHAR{' '}
                  <span className="bg-gradient-to-b from-[#D4AF65] via-[#A67C2E] to-[#7D5B1C] bg-clip-text font-normal italic text-transparent">
                    &amp;
                  </span>{' '}
                  SAKSHI
                </h1>

                <p className="mx-auto mt-3 max-w-xl font-serif text-lg font-medium leading-snug text-[#123D75] sm:text-2xl">
                  Joyfully Invite You to Celebrate Their Wedding
                </p>

                <p className="mt-3 text-xs font-semibold tracking-wide text-[#8C6B28] sm:text-sm">
                  {VENUE_DATA.primaryName} · Kiwale, Pune
                </p>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </section>

      {/* Red Heart Split-Open Scratch-to-Reveal Wedding Date */}
      <ScratchDateHearts />

      {/* Refined Wedding Summary Strip Below Hero */}
      <div className="mx-auto mt-8 grid w-full max-w-6xl grid-cols-1 gap-3.5 px-4 pb-12 sm:mt-10 sm:grid-cols-3 sm:gap-5 sm:px-6 sm:pb-16">
        <div className="relative overflow-hidden rounded-2xl border border-[#D4AF65]/40 bg-gradient-to-b from-[#0E2E5E]/90 to-[#071B3A]/90 px-5 py-6 text-center shadow-[0_16px_38px_rgba(0,0,0,0.22)] backdrop-blur-sm transition-all duration-300 hover:-translate-y-1 hover:border-[#E8C984]/70">
          <div className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-transparent via-[#D4AF65] to-transparent" />
          <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#E8C984]">Nanmukh Ceremony</p>
          <p className="mt-1.5 font-serif text-lg sm:text-xl font-semibold text-[#FFF9ED]">
            Saturday, 13 Feb 2027 · 5:30 PM
          </p>
          <p className="mt-1 text-xs text-[#FFF9ED]/75">Sant Tukaram Lawns, Dehu</p>
        </div>
        <div className="relative overflow-hidden rounded-2xl border border-[#D4AF65]/40 bg-gradient-to-b from-[#0E2E5E]/90 to-[#071B3A]/90 px-5 py-6 text-center shadow-[0_16px_38px_rgba(0,0,0,0.22)] backdrop-blur-sm transition-all duration-300 hover:-translate-y-1 hover:border-[#E8C984]/70">
          <div className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-transparent via-[#D4AF65] to-transparent" />
          <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#E8C984]">Mangal Parinay</p>
          <p className="mt-1.5 font-serif text-lg sm:text-xl font-semibold text-[#FFF9ED]">
            Sunday, 14 Feb 2027 · 6:05 PM
          </p>
          <p className="mt-1 text-xs text-[#FFF9ED]/75">Sakshagandha at 5:30 PM</p>
        </div>
        <div className="relative overflow-hidden rounded-2xl border border-[#D4AF65]/40 bg-gradient-to-b from-[#0E2E5E]/90 to-[#071B3A]/90 px-5 py-6 text-center shadow-[0_16px_38px_rgba(0,0,0,0.22)] backdrop-blur-sm transition-all duration-300 hover:-translate-y-1 hover:border-[#E8C984]/70">
          <div className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-transparent via-[#D4AF65] to-transparent" />
          <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#E8C984]">Wedding Venue</p>
          <p className="mt-1.5 font-serif text-lg sm:text-xl font-semibold text-[#FFF9ED]">
            {VENUE_DATA.primaryName}
          </p>
          <p className="mt-1 text-xs text-[#FFF9ED]/75">{VENUE_DATA.primaryShort}</p>
        </div>
      </div>
    </>
  );
};
