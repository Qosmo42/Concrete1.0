import { Star, ExternalLink } from 'lucide-react';
import { BUSINESS } from '../data/salonData';

export function ReviewsBand() {
  return (
    <section id="reviews" className="bg-white py-14 md:py-20 scroll-mt-[72px]">
      <div className="max-w-[1200px] mx-auto px-5 sm:px-6 lg:px-8">
        <div className="border-t border-b border-[#E2E6EA] py-10 md:py-12 grid grid-cols-1 md:grid-cols-12 gap-8 items-center">
          <div className="md:col-span-5 flex items-center gap-5">
            <div className="font-display font-bold text-[52px] sm:text-[60px] leading-none tracking-[-0.03em] text-[#111111] tabular-nums">
              {BUSINESS.rating.toFixed(1)}
            </div>
            <div>
              <div className="flex items-center gap-1" aria-label={`Rated ${BUSINESS.rating} out of 5 stars`}>
                {[0, 1, 2, 3, 4].map((idx) => (
                  <Star
                    key={idx}
                    className={`w-5 h-5 ${
                      idx < 4
                        ? 'fill-[#E6007E] text-[#E6007E]'
                        : 'fill-[#E6007E]/60 text-[#E6007E]'
                    }`}
                    aria-hidden="true"
                  />
                ))}
              </div>
              <p className="mt-1.5 text-[15px] font-semibold text-[#111111] tabular-nums">
                Based on {BUSINESS.reviewCount} Google reviews
              </p>
              <p className="mt-0.5 text-[13px] text-[#52565A]">
                Verified Google Business listing · Mayberry Park
              </p>
            </div>
          </div>

          <div className="md:col-span-7 flex flex-col sm:flex-row md:justify-end sm:items-center gap-5">
            <p className="text-[15px] leading-[1.6] text-[#52565A] max-w-[40ch]">
              Trusted by regulars across Alberton and surrounding Gauteng suburbs for nails, hair, waxing, lashes, and make-up. Read client feedback directly on Google.
            </p>
            <a
              href={BUSINESS.googleReviewsUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center justify-center gap-2 h-11 px-5 rounded-[8px] border-[1.5px] border-[#111111] bg-white text-[#111111] text-[14px] font-semibold whitespace-nowrap shrink-0 hover:bg-[#F6F7F9] transition-colors"
            >
              Read on Google
              <ExternalLink className="w-4 h-4" aria-hidden="true" />
            </a>
          </div>
        </div>
      </div>
    </section>
  );
}
