import { useMemo } from 'react';
import { Expand } from 'lucide-react';
import {
  GALLERY_ITEMS,
  type GalleryCategory,
  type GalleryItem,
} from '../data/salonData';
import {
  filterGalleryItems,
  getAvailableCategories,
  getCategoryCounts,
} from '../utils/salon';
import { SafeImage } from './SafeImage';

interface GallerySectionProps {
  activeCategory: GalleryCategory;
  onCategoryChange: (category: GalleryCategory) => void;
  onOpenLightbox: (items: GalleryItem[], index: number) => void;
}

export function GallerySection({
  activeCategory,
  onCategoryChange,
  onOpenLightbox,
}: GallerySectionProps) {
  const categories = useMemo(() => getAvailableCategories(GALLERY_ITEMS), []);
  const counts = useMemo(() => getCategoryCounts(GALLERY_ITEMS), []);
  const visibleItems = useMemo(
    () => filterGalleryItems(GALLERY_ITEMS, activeCategory),
    [activeCategory]
  );

  return (
    <section id="gallery" className="bg-[#F6F7F9] py-14 md:py-20 lg:py-24 scroll-mt-[72px]">
      <div className="max-w-[1200px] mx-auto px-5 sm:px-6 lg:px-8">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 mb-8">
          <div>
            <h2 className="font-display font-bold text-[28px] sm:text-[34px] lg:text-[36px] leading-[1.15] tracking-[-0.02em] text-[#111111]">
              Recent salon work
            </h2>
            <p className="mt-2.5 text-[15px] leading-[1.6] text-[#52565A] max-w-[58ch]">
              Unfiltered photos from our Instagram and Google Business page—every nail set, hair finish, and lash close-up was done right here in Mayberry Park.
            </p>
          </div>

          {/* Honest interactive filter controls — only categories with real photos */}
          <div
            role="tablist"
            aria-label="Filter gallery by service"
            className="flex flex-wrap items-center gap-2 shrink-0"
          >
            {categories.map((category) => {
              const isActive = activeCategory === category;
              return (
                <button
                  key={category}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => onCategoryChange(category)}
                  className={`h-10 px-4 rounded-[8px] text-[14px] font-medium whitespace-nowrap transition-colors duration-150 cursor-pointer border ${
                    isActive
                      ? 'bg-[#EAF7FD] border-[#009EE0] text-[#111111]'
                      : 'bg-white border-[#E2E6EA] text-[#52565A] hover:text-[#111111] hover:border-[#111111]/40'
                  }`}
                >
                  {category}
                  <span className="ml-1.5 text-[12px] tabular-nums text-[#52565A]">
                    {counts[category]}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Mixed-ratio masonry-style columns preserving natural photo aspect ratios */}
        <div
          data-testid="gallery-grid"
          className={
            visibleItems.length === 1
              ? 'grid grid-cols-1 max-w-[680px]'
              : visibleItems.length <= 3
              ? 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4'
              : 'columns-1 sm:columns-2 lg:columns-3 gap-4'
          }
        >
          {visibleItems.map((item, idx) => (
            <figure
              key={item.id}
              className="m-0 mb-4 break-inside-avoid bg-white rounded-[12px] border border-[#E2E6EA] overflow-hidden group"
            >
              <button
                type="button"
                onClick={() => onOpenLightbox(visibleItems, idx)}
                aria-label={`Inspect photo: ${item.title}`}
                className="block w-full text-left cursor-pointer focus-visible:outline-offset-[-2px]"
              >
                <div className="relative w-full overflow-hidden bg-[#F6F7F9]">
                  <SafeImage
                    src={item.src}
                    alt={item.alt}
                    className={`w-full ${item.aspectClass}`}
                    fitMode={item.fitMode ?? 'cover'}
                    objectPosition={item.objectPosition ?? 'center center'}
                    rotateDeg={item.rotateDeg}
                    imgClassName="transition-transform duration-300 group-hover:scale-[1.03]"
                    loading="lazy"
                  />
                  <span
                    className="absolute bottom-3 right-3 inline-flex items-center justify-center w-9 h-9 rounded-[8px] bg-[#111111]/75 text-white opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100 transition-opacity duration-200"
                    aria-hidden="true"
                  >
                    <Expand className="w-4 h-4" />
                  </span>
                </div>
                <figcaption className="px-4 py-3 flex items-baseline justify-between gap-3 border-t border-[#E2E6EA]/70">
                  <div className="min-w-0">
                    <span className="block font-display font-semibold text-[15px] leading-[1.3] text-[#111111] truncate">
                      {item.title}
                    </span>
                    <span className="mt-0.5 block text-[13px] text-[#52565A]">
                      {item.credit ? `${item.credit} · ${item.category}` : item.category}
                    </span>
                  </div>
                </figcaption>
              </button>
            </figure>
          ))}
        </div>

        <p className="mt-8 text-[13px] text-[#52565A]">
          Showing <span className="font-semibold text-[#111111] tabular-nums">{visibleItems.length}</span> real client{' '}
          {visibleItems.length === 1 ? 'photo' : 'photos'}. Waxing and make-up sessions are available to book directly—message us on WhatsApp or follow{' '}
          <a
            href="https://www.instagram.com/anisas_salon/"
            target="_blank"
            rel="noopener noreferrer"
            className="text-[#111111] font-medium underline decoration-[#009EE0] underline-offset-2 hover:decoration-[#111111]"
          >
            @anisas_salon
          </a>{' '}
          for our latest posts.
        </p>
      </div>
    </section>
  );
}
