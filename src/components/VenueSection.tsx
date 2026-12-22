import React from 'react';
import { motion } from 'framer-motion';
import { ExternalLink, MapPin, Navigation } from 'lucide-react';
import { VENUE_DATA } from '../data/weddingData';
import { CornerOrnamentSVG, DharmachakraSVG } from './BuddhistMotifs';

export const VenueSection: React.FC = () => {
  return (
    <section
      id="venue"
      className="relative overflow-hidden bg-[#071B3A] py-16 sm:py-24 text-[#FFF9ED]"
    >
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-stretch">
          {/* Left Column: Address & Directions */}
          <motion.div
            initial={{ opacity: 0, x: -18 }}
            whileInView={{ opacity: 1, x: 0 }}
            viewport={{ once: true, margin: '-60px' }}
            transition={{ duration: 0.7 }}
            className="relative overflow-hidden lg:col-span-5 flex flex-col justify-between rounded-2xl border border-[#D4AF65]/45 bg-gradient-to-br from-[#144380]/85 via-[#0B2752]/90 to-[#06162F]/95 p-7 shadow-[0_22px_54px_rgba(0,0,0,0.34)] sm:p-10"
          >
            <div className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-transparent via-[#E8C984]/90 to-transparent" />
            <CornerOrnamentSVG className="pointer-events-none absolute top-3 right-3 w-10 h-10 text-[#D4AF65]/45 rotate-90" />

            <div>
              <div className="inline-flex items-center gap-2 text-xs uppercase tracking-[0.22em] text-[#E8C984]">
                <MapPin className="h-4 w-4 text-[#D4AF65]" />
                <span>Mangal Parinay Venue</span>
              </div>

              <h2 className="mt-3 font-serif text-3xl sm:text-4xl font-semibold text-[#FFF9ED]">
                {VENUE_DATA.primaryName}
              </h2>
              <p className="mt-1 text-sm text-[#E8C984]/85">{VENUE_DATA.primaryMarathi}</p>

              <div className="my-6 h-[1px] w-20 bg-[#D4AF65]/50" />

              <div className="space-y-4 text-sm sm:text-base text-[#FFF9ED]/90 leading-relaxed">
                <div>
                  <p className="text-xs uppercase tracking-[0.16em] text-[#D4AF65] mb-1">
                    Postal Address (Wedding &amp; Sakshagandha — 14 Feb 2027)
                  </p>
                  <p className="font-medium">{VENUE_DATA.primaryName}</p>
                  <p className="text-[#FFF9ED]/80">{VENUE_DATA.primaryAddress}</p>
                </div>

                <div className="pt-3 border-t border-[#D4AF65]/20">
                  <p className="text-xs uppercase tracking-[0.16em] text-[#D4AF65] mb-1">
                    Nanmukh Ceremony Venue (13 Feb 2027 · 5:30 PM)
                  </p>
                  <p className="font-medium">{VENUE_DATA.secondaryName}</p>
                  <p className="text-[#FFF9ED]/80">{VENUE_DATA.secondaryAddress}</p>
                </div>
              </div>
            </div>

            <div className="mt-8 flex flex-wrap items-center gap-3">
              <a
                href={VENUE_DATA.primaryDirectionsUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-full border border-[#F2D794] bg-gradient-to-r from-[#D4AF65] via-[#E5C682] to-[#C89F4E] px-6 py-2.5 text-sm font-semibold text-[#071B3A] shadow-lg transition-all hover:brightness-105 whitespace-nowrap"
              >
                <Navigation className="h-4 w-4" />
                <span>Get Directions</span>
              </a>

              <a
                href={VENUE_DATA.secondaryDirectionsUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-full border border-[#D4AF65]/45 px-5 py-2.5 text-xs sm:text-sm font-medium text-[#FFF9ED] hover:bg-[#123D75] transition-colors whitespace-nowrap"
              >
                <span>Dehu Venue Map</span>
                <ExternalLink className="h-3.5 w-3.5 text-[#D4AF65]" />
              </a>
            </div>
          </motion.div>

          {/* Right Column: Interactive Google Map */}
          <motion.div
            initial={{ opacity: 0, x: 18 }}
            whileInView={{ opacity: 1, x: 0 }}
            viewport={{ once: true, margin: '-60px' }}
            transition={{ duration: 0.7 }}
            className="relative lg:col-span-7 flex flex-col overflow-hidden rounded-2xl border border-[#D4AF65]/45 bg-[#0B2752] shadow-[0_22px_54px_rgba(0,0,0,0.34)] min-h-[340px] sm:min-h-[420px]"
          >
            <div className="pointer-events-none absolute inset-x-0 top-0 z-10 h-[2px] bg-gradient-to-r from-transparent via-[#E8C984]/90 to-transparent" />
            <div className="flex items-center justify-between border-b border-[#D4AF65]/25 bg-[#0B2752] px-5 py-3.5">
              <div className="flex items-center gap-2.5">
                <DharmachakraSVG className="h-5 w-5" />
                <span className="text-xs sm:text-sm font-medium text-[#FFF9ED]">
                  Kiwale, Tal. Haveli, Dist. Pune — Google Maps
                </span>
              </div>
              <a
                href={VENUE_DATA.primaryDirectionsUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="text-xs text-[#E8C984] hover:underline whitespace-nowrap"
              >
                Open in Maps ↗
              </a>
            </div>
            <div className="relative flex-1 min-h-[300px] w-full">
              <iframe
                title="Google Maps location for Shri Bapdev Maharaj Lawns, Kiwale, Pune"
                src={VENUE_DATA.primaryEmbedUrl}
                loading="lazy"
                referrerPolicy="no-referrer-when-downgrade"
                className="h-full w-full min-h-[300px] border-0"
                allowFullScreen
              />
            </div>
          </motion.div>
        </div>
      </div>
    </section>
  );
};
