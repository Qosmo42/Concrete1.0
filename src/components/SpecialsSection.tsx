import { MessageCircle } from 'lucide-react';
import { BUSINESS, MENS_SPECIAL_HIGHLIGHTS } from '../data/salonData';

interface SpecialsSectionProps {
  onEnquireSpecial: (serviceLabel: string) => void;
}

export function SpecialsSection({ onEnquireSpecial }: SpecialsSectionProps) {
  return (
    <section id="specials" className="bg-[#FDEAF3] py-14 md:py-20 scroll-mt-[72px]">
      <div className="max-w-[1200px] mx-auto px-5 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-start">
          <div className="lg:col-span-6">
            <span className="inline-block rounded-[6px] bg-white px-2.5 py-1 text-[12px] font-semibold uppercase tracking-[0.06em] text-[#B80064] mb-4">
              Seasonal &amp; Monthly Specials
            </span>
            <h2 className="font-display font-bold text-[28px] sm:text-[34px] lg:text-[36px] leading-[1.15] tracking-[-0.02em] text-[#111111]">
              Grooming specials for men &amp; seasonal salon offers
            </h2>
            <p className="mt-4 text-[15px] leading-[1.6] text-[#111111]/85 max-w-[52ch]">
              Our studio regularly runs monthly promos—including Men&rsquo;s Month grooming packages alongside hair and nail specials shared on Instagram. Ask on WhatsApp for this month&rsquo;s current rates and availability.
            </p>
            <div className="mt-7 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => onEnquireSpecial("Seasonal / Men's Grooming Special")}
                className="inline-flex items-center justify-center gap-2 h-12 px-6 rounded-[8px] bg-[#C9006C] text-white text-[15px] font-semibold leading-none whitespace-nowrap hover:bg-[#A8005A] transition-colors cursor-pointer"
              >
                <MessageCircle className="w-4 h-4" aria-hidden="true" />
                Ask about current specials
              </button>
              <a
                href={BUSINESS.instagramUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center h-12 px-4 text-[14px] font-semibold text-[#111111] underline decoration-[#111111]/50 underline-offset-4 hover:decoration-[#111111]"
              >
                See {BUSINESS.instagramHandle}
              </a>
            </div>
          </div>

          <div className="lg:col-span-6 lg:pt-2">
            <div className="bg-white rounded-[12px] border border-[#E2E6EA] p-6 sm:p-8">
              <h3 className="font-display font-semibold text-[18px] text-[#111111]">
                Featured in our Men&rsquo;s Grooming menu
              </h3>
              <p className="mt-1.5 text-[14px] text-[#52565A]">
                Treatments regularly highlighted on our Instagram promotions—call or message to confirm exact seasonal pricing.
              </p>
              <ul className="mt-5 grid grid-cols-1 sm:grid-cols-2 gap-x-6 divide-y sm:divide-y-0 border-t border-[#E2E6EA] pt-4 text-[14px] text-[#111111]">
                {MENS_SPECIAL_HIGHLIGHTS.map((item) => (
                  <li
                    key={item}
                    className="py-2 sm:py-2 sm:border-b sm:border-[#E2E6EA]/70 font-medium"
                  >
                    {item}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
