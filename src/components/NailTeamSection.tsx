import { ArrowUpRight } from 'lucide-react';
import { NAIL_TEAM, type GalleryItem, GALLERY_ITEMS } from '../data/salonData';
import { SafeImage } from './SafeImage';

interface NailTeamSectionProps {
  onOpenGalleryItem: (item: GalleryItem) => void;
}

export function NailTeamSection({ onOpenGalleryItem }: NailTeamSectionProps) {
  const handleCardClick = (galleryItemId: string) => {
    const match = GALLERY_ITEMS.find((item) => item.id === galleryItemId);
    if (match) {
      onOpenGalleryItem(match);
    }
  };

  return (
    <section id="team" className="bg-white py-14 md:py-20 lg:py-24">
      <div className="max-w-[1200px] mx-auto px-5 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-start">
          {/* Left editorial lead */}
          <div className="lg:col-span-4 lg:sticky lg:top-[104px]">
            <p className="text-[12px] font-semibold uppercase tracking-[0.06em] text-[#52565A] mb-3">
              Multi-Specialist Nail Bar
            </p>
            <h2 className="font-display font-bold text-[28px] sm:text-[34px] leading-[1.15] tracking-[-0.02em] text-[#111111]">
              Signed work by the team behind the counter
            </h2>
            <p className="mt-4 text-[15px] leading-[1.6] text-[#52565A]">
              You may spot our pink watercolour &ldquo;Nails By&rdquo; discs across Instagram and Google. Every specialist brings her own touch—from delicate short French lines to bold sculpted sets.
            </p>
            <p className="mt-4 text-[14px] leading-[1.55] text-[#52565A] pt-4 border-t border-[#E2E6EA]">
              Client sets featured here are by <strong className="text-[#111111] font-semibold">Anisa</strong>, <strong className="text-[#111111] font-semibold">Melissa</strong>, <strong className="text-[#111111] font-semibold">Lee</strong>, and <strong className="text-[#111111] font-semibold">Erin</strong>, alongside work credited to <strong className="text-[#111111] font-semibold">Dumi</strong> on Google Business.
            </p>
          </div>

          {/* Right 2x2 showcase preserving square discs uncropped */}
          <div className="lg:col-span-8 grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-8">
            {NAIL_TEAM.map((member) => (
              <button
                key={member.id}
                type="button"
                onClick={() => handleCardClick(member.galleryItemId)}
                aria-label={`View nail set by ${member.name}`}
                className="group text-left flex flex-col cursor-pointer focus-visible:rounded-[12px]"
              >
                <div className="w-full rounded-[12px] overflow-hidden border border-[#E2E6EA] bg-[#F6F7F9]">
                  <SafeImage
                    src={member.src}
                    alt={member.alt}
                    className="aspect-square w-full"
                    fitMode="contain"
                    imgClassName="transition-transform duration-300 group-hover:scale-[1.02]"
                    loading="lazy"
                  />
                </div>
                <div className="mt-3 flex items-start justify-between gap-3">
                  <div>
                    <h3 className="font-display font-semibold text-[18px] leading-[1.25] text-[#111111] group-hover:text-[#009EE0] transition-colors">
                      Nails by {member.name}
                    </h3>
                    <p className="mt-0.5 text-[13px] text-[#52565A]">
                      {member.styleNote}
                    </p>
                  </div>
                  <ArrowUpRight
                    className="w-4 h-4 text-[#52565A] shrink-0 mt-1 transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-[#009EE0]"
                    aria-hidden="true"
                  />
                </div>
              </button>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
