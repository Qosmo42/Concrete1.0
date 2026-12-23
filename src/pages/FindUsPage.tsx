import { Clock, ExternalLink, Mail, MapPin, MessageCircle, Navigation, Phone } from 'lucide-react';
import { STORE_OUTLETS } from '../data/stores';
import { usePageMeta } from '../context/StoreContext';

export function FindUsPage() {
  const studio = STORE_OUTLETS[0];

  usePageMeta(
    'Find Us | OneBakeVilla – Everleigh Estate Greenbank, Australia',
    'Visit OneBakeVilla at Everleigh Estate Greenbank, Australia. View opening hours, contact details, and directions.'
  );

  const mapsUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
    studio.address
  )}`;

  return (
    <div className="max-w-[1320px] mx-auto px-4 sm:px-6 lg:px-8 py-12 sm:py-16 space-y-10">
      <div className="max-w-2xl">
        <p className="text-xs font-semibold uppercase tracking-wider text-[#47180e] dark:text-[#E8A889] mb-1.5">
          Our Studio Location
        </p>
        <h1 className="font-display text-3xl sm:text-4xl font-bold text-[#1A1715] dark:text-[#F5EFEA]">
          Find OneBakeVilla
        </h1>
        <p className="text-sm sm:text-base text-[#6B625B] dark:text-[#BFAEA6] mt-2">
          Visit our bakery studio for freshly baked celebration cakes, cupcakes, and banana loaves, or book ahead on WhatsApp for free 45-minute pickup.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
        <div className="lg:col-span-5 p-7 sm:p-8 rounded-3xl border border-black/10 dark:border-white/10 bg-[#F8F4EE] dark:bg-[#1D1310] flex flex-col justify-between gap-6">
          <div className="space-y-4">
            <p className="text-xs font-semibold uppercase tracking-wider text-[#47180e] dark:text-[#E8A889]">
              {studio.region} · {studio.pickupReady}
            </p>
            <h2 className="font-display text-2xl font-bold text-[#1A1715] dark:text-[#F5EFEA]">
              {studio.name}
            </h2>

            <div className="space-y-3 pt-2 text-sm">
              <p className="flex items-start gap-2.5 text-[#1A1715] dark:text-[#F5EFEA] font-medium leading-relaxed">
                <MapPin className="w-4 h-4 text-[#47180e] dark:text-[#E8A889] shrink-0 mt-1" />
                <span>{studio.address}</span>
              </p>
              <p className="flex items-center gap-2.5 text-[#6B625B] dark:text-[#BFAEA6]">
                <Clock className="w-4 h-4 text-[#47180e] dark:text-[#E8A889] shrink-0" />
                <span>{studio.hours}</span>
              </p>
              <p className="flex items-center gap-2.5 text-[#1A1715] dark:text-[#F5EFEA] font-medium">
                <Phone className="w-4 h-4 text-[#47180e] dark:text-[#E8A889] shrink-0" />
                <a href={`tel:${studio.phone.replace(/[^+\d]/g, '')}`} className="hover:text-[#47180e] dark:hover:text-[#E8A889]">
                  {studio.phone}
                </a>
              </p>
              <p className="flex items-center gap-2.5 text-[#1A1715] dark:text-[#F5EFEA]">
                <Mail className="w-4 h-4 text-[#47180e] dark:text-[#E8A889] shrink-0" />
                <a href="mailto:onebakevilla@gmail.com" className="hover:text-[#47180e] dark:hover:text-[#E8A889]">
                  onebakevilla@gmail.com
                </a>
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-3 pt-4 border-t border-black/[0.08] dark:border-white/[0.08]">
            <a
              href={mapsUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-[#47180e] hover:bg-[#5E2215] dark:bg-[#7D2E1D] dark:hover:bg-[#943824] text-white text-xs font-semibold transition-colors"
            >
              <Navigation className="w-3.5 h-3.5" />
              <span>Get Directions</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
            <a
              href="https://wa.me/61430401154"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-[#25D366] hover:bg-[#1EBE5B] text-white text-xs font-semibold transition-colors"
            >
              <MessageCircle className="w-3.5 h-3.5" />
              <span>WhatsApp Studio</span>
            </a>
          </div>
        </div>

        <div className="lg:col-span-7 rounded-3xl border border-black/10 dark:border-white/10 overflow-hidden bg-[#EFE8DC] dark:bg-[#271A16] min-h-[380px]">
          <iframe
            title={`Map of ${studio.name} — ${studio.address}`}
            src={`https://maps.google.com/maps?q=${encodeURIComponent(studio.address)}&z=14&output=embed`}
            className="w-full h-full min-h-[380px] border-0"
            loading="lazy"
            referrerPolicy="no-referrer-when-downgrade"
          />
        </div>
      </div>
    </div>
  );
}
