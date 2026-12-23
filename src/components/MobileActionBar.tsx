import { Phone, MessageCircle, MapPin } from 'lucide-react';
import { BUSINESS } from '../data/salonData';

/**
 * Compact 56px thumb-friendly mobile bar (6.6% of 844px viewport height — well under 15% cap).
 */
export function MobileActionBar() {
  return (
    <div
      className="fixed bottom-0 inset-x-0 z-30 md:hidden h-14 bg-white border-t border-[#E2E6EA] grid grid-cols-3 divide-x divide-[#E2E6EA] shadow-[0_-2px_10px_rgba(17,17,17,0.06)]"
      role="region"
      aria-label="Quick contact actions"
    >
      <a
        href={BUSINESS.phoneHref}
        className="flex items-center justify-center gap-1.5 text-[13px] font-semibold text-[#111111] active:bg-[#F6F7F9]"
      >
        <Phone className="w-4 h-4 text-[#009EE0]" aria-hidden="true" />
        Call
      </a>
      <a
        href={BUSINESS.whatsappBase}
        target="_blank"
        rel="noopener noreferrer"
        className="flex items-center justify-center gap-1.5 text-[13px] font-semibold text-white bg-[#111111] active:bg-[#242424]"
      >
        <MessageCircle className="w-4 h-4" aria-hidden="true" />
        WhatsApp
      </a>
      <a
        href={BUSINESS.mapsDirectionsUrl}
        target="_blank"
        rel="noopener noreferrer"
        className="flex items-center justify-center gap-1.5 text-[13px] font-semibold text-[#111111] active:bg-[#F6F7F9]"
      >
        <MapPin className="w-4 h-4 text-[#009EE0]" aria-hidden="true" />
        Directions
      </a>
    </div>
  );
}
