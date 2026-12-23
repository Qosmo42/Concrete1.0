import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { useLayoutEffect, useRef } from 'react';
import {
  PHONE_DISPLAY,
  PHONE_HREF,
  PRIMARY_BUTTON_CLASS,
  WHATSAPP_HREF,
} from '../data/siteData';
import { useI18n } from '../i18n';
import { Icon, RepairImage } from './Icon';

gsap.registerPlugin(ScrollTrigger);
// Mobile browsers resize the viewport as the address bar hides; refreshing
// ScrollTrigger on every resize causes visible jumps mid-scroll on phones.
ScrollTrigger.config({ ignoreMobileResize: true });

// Three equal-sized journey cards: 3 columns on phones, wider grid on larger screens.
const JOURNEY_CARDS = [
  {
    title: 'Pickup',
    caption: 'We collect your washer in Sharjah.',
    src: '/sharjah-repair/journey-pick-card.webp',
    alt: 'A washing machine strapped in a pickup truck while the technician and customer shake hands',
  },
  {
    title: 'Repair',
    caption: 'We find the fault and fix it after your approval.',
    src: '/sharjah-repair/journey-repair-card.webp',
    alt: 'A technician repairing an opened washing machine on a workbench in the workshop',
  },
  {
    title: 'Deliver',
    caption: 'We test it and bring it back to your home.',
    src: '/sharjah-repair/journey-deliver-card.webp',
    alt: 'A technician installing a washing machine in a home while the customer watches',
  },
];

export function HeroStory() {
  const { t } = useI18n();
  const rootRef = useRef<HTMLElement>(null);
  const stage1Ref = useRef<HTMLDivElement>(null);
  const heroTextRef = useRef<HTMLDivElement>(null);
  const heroInnerRef = useRef<HTMLDivElement>(null);
  const photoWrapRef = useRef<HTMLDivElement>(null);
  const photoInnerRef = useRef<HTMLDivElement>(null);
  const scrimRef = useRef<HTMLDivElement>(null);
  const overlayRef = useRef<HTMLDivElement>(null);
  const ctaGroupRef = useRef<HTMLDivElement>(null);
  const expCardRef = useRef<HTMLDivElement>(null);
  const introAnchorRef = useRef<HTMLSpanElement>(null);

  const stage2Ref = useRef<HTMLDivElement>(null);
  const showcaseRef = useRef<HTMLDivElement>(null);
  const repairParallaxRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const root = rootRef.current;
    const stage1 = stage1Ref.current;
    const stage2 = stage2Ref.current;
    if (!root || !stage1 || !stage2) return;

    const header = document.querySelector('header');
    const positionIntroAnchor = () => {
      const anchor = introAnchorRef.current;
      if (!anchor) return;
      const vh = window.innerHeight || 800;
      const travel = Math.max(420, stage1.offsetHeight - vh);
      anchor.style.top = `${Math.round(travel * 0.65)}px`;
    };

    positionIntroAnchor();

    const mm = gsap.matchMedia();

    const setupScene = (isMobile: boolean) => {
      const ctx = gsap.context(() => {
        // ─────────────────────────────────────────────────────────────────
        // Stage 1 Timeline: clean hero copy out → storefront image reveals
        // from below with a fade-in + slide-up, then CTAs & experience card
        // ─────────────────────────────────────────────────────────────────
        const tl1 = gsap.timeline({
          defaults: { ease: 'none' },
          scrollTrigger: {
            trigger: stage1,
            start: () => `top ${Math.round(header?.getBoundingClientRect().height ?? 0)}px`,
            end: 'bottom bottom',
            scrub: isMobile ? 0.2 : 0.6,
            invalidateOnRefresh: true,
            onRefresh: positionIntroAnchor,
            onUpdate: (self) => {
              // Toggle pointer events via direct DOM style (zero React re-render)
              const p = self.progress;
              if (heroTextRef.current) {
                heroTextRef.current.style.pointerEvents = p > 0.22 ? 'none' : 'auto';
              }
              if (ctaGroupRef.current) {
                ctaGroupRef.current.style.pointerEvents = p > 0.55 ? 'auto' : 'none';
              }
              if (overlayRef.current) {
                overlayRef.current.style.visibility = p > 0.46 ? 'visible' : 'hidden';
              }
            },
          },
        });

        // 1a. Hero headline & CTA glide upward and fade clear as the reveal starts
        tl1.fromTo(
          heroTextRef.current,
          { opacity: 1, y: 0 },
          { opacity: 0, y: -32, duration: 0.26, ease: 'power2.out' },
          0
        );

        // Distance from the sticky viewport top so the image peeks half-way up the screen
        const photoPeekOffset = () => {
          const vh = window.innerHeight || 800;
          const headerH = header?.getBoundingClientRect().height ?? 0;
          const width = window.innerWidth || 1024;
          const ratio = width < 600 ? 0.55 : width < 1024 ? 0.58 : 0.64;
          return Math.round(Math.max(vh * ratio - headerH, vh * 0.4));
        };

        // 1b. Storefront image peeks from below, then slides up to full-bleed as the hero clears
        tl1.fromTo(
          photoWrapRef.current,
          {
            scale: 0.97,
            y: () => photoPeekOffset(),
            transformOrigin: '50% 50%',
          },
          {
            scale: 1,
            y: 0,
            duration: 0.6,
            ease: 'power3.out',
          },
          0.08
        );

        // Subtle inner counter-scale for depth as the photo settles
        tl1.fromTo(
          photoInnerRef.current,
          { scale: 1.08 },
          { scale: 1, duration: 0.6, ease: 'power3.out' },
          0.08
        );

        // Soft contrast scrim deepens once the photo fills the viewport
        tl1.fromTo(
          scrimRef.current,
          { opacity: 0 },
          { opacity: 0.42, duration: 0.45, ease: 'power1.out' },
          0.25
        );
        tl1.to(
          scrimRef.current,
          { opacity: 0.56, duration: 0.22, ease: 'none' },
          0.8
        );

        // 1c. WhatsApp CTA & 50+ years card settle in during the hold
        tl1.fromTo(
          overlayRef.current,
          { opacity: 0 },
          { opacity: 1, duration: 0.2, ease: 'power2.out' },
          0.52
        );
        tl1.fromTo(
          ctaGroupRef.current,
          { y: 20, scale: 0.94 },
          { y: 0, scale: 1, duration: 0.2, ease: 'power2.out' },
          0.52
        );
        tl1.fromTo(
          expCardRef.current,
          { y: 24 },
          { y: 0, duration: 0.2, ease: 'power2.out' },
          0.54
        );
        // Hold the full-bleed scene cleanly through the end of Stage 1
        tl1.to({}, { duration: 0.2 }, 0.8);

        // ─────────────────────────────────────────────────────────────────
        // Stage 2 Timeline: Repair journey curtain, drum clip-path & image
        // ─────────────────────────────────────────────────────────────────
        const tl2 = gsap.timeline({
          defaults: { ease: 'none' },
          scrollTrigger: {
            trigger: stage2,
            start: 'top 85%',
            end: 'bottom bottom',
            scrub: isMobile ? 0.2 : 0.7,
            invalidateOnRefresh: true,
          },
        });

        // 2a. Floating Repair journey showcase rises smoothly into view
        tl2.fromTo(
          showcaseRef.current,
          { y: 40, scale: 0.92, opacity: 0.5 },
          { y: 0, scale: 1, opacity: 1, duration: 0.48, ease: 'power2.out' },
          0
        );

        // 2c. Gentle optical settle on the Repair journey visual (keeps all text uncropped)
        tl2.fromTo(
          repairParallaxRef.current,
          { scale: 1.04 },
          { scale: 1, duration: 0.54, ease: 'power2.out' },
          0.06
        );

        // Calm hold so the full Repair journey card stays readable before scrolling on
        tl2.to({}, { duration: 0.24 }, 0.76);
      }, root);

      return () => ctx.revert();
    };

    mm.add('(prefers-reduced-motion: no-preference) and (min-width: 1024px)', () =>
      setupScene(false)
    );
    mm.add(
      '(prefers-reduced-motion: no-preference) and (min-width: 600px) and (max-width: 1023px)',
      () => setupScene(false)
    );
    mm.add('(prefers-reduced-motion: no-preference) and (max-width: 599px)', () =>
      setupScene(true)
    );
    mm.add('(prefers-reduced-motion: reduce)', () => {
      if (photoWrapRef.current) {
        photoWrapRef.current.style.opacity = '1';
        photoWrapRef.current.style.transform = 'none';
      }
      if (overlayRef.current) {
        overlayRef.current.style.visibility = 'visible';
        overlayRef.current.style.opacity = '1';
      }
    });

    let refreshRaf = 0;
    const resizeObserver = new ResizeObserver(() => {
      if (refreshRaf) return;
      refreshRaf = window.requestAnimationFrame(() => {
        refreshRaf = 0;
        positionIntroAnchor();
        ScrollTrigger.refresh();
      });
    });
    if (header) resizeObserver.observe(header);
    if (heroInnerRef.current) resizeObserver.observe(heroInnerRef.current);

    let active = true;
    document.fonts?.ready?.then(() => {
      if (!active) return;
      positionIntroAnchor();
      ScrollTrigger.refresh();
    });

    return () => {
      active = false;
      if (refreshRaf) window.cancelAnimationFrame(refreshRaf);
      resizeObserver.disconnect();
      mm.revert();
    };
  }, []);

  return (
    <section ref={rootRef} aria-labelledby="hero-title" className="relative bg-white">
      {/* IMAGE 1 STAGE: Sticky hero heading + borderless GSAP ScrollTrigger storefront zoom */}
      <div
        ref={stage1Ref}
        className="relative h-[170svh] bg-white sm:h-[215svh] motion-reduce:h-auto"
      >
        <span
          ref={introAnchorRef}
          id="intro-container"
          aria-hidden="true"
          className="pointer-events-none absolute left-0 size-px motion-reduce:relative motion-reduce:top-0"
        />

        <div className="sticky top-0 h-[100svh] w-full overflow-hidden bg-white motion-reduce:relative motion-reduce:flex motion-reduce:h-auto motion-reduce:flex-col">
          {/* Hero Heading: centred, clean hero with only the headline & call button */}
          <div
            ref={heroTextRef}
            className="absolute inset-x-0 top-0 z-[3] flex h-[56%] items-center justify-center px-4 pt-[var(--header-h,64px)] will-change-[transform,opacity] motion-reduce:relative motion-reduce:h-auto motion-reduce:py-6 motion-reduce:opacity-100! motion-reduce:transform-none! sm:h-[62%]"
          >
            <div
              ref={heroInnerRef}
              className="mx-auto flex w-full max-w-[1040px] flex-col items-center text-center"
            >
              <h1
                id="hero-title"
                className="text-[clamp(30px,9.2vw,46px)] font-bold leading-[1.12] tracking-[-0.025em] min-[600px]:text-[58px] min-[600px]:leading-[1.08] min-[1024px]:text-[82px] min-[1024px]:leading-[1.06] [@media(max-height:760px)]:text-[clamp(26px,7.2vw,48px)] short-landscape:text-[clamp(24px,4.8vw,44px)]! motion-safe:animate-[hero-fade-up_0.8s_cubic-bezier(0.16,1,0.3,1)_0.12s_both]"
              >
                <span className="block text-[0.88em] text-[#0b57d0]">{t('50+ years')}</span>
                <span className="block text-[1.08em] leading-[1.06] text-[#111827] min-[600px]:text-[1.1em] min-[600px]:leading-[1.03]">
                  {t('Washing machine')}
                </span>
                <span className="block text-[0.94em] text-[#111827]">{t('Repair in Sharjah')}</span>
              </h1>

              <div className="mt-4 flex flex-wrap items-center justify-center gap-2 sm:mt-6 sm:gap-3 [@media(max-height:760px)]:mt-3 short-landscape:mt-2.5! motion-safe:animate-[hero-fade-up_0.8s_cubic-bezier(0.16,1,0.3,1)_0.32s_both]">
                <a
                  href={PHONE_HREF}
                  className={`${PRIMARY_BUTTON_CLASS} min-h-10 gap-1.5 px-4 text-xs whitespace-nowrap sm:min-h-11 sm:gap-2 sm:px-5 sm:text-sm`}
                >
                  <Icon name="phone" size={16} /> {t('Call to book')}
                </a>
              </div>

              <a
                href="#services"
                className="sr-only focus:not-sr-only focus:absolute focus:bottom-1 focus:z-20 focus:inline-flex focus:min-h-11 focus:items-center focus:rounded-md focus:bg-white focus:px-3 focus:text-[#0b57d0]"
              >
                {t('Skip the scroll animation')}
              </a>
            </div>
          </div>

          {/* Borderless storefront image: hidden until the user scrolls, then fades in and slides up */}
          <div
            ref={photoWrapRef}
            style={{
              backfaceVisibility: 'hidden',
              contain: 'layout style paint',
              transform: 'translate3d(0, 55vh, 0) scale(0.97)',
            }}
            className="pointer-events-none absolute inset-0 z-[2] overflow-hidden will-change-[transform,opacity] motion-reduce:relative motion-reduce:h-[clamp(18rem,50svh,34rem)] motion-reduce:opacity-100! motion-reduce:transform-none!"
          >
            <div
              ref={photoInnerRef}
              style={{ backfaceVisibility: 'hidden' }}
              className="absolute inset-0 will-change-transform motion-reduce:transform-none!"
            >
              <RepairImage
                name="hero-fazal-storefront"
                small="hero-fazal-storefront-sm"
                alt="Fazal A/C Shop in Sharjah, with its yellow sign above the entrance"
                className="size-full object-cover object-[50%_18%] sm:object-[50%_12%]"
                width={1344}
                height={756}
                fetchPriority="high"
                eager
              />
            </div>

            <div
              ref={scrimRef}
              aria-hidden="true"
              style={{ opacity: 0 }}
              className="absolute inset-0 bg-gradient-to-t from-[#0b1b30]/75 via-[#0b1b30]/18 to-[#0b1b30]/10 will-change-[opacity] motion-reduce:opacity-40!"
            />
          </div>

          {/* Overlays revealed cleanly as Image 1 fills viewport */}
          <div
            ref={overlayRef}
            style={{ opacity: 0, visibility: 'hidden' }}
            className="pointer-events-none absolute inset-0 z-[3] will-change-[opacity] motion-reduce:static motion-reduce:visible! motion-reduce:opacity-100!"
          >
            <div
              ref={ctaGroupRef}
              className="pointer-events-none absolute top-[54%] left-1/2 flex -translate-x-1/2 -translate-y-1/2 items-center justify-center sm:top-1/2 short-landscape:top-[46%]! motion-reduce:static motion-reduce:mx-auto motion-reduce:my-5 motion-reduce:pointer-events-auto motion-reduce:transform-none!"
            >
              <a
                href={WHATSAPP_HREF}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={t('Chat on WhatsApp at {phone}', { phone: PHONE_DISPLAY })}
                className="inline-flex min-h-11 items-center justify-center gap-2 rounded-full bg-[#16a34a] px-5 text-sm font-semibold whitespace-nowrap text-white shadow-xl ring-2 ring-white/90 transition-colors hover:bg-[#15803d] sm:min-h-12 sm:px-6 sm:text-base"
              >
                <Icon name="whatsapp" size={18} /> {t('WhatsApp')}
              </a>
            </div>

            <div
              ref={expCardRef}
              className="pointer-events-auto absolute inset-x-3 bottom-4 rounded-2xl bg-white/95 p-3.5 text-center shadow-xl backdrop-blur-sm will-change-transform sm:inset-x-auto sm:bottom-8 sm:start-8 sm:p-6 sm:text-start lg:bottom-12 lg:start-14 short-landscape:bottom-3! motion-reduce:static motion-reduce:mx-4 motion-reduce:mb-6 motion-reduce:transform-none!"
            >
              <p className="text-sm font-semibold text-[#0b57d0] sm:text-lg">
                {t('50+ years of repair experience')}
              </p>
              <p className="mt-1 text-xs text-[#3c4043] sm:text-sm [@media(max-height:360px)]:hidden">
                {t('80%+ customer satisfaction · Flexible pickup and return')}
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* IMAGE 2 STAGE: Repair journey showcase — full-width cards stacked on phones, sticky grid on larger screens */}
      <div
        ref={stage2Ref}
        className="relative z-[4] bg-white sm:h-[185svh] motion-reduce:h-auto"
      >
        <div className="relative grid place-items-center overflow-hidden bg-white px-3 pt-4 pb-10 sm:sticky sm:top-0 sm:h-[100svh] sm:px-8 sm:pt-[calc(var(--header-h,64px)+1rem)] sm:pb-8 motion-reduce:relative motion-reduce:h-auto motion-reduce:min-h-[min(55svh,36rem)] motion-reduce:py-12">
          <div
            ref={showcaseRef}
            style={{ backfaceVisibility: 'hidden' }}
            className="relative w-full max-w-[420px] overflow-hidden rounded-2xl border border-[#e3eaf3] bg-white p-2.5 shadow-[0_18px_48px_rgba(20,43,71,0.12)] will-change-[transform,opacity] sm:max-w-[880px] sm:rounded-[28px] sm:p-6 motion-reduce:transform-none! motion-reduce:opacity-100!"
          >
            <div
              ref={repairParallaxRef}
              style={{ backfaceVisibility: 'hidden' }}
              className="flex w-full flex-col will-change-transform motion-reduce:transform-none!"
            >
              <div className="flex shrink-0 items-center justify-between gap-2 px-1 pb-2 sm:pb-4">
                <span className="text-[18px] font-bold leading-none tracking-[-0.02em] text-[#0f172a] sm:text-[26px]">
                  {t('Repair journey')}
                </span>
                <span className="whitespace-nowrap text-[12px] font-medium text-[#0b57d0] sm:text-base">
                  {t('Pickup to payment')}
                </span>
              </div>

              <ol className="grid grid-cols-1 gap-3 sm:grid-cols-3 sm:gap-4">
                {JOURNEY_CARDS.map((card) => (
                  <li
                    key={card.title}
                    className="relative overflow-hidden rounded-2xl bg-[#e8edf3]"
                  >
                    <img
                      src={card.src}
                      alt={card.alt}
                      loading="lazy"
                      decoding="async"
                      width={640}
                      height={640}
                      referrerPolicy="no-referrer"
                      className="block aspect-[16/10] w-full object-cover sm:aspect-[4/5]"
                    />
                    <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#0b1b30]/88 via-[#0b1b30]/35 to-transparent px-3 pt-8 pb-2.5 sm:px-4 sm:pt-10 sm:pb-3.5">
                      <p className="text-[15px] leading-tight font-semibold text-white sm:text-xl">
                        {t(card.title)}
                      </p>
                      <p className="mt-0.5 text-[12.5px] leading-snug text-white/85 sm:text-sm">
                        {t(card.caption)}
                      </p>
                    </div>
                  </li>
                ))}
              </ol>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
