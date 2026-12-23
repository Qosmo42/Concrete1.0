import { Phone, MapPin, Star, MessageCircle } from 'lucide-react';
import { BUSINESS } from '../data/salonData';
import { getSalonOpenStatus } from '../utils/salon';
import { SafeImage } from './SafeImage';

export function Hero() {
  const status = getSalonOpenStatus();

  return (
    <section id="top" className="bg-white pt-8 pb-12 md:pt-12 md:pb-16">
      <div className="max-w-[1200px] mx-auto px-5 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
          {/* Left column: 7 columns */}
          <div className="lg:col-span-7 flex flex-col items-start reveal-in">
            <p className="text-[13px] font-medium text-[#52565A] mb-4">
              Mayberry Park, Alberton
              <span className="mx-2 text-[#E2E6EA]" aria-hidden="true">·</span>
              Cache Centre, No. 5
            </p>

            <h1 className="font-display font-bold text-[#111111] text-[36px] sm:text-[44px] lg:text-[52px] leading-[1.1] tracking-[-0.025em] max-w-[16ch]">
              Real craft for nails, hair, lashes &amp; beauty.
            </h1>

            <p className="mt-5 text-[16px] leading-[1.6] text-[#52565A] max-w-[52ch]">
              A welcoming neighbourhood studio where our team of specialists handles everyday grooming, statement stiletto sets, sleek hair finishes, waxing, lash extensions, and occasion make-up under one roof.
            </p>

            <div className="mt-7 flex flex-wrap items-center gap-3">
              <a
                href={BUSINESS.whatsappBase}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-2 h-12 px-6 rounded-[8px] bg-[#111111] text-white text-[15px] font-semibold leading-none whitespace-nowrap transition-transform duration-150 hover:-translate-y-0.5 hover:bg-[#242424]"
              >
                <MessageCircle className="w-4 h-4" aria-hidden="true" />
                WhatsApp to Book
              </a>
              <a
                href={BUSINESS.phoneHref}
                className="inline-flex items-center justify-center gap-2 h-12 px-5 rounded-[8px] border-[1.5px] border-[#111111] bg-white text-[#111111] text-[15px] font-semibold leading-none whitespace-nowrap transition-colors duration-150 hover:bg-[#F6F7F9]"
              >
                <Phone className="w-4 h-4" aria-hidden="true" />
                {BUSINESS.phoneDisplay}
              </a>
            </div>

            <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-2 text-[14px] text-[#52565A]">
              <a
                href={BUSINESS.mapsDirectionsUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 text-[#111111] font-medium underline decoration-[#009EE0] decoration-2 underline-offset-4 hover:decoration-[#111111] transition-colors"
              >
                <MapPin className="w-4 h-4 text-[#009EE0]" aria-hidden="true" />
                Get directions to Cache Centre
              </a>
              <a
                href="#gallery"
                className="text-[#111111] font-medium underline decoration-[#E2E6EA] decoration-2 underline-offset-4 hover:decoration-[#009EE0] transition-colors"
              >
                Browse real client work
              </a>
            </div>
          </div>

          {/* Right column: 5 columns — authentic hero nail art photograph */}
          <div className="lg:col-span-5 reveal-in" style={{ animationDelay: '60ms' }}>
            <figure className="m-0">
              <div className="rounded-[12px] overflow-hidden border border-[#E2E6EA]">
                <SafeImage
                  src="/assets/aistudio/nails-5_439e5716.webp"
                  alt="Long pink-and-white stiletto French nails with gold glitter swirls, marble accent and a sculpted 3D crystal flower crafted at Anisa's Hair, Nail & Beauty Salon."
                  className="aspect-square w-full"
                  objectPosition="center center"
                  loading="eager"
                  fetchPriority="high"
                />
              </div>
              <figcaption className="mt-2.5 flex items-center justify-between gap-4 text-[13px] text-[#52565A]">
                <span>Floral stiletto French set with gold detail</span>
                <span className="font-accent text-[20px] leading-none text-[#E6007E] shrink-0">
                  Nailed it
                </span>
              </figcaption>
            </figure>
          </div>
        </div>

        {/* Full-width quick facts strip below the split */}
        <div className="mt-10 md:mt-14 pt-6 border-t border-[#E2E6EA] grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
          <div className="flex flex-col gap-1">
            <span className="text-[12px] font-medium uppercase tracking-[0.06em] text-[#52565A]">
              Google Rating
            </span>
            <a
              href="#reviews"
              className="inline-flex items-center gap-1.5 text-[16px] font-semibold text-[#111111] tabular-nums hover:underline decoration-[#009EE0] underline-offset-4"
            >
              <Star className="w-4 h-4 fill-[#E6007E] text-[#E6007E]" aria-hidden="true" />
              {BUSINESS.rating.toFixed(1)} · {BUSINESS.reviewCount} reviews
            </a>
          </div>

          <div className="flex flex-col gap-1">
            <span className="text-[12px] font-medium uppercase tracking-[0.06em] text-[#52565A]">
              Hours Today (SAST)
            </span>
            <a
              href="#visit"
              className="text-[16px] font-semibold text-[#111111] hover:underline decoration-[#009EE0] underline-offset-4"
            >
              {status.label} · {status.detail}
            </a>
          </div>

          <div className="flex flex-col gap-1">
            <span className="text-[12px] font-medium uppercase tracking-[0.06em] text-[#52565A]">
              Location
            </span>
            <span className="text-[16px] font-semibold text-[#111111]">
              1 Onyx St, Mayberry Park
            </span>
          </div>

          <div className="flex flex-col gap-1">
            <span className="text-[12px] font-medium uppercase tracking-[0.06em] text-[#52565A]">
              What We Offer
            </span>
            <span className="text-[15px] sm:text-[16px] font-semibold text-[#111111] leading-snug">
              Nails, Hair, Wax, Lashes &amp;{' '}
              <span className="whitespace-nowrap">Make-up</span>
            </span>
          </div>
        </div>
      </div>
    </section>
  );
}
