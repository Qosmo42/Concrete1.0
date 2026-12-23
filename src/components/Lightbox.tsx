import { useEffect, useRef } from 'react';
import { X, ChevronLeft, ChevronRight, MessageCircle } from 'lucide-react';
import { BUSINESS, type GalleryItem } from '../data/salonData';
import { SafeImage } from './SafeImage';

interface LightboxProps {
  items: GalleryItem[];
  currentIndex: number;
  onClose: () => void;
  onNavigate: (delta: number) => void;
}

export function Lightbox({
  items,
  currentIndex,
  onClose,
  onNavigate,
}: LightboxProps) {
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);
  const touchStartX = useRef<number | null>(null);

  const item = items[currentIndex];
  const hasMultiple = items.length > 1;

  useEffect(() => {
    closeBtnRef.current?.focus();
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      } else if (e.key === 'ArrowRight' && hasMultiple) {
        onNavigate(1);
      } else if (e.key === 'ArrowLeft' && hasMultiple) {
        onNavigate(-1);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [hasMultiple, onClose, onNavigate]);

  if (!item) return null;

  const enquiryText = `Hi Anisa's Salon! I saw "${item.title}" (${item.category}) on your website and would love to ask about booking a similar look.`;
  const whatsappUrl = `${BUSINESS.whatsappBase}?text=${encodeURIComponent(enquiryText)}`;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-[#111111]/85"
      role="dialog"
      aria-modal="true"
      aria-label={item.title}
      onTouchStart={(e) => {
        touchStartX.current = e.touches[0]?.clientX ?? null;
      }}
      onTouchEnd={(e) => {
        if (touchStartX.current === null || !hasMultiple) return;
        const endX = e.changedTouches[0]?.clientX ?? touchStartX.current;
        const diff = endX - touchStartX.current;
        if (Math.abs(diff) > 48) {
          onNavigate(diff < 0 ? 1 : -1);
        }
        touchStartX.current = null;
      }}
    >
      {/* Click outside backdrop to close */}
      <button
        type="button"
        aria-label="Close photo viewer backdrop"
        className="fixed inset-0 w-full h-full cursor-default"
        onClick={onClose}
      />

      <div className="relative z-10 w-full max-w-[920px] max-h-[92vh] bg-white rounded-[12px] overflow-hidden grid grid-cols-1 md:grid-cols-12 shadow-2xl">
        {/* Close button */}
        <button
          ref={closeBtnRef}
          type="button"
          onClick={onClose}
          aria-label="Close photo viewer"
          className="absolute top-3 right-3 z-20 inline-flex items-center justify-center w-10 h-10 rounded-[8px] bg-white/95 text-[#111111] border border-[#E2E6EA] hover:bg-[#F6F7F9] cursor-pointer"
        >
          <X className="w-5 h-5" aria-hidden="true" />
        </button>

        {/* Image frame */}
        <div className="md:col-span-7 bg-[#111111] relative flex items-center justify-center min-h-[260px] max-h-[60vh] md:max-h-[82vh] p-3">
          <div
            className={`w-full max-w-[540px] ${item.aspectClass} max-h-[56vh] md:max-h-[76vh] rounded-[8px] overflow-hidden bg-[#111111]`}
          >
            <SafeImage
              src={item.src}
              alt={item.alt}
              className="w-full h-full bg-[#111111]"
              fitMode="contain"
              rotateDeg={item.rotateDeg}
              loading="eager"
            />
          </div>

          {hasMultiple && (
            <>
              <button
                type="button"
                onClick={() => onNavigate(-1)}
                aria-label="Previous photo"
                className="absolute left-3 top-1/2 -translate-y-1/2 inline-flex items-center justify-center w-10 h-10 rounded-[8px] bg-white/95 text-[#111111] hover:bg-[#EAF7FD] transition-colors cursor-pointer"
              >
                <ChevronLeft className="w-5 h-5" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => onNavigate(1)}
                aria-label="Next photo"
                className="absolute right-3 top-1/2 -translate-y-1/2 inline-flex items-center justify-center w-10 h-10 rounded-[8px] bg-white/95 text-[#111111] hover:bg-[#EAF7FD] transition-colors cursor-pointer"
              >
                <ChevronRight className="w-5 h-5" aria-hidden="true" />
              </button>
            </>
          )}
        </div>

        {/* Details panel */}
        <div className="md:col-span-5 p-6 md:p-7 flex flex-col justify-between gap-6 bg-white overflow-y-auto">
          <div>
            <p className="text-[12px] font-medium uppercase tracking-[0.06em] text-[#52565A] tabular-nums">
              {item.category} · {currentIndex + 1} of {items.length}
            </p>
            <h3 className="mt-2 font-display font-bold text-[22px] leading-[1.2] text-[#111111] pr-8">
              {item.title}
            </h3>
            {item.credit && (
              <p className="mt-1.5 text-[14px] font-medium text-[#111111]">
                {item.credit}
              </p>
            )}
            <p className="mt-3 text-[15px] leading-[1.6] text-[#52565A]">
              {item.caption}
            </p>
          </div>

          <div className="flex flex-col gap-3 pt-4 border-t border-[#E2E6EA]">
            <a
              href={whatsappUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center justify-center gap-2 h-11 px-5 rounded-[8px] bg-[#111111] text-white text-[14px] font-semibold leading-none hover:bg-[#242424] transition-colors"
            >
              <MessageCircle className="w-4 h-4" aria-hidden="true" />
              Ask about this look
            </a>
            {hasMultiple && (
              <p className="text-[12px] text-[#52565A] text-center">
                Use arrow keys or swipe to browse
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
