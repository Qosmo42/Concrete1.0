import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { useLayoutEffect, useRef, useState } from 'react';
import {
  CONTAINER_CLASS,
  FAULT_CARDS,
  REPAIR_STEPS,
  SECTION_TITLE_CLASS,
  SYMPTOM_OPTIONS,
  TEXT_LINK_CLASS,
  type FaultCardData,
} from '../data/siteData';
import { useI18n } from '../i18n';
import { Icon, RepairImage } from './Icon';

function FaultCard({
  product,
  index,
  onSelectIssue,
}: {
  product: FaultCardData;
  index: number;
  onSelectIssue: (index: number) => void;
}) {
  const { t } = useI18n();
  const [expanded, setExpanded] = useState(false);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const cardId = `product-${product.art}`;

  return (
    <article
      aria-labelledby={`${cardId}-title`}
      className={`group relative isolate grid overflow-hidden rounded-[22px] sm:rounded-[28px] ${product.color}`}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && expanded) {
          setExpanded(false);
          toggleRef.current?.focus();
        }
      }}
    >
      <div
        className={`pointer-events-none col-start-1 row-start-1 flex min-h-[330px] flex-col justify-between pt-6 transition-opacity duration-300 sm:min-h-[460px] sm:pt-10 motion-reduce:transition-none ${
          expanded ? 'opacity-0' : 'opacity-100 delay-125'
        }`}
      >
        <h3
          id={`${cardId}-title`}
          className="z-[1] max-w-[560px] scroll-mt-28 px-5 text-balance text-[22px] leading-[1.22] font-semibold sm:scroll-mt-36 sm:px-10 sm:text-[28px] sm:leading-[1.25] lg:text-[38px]"
        >
          {t(product.name)}
        </h3>
        <div className="mx-4 mb-4 overflow-hidden rounded-2xl sm:mx-8 sm:mb-8">
          <RepairImage
            name={product.art}
            small={`${product.art}-sm`}
            width={620}
            height={492}
            alt={REPAIR_STEPS[index].alt}
            className="h-[190px] w-full object-cover transition-transform duration-700 ease-out group-hover:scale-[1.045] sm:h-[285px] motion-reduce:transition-none motion-reduce:group-hover:scale-100"
          />
        </div>
      </div>

      <button
        ref={toggleRef}
        type="button"
        aria-label={t(expanded ? 'Hide details: {label}' : 'Show details: {label}', {
          label: t(product.link),
        })}
        aria-expanded={expanded}
        aria-controls={`${cardId}-details`}
        onClick={() => setExpanded((current) => !current)}
        className={`absolute end-3.5 bottom-3.5 z-10 grid size-11 place-items-center rounded-full text-white focus-visible:outline-[#202124] sm:end-6 sm:bottom-6 sm:size-12 ${product.buttonBg}`}
      >
        <span
          className={`transition-transform duration-500 ease-out motion-reduce:transition-none ${
            expanded ? 'rotate-[135deg]' : ''
          }`}
        >
          <Icon name="plus" />
        </span>
      </button>

      <div
        id={`${cardId}-details`}
        inert={!expanded}
        className={`col-start-1 row-start-1 flex flex-col items-center justify-center px-5 pt-6 pb-[72px] text-center transition-[translate,opacity] duration-500 ease-[cubic-bezier(.22,.75,.25,1)] sm:px-10 sm:pt-7 sm:pb-[76px] motion-reduce:transition-none ${
          expanded ? 'translate-y-0 opacity-100 delay-75' : 'translate-y-full opacity-0'
        }`}
      >
        <RepairImage
          name={product.detail}
          small={`${product.detail}-sm`}
          alt={t('Washing machine repair')}
          className="mb-4 h-[112px] w-[82%] rounded-2xl object-cover sm:mb-5 sm:h-[165px] sm:w-[72%]"
        />
        <p className="max-w-[460px] text-sm leading-relaxed text-[#202124] sm:text-lg">
          {t(product.text)}
        </p>
        <a
          href="#get-started"
          onClick={() => onSelectIssue(index)}
          className={`${TEXT_LINK_CLASS} mt-2.5 text-sm sm:mt-3 sm:text-base`}
        >
          {t('See what to prepare')} <Icon name="arrow" size={19} />
        </a>
      </div>
    </article>
  );
}

gsap.registerPlugin(ScrollTrigger);

export function RepairJourneyBanner() {
  const { t } = useI18n();
  const sectionRef = useRef<HTMLElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const imgWrapRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const section = sectionRef.current;
    const title = titleRef.current;
    const frame = frameRef.current;
    const imgWrap = imgWrapRef.current;
    if (!section || !title || !frame || !imgWrap) return;

    const mm = gsap.matchMedia();

    const buildTimeline = (isMobile: boolean) => {
      const ctx = gsap.context(() => {
        const tl = gsap.timeline({
          defaults: { ease: 'none' },
          scrollTrigger: {
            trigger: section,
            start: 'top 80%',
            end: 'bottom bottom',
            scrub: isMobile ? 0.2 : 0.65,
            invalidateOnRefresh: true,
          },
        });

        tl.fromTo(
          title,
          { opacity: 0, y: 24 },
          { opacity: 1, y: 0, duration: 0.28, ease: 'power2.out' },
          0
        );

        tl.fromTo(
          frame,
          {
            opacity: 0.45,
            y: isMobile ? 24 : 36,
            scale: isMobile ? 0.94 : 0.92,
            clipPath: isMobile
              ? 'inset(4% 3% 4% 3% round 20px)'
              : 'inset(4% 4% 4% 4% round 28px)',
          },
          {
            opacity: 1,
            y: 0,
            scale: 1,
            clipPath: isMobile
              ? 'inset(0% 0% 0% 0% round 20px)'
              : 'inset(0% 0% 0% 0% round 28px)',
            duration: 0.48,
            ease: 'power2.inOut',
          },
          0.08
        );

        // Subtle inner counter-scale parallax depth as the frame opens up
        tl.fromTo(
          imgWrap,
          { scale: 1.06, yPercent: 2 },
          { scale: 1, yPercent: 0, duration: 0.56, ease: 'power2.out' },
          0.08
        );

        // Calm hold so the full handover image & caption stay readable
        tl.to({}, { duration: 0.3 }, 0.7);
      }, section);

      return () => ctx.revert();
    };

    mm.add('(prefers-reduced-motion: no-preference) and (min-width: 600px)', () =>
      buildTimeline(false)
    );
    mm.add('(prefers-reduced-motion: no-preference) and (max-width: 599px)', () =>
      buildTimeline(true)
    );
    mm.add('(prefers-reduced-motion: reduce)', () => {
      gsap.set([title, frame, imgWrap], { clearProps: 'all' });
    });

    return () => mm.revert();
  }, []);

  return (
    <section
      ref={sectionRef}
      id="repair-videos"
      aria-labelledby="repair-journey-title"
      className="relative h-[118svh] scroll-mt-28 bg-white sm:h-[175svh] sm:scroll-mt-32 short-landscape:h-[120svh] motion-reduce:h-auto"
    >
      <div className="sticky top-0 flex h-[100svh] flex-col items-center justify-center overflow-hidden pt-[var(--header-h,64px)] motion-reduce:relative motion-reduce:h-auto motion-reduce:pt-0 motion-reduce:py-12 md:motion-reduce:py-20">
        <div className={`${CONTAINER_CLASS} flex w-full flex-col items-center py-3 sm:py-6 short-landscape:py-2`}>
          <h2
            ref={titleRef}
            id="repair-journey-title"
            className={`${SECTION_TITLE_CLASS} mb-3 text-center will-change-[transform,opacity] sm:mb-7 short-landscape:mb-2 short-landscape:text-[24px]! motion-reduce:opacity-100! motion-reduce:transform-none!`}
          >
            {t('The repair journey')}
          </h2>

          <div
            ref={frameRef}
            style={{ backfaceVisibility: 'hidden' }}
            className="mx-auto w-full max-w-[360px] overflow-hidden rounded-[22px] shadow-[0_18px_48px_rgba(20,43,71,0.16)] will-change-[transform,opacity,clip-path] min-[460px]:max-w-[400px] min-[600px]:max-w-[1120px] min-[600px]:rounded-[28px] min-[600px]:shadow-none short-landscape:max-w-[min(100%,calc((100svh-var(--header-h,64px)-4rem)*16/9))] motion-reduce:opacity-100! motion-reduce:transform-none! motion-reduce:[clip-path:none]!"
          >
            <div
              ref={imgWrapRef}
              style={{ backfaceVisibility: 'hidden' }}
              className="w-full will-change-transform motion-reduce:transform-none!"
            >
              <picture>
                <source
                  media="(max-width: 599px) and (orientation: portrait)"
                  srcSet="/sharjah-repair/repair-handover-captioned-portrait.webp"
                />
                <img
                  src="/sharjah-repair/repair-handover-captioned.webp"
                  alt="A customer and a technician shake hands beside a washer. The image reads: Service You Trust, Care That Lasts. Expert Appliance Repair · Certified Technicians."
                  loading="lazy"
                  decoding="async"
                  referrerPolicy="no-referrer"
                  width={896}
                  height={1200}
                  className="block aspect-[3/4] w-full max-h-[calc(100svh-var(--header-h,64px)-5.75rem)] object-cover object-center min-[600px]:aspect-video min-[600px]:max-h-[calc(100svh-var(--header-h,64px)-7.5rem)] min-[600px]:object-contain short-landscape:aspect-video! short-landscape:object-contain!"
                />
              </picture>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

export function ServicesSection({
  issue,
  onIssueChange,
}: {
  issue: number;
  onIssueChange: (index: number) => void;
}) {
  const { t } = useI18n();
  return (
    <section id="services" aria-labelledby="services-title" className="scroll-mt-28 pb-12 sm:scroll-mt-32 md:pb-20">
      <div>
        <div
          className={`${CONTAINER_CLASS} grid gap-y-5 py-8 sm:gap-y-6 sm:py-14 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] lg:grid-rows-[1fr_1fr] lg:items-center lg:gap-x-10 lg:gap-y-7 lg:py-20 xl:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)] xl:gap-x-14`}
        >
          <div className="min-w-0 lg:col-start-2 lg:row-start-1 lg:self-end">
            <p className="mb-3 inline-flex max-w-full items-center gap-1.5 rounded-full border border-[#b8cbed] bg-[#e8f0fe] px-2.5 py-1 text-xs font-semibold text-[#174ea6] sm:mb-4 sm:gap-2 sm:px-3 sm:py-1.5 sm:text-sm">
              <span className="shrink-0">
                <Icon name="tools" size={16} />
              </span>
              <span className="truncate">{t('Washing machine repair in Sharjah')}</span>
            </p>
            <h2 id="services-title" className={`${SECTION_TITLE_CLASS} leading-tight font-bold text-[#152c46]`}>
              {t('What’s wrong with your washer?')}
            </h2>
            <p className="mt-2.5 max-w-lg text-sm leading-relaxed text-[#3c4043] sm:mt-3 sm:text-lg">
              {t('Choose the symptom that best matches your washer.')}
            </p>
          </div>

          <figure className="grid min-w-0 place-items-center lg:col-start-1 lg:row-span-2 lg:row-start-1">
            <RepairImage
              name="washer-and-toolkit"
              small="washer-and-toolkit-sm"
              width={1084}
              height={752}
              alt="A silver front-load washing machine with its door open beside a repair toolkit"
              className="aspect-[271/188] w-full max-w-[700px] object-contain"
            />
          </figure>

          <div className="min-w-0 lg:col-start-2 lg:row-start-2 lg:self-start">
            <div
              role="group"
              aria-label={t('Choose a washer problem')}
              className="grid gap-3 min-[480px]:grid-cols-2 lg:gap-4"
            >
              {SYMPTOM_OPTIONS.map(({ label, icon }, index) => {
                const selected = issue === index;
                return (
                  <button
                    key={label}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => onIssueChange(index)}
                    className={`flex min-h-14 min-w-0 items-center gap-2.5 rounded-2xl border px-3 py-2 text-start text-sm leading-snug font-semibold shadow-[0_3px_8px_#152c4614] transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0842a0] sm:min-h-16 sm:gap-3 sm:px-4 sm:py-2.5 sm:text-base lg:min-h-[72px] ${
                      selected
                        ? 'border-[#0b57d0] bg-[#0b57d0] text-white hover:bg-[#0842a0]'
                        : 'border-[#c8d5e4] bg-white text-[#152c46] hover:border-[#a8c7fa] hover:bg-[#f4f8ff]'
                    }`}
                  >
                    <span
                      className={`grid size-8 shrink-0 place-items-center rounded-[10px] sm:size-10 ${
                        selected ? 'bg-white/20 text-white' : 'bg-[#e8f0fe] text-[#174ea6]'
                      }`}
                    >
                      <Icon name={icon} size={20} />
                    </span>
                    {t(label)}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      <div className={`${CONTAINER_CLASS} pt-8 sm:pt-14`}>
        <div className="mb-4 sm:mb-5">
          <h3 className="text-xl font-semibold text-[#152c46] sm:text-2xl">{t('What we check')}</h3>
          <p className="mt-1 text-sm text-[#3c4043] sm:text-base">
            {t('Select the plus button on a card to see the details.')}
          </p>
        </div>
        <div className="grid gap-4 sm:gap-6 md:grid-cols-2">
          {FAULT_CARDS.map((card, index) => (
            <FaultCard
              key={card.art}
              product={card}
              index={index}
              onSelectIssue={onIssueChange}
            />
          ))}
        </div>
      </div>
    </section>
  );
}
