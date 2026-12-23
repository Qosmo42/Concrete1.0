import { useState } from 'react';
import { ChevronDown, ArrowRight } from 'lucide-react';
import { SERVICE_CATEGORIES, type GalleryCategory } from '../data/salonData';
import { SafeImage } from './SafeImage';

interface ServicesSectionProps {
  onSelectBookingService: (serviceTitle: string) => void;
  onJumpToGallery: (category: GalleryCategory) => void;
}

export function ServicesSection({
  onSelectBookingService,
  onJumpToGallery,
}: ServicesSectionProps) {
  const [openId, setOpenId] = useState<string>(SERVICE_CATEGORIES[0].id);

  const toggle = (id: string) => {
    setOpenId((prev) => (prev === id ? '' : id));
  };

  return (
    <section id="services" className="bg-[#F6F7F9] py-14 md:py-20 lg:py-24 scroll-mt-[72px]">
      <div className="max-w-[1200px] mx-auto px-5 sm:px-6 lg:px-8">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-8 border-b border-[#E2E6EA]">
          <div>
            <h2 className="font-display font-bold text-[28px] sm:text-[34px] lg:text-[36px] leading-[1.15] tracking-[-0.02em] text-[#111111]">
              Services under one roof
            </h2>
            <p className="mt-2.5 text-[16px] text-[#52565A] max-w-[56ch]">
              Five focused beauty departments at Cache Centre. Prices vary by length, finish, and design—ask on WhatsApp or call for a quick quote.
            </p>
          </div>
          <a
            href="#visit"
            className="text-[14px] font-semibold text-[#111111] underline decoration-[#009EE0] decoration-2 underline-offset-4 whitespace-nowrap shrink-0 hover:decoration-[#111111] transition-colors"
          >
            Ask about pricing
          </a>
        </div>

        {/* Hairline accessible accordions */}
        <div className="divide-y divide-[#E2E6EA] border-b border-[#E2E6EA]">
          {SERVICE_CATEGORIES.map((category) => {
            const isOpen = openId === category.id;
            const panelId = `service-panel-${category.id}`;
            const triggerId = `service-trigger-${category.id}`;

            return (
              <div key={category.id} className="py-1">
                <button
                  id={triggerId}
                  type="button"
                  aria-expanded={isOpen}
                  aria-controls={panelId}
                  onClick={() => toggle(category.id)}
                  className="w-full py-5 flex items-center justify-between gap-4 text-left group cursor-pointer"
                >
                  <div className="flex flex-col sm:flex-row sm:items-baseline gap-1 sm:gap-5 min-w-0">
                    <span className="text-[14px] font-semibold tabular-nums text-[#009EE0] shrink-0">
                      {category.index}.
                    </span>
                    <div className="min-w-0">
                      <span className="font-display font-semibold text-[20px] sm:text-[24px] leading-[1.2] text-[#111111] group-hover:text-[#009EE0] transition-colors">
                        {category.title}
                      </span>
                      <p className="mt-1 text-[14px] text-[#52565A] truncate max-w-[60ch]">
                        {category.highlights.join(' · ')}
                      </p>
                    </div>
                  </div>
                  <ChevronDown
                    className={`w-5 h-5 text-[#111111] shrink-0 transition-transform duration-200 ${
                      isOpen ? 'rotate-180 text-[#009EE0]' : ''
                    }`}
                    aria-hidden="true"
                  />
                </button>

                {isOpen && (
                  <div
                    id={panelId}
                    role="region"
                    aria-labelledby={triggerId}
                    className="pb-8 pt-2 sm:pl-10 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start"
                  >
                    <div className={category.previewImage ? 'lg:col-span-7' : 'lg:col-span-9'}>
                      <p className="text-[15px] leading-[1.6] text-[#111111] max-w-[60ch]">
                        {category.summary}
                      </p>

                      <dl className="mt-6 space-y-4">
                        {category.items.map((item) => (
                          <div key={item.name} className="pt-4 border-t border-[#E2E6EA]/80">
                            <dt className="font-display font-semibold text-[16px] text-[#111111]">
                              {item.name}
                            </dt>
                            <dd className="mt-1 text-[14px] leading-[1.55] text-[#52565A]">
                              {item.description}
                            </dd>
                          </div>
                        ))}
                      </dl>

                      <div className="mt-6 flex flex-wrap items-center gap-4">
                        <button
                          type="button"
                          onClick={() => onSelectBookingService(category.title)}
                          className="inline-flex items-center justify-center gap-2 h-11 px-5 rounded-[8px] bg-[#111111] text-white text-[14px] font-semibold leading-none whitespace-nowrap hover:bg-[#242424] transition-colors cursor-pointer"
                        >
                          Enquire about {category.title}
                        </button>

                        {category.galleryCategory && (
                          <button
                            type="button"
                            onClick={() => onJumpToGallery(category.galleryCategory!)}
                            className="inline-flex items-center gap-1.5 text-[14px] font-semibold text-[#111111] underline decoration-[#009EE0] decoration-2 underline-offset-4 hover:decoration-[#111111] transition-colors cursor-pointer"
                          >
                            See {category.title.toLowerCase()} photos
                            <ArrowRight className="w-4 h-4" aria-hidden="true" />
                          </button>
                        )}
                      </div>
                    </div>

                    {category.previewImage && (
                      <div className="lg:col-span-5">
                        <figure className="m-0">
                          <div className="rounded-[12px] overflow-hidden border border-[#E2E6EA] bg-white">
                            <SafeImage
                              src={category.previewImage.src}
                              alt={category.previewImage.alt}
                              className={`w-full ${category.previewImage.aspectClass}`}
                              rotateDeg={category.previewImage.rotateDeg}
                              loading="lazy"
                            />
                          </div>
                          <figcaption className="mt-2 text-[13px] text-[#52565A]">
                            {category.previewImage.caption}
                          </figcaption>
                        </figure>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
