import React from 'react';
import { motion } from 'framer-motion';
import { Clock, Flame, Gem, HeartHandshake, MapPin, UtensilsCrossed } from 'lucide-react';
import { WEDDING_EVENTS, WeddingEvent } from '../data/weddingData';
import { LotusFlowerSVG } from './BuddhistMotifs';

const EventIllustration: React.FC<{ type: WeddingEvent['iconType'] }> = ({ type }) => {
  const iconClass = 'h-6 w-6 text-[#E8C984] stroke-[1.6]';
  if (type === 'nanmukh') return <Flame className={iconClass} aria-hidden="true" />;
  if (type === 'sakshagandha') return <Gem className={iconClass} aria-hidden="true" />;
  if (type === 'wedding') return <HeartHandshake className={iconClass} aria-hidden="true" />;
  return <UtensilsCrossed className={iconClass} aria-hidden="true" />;
};

export const EventsSection: React.FC = () => {
  return (
    <section
      id="events"
      className="relative bg-[#FFF9ED] py-16 sm:py-24 text-[#071B3A]"
    >
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <div className="text-center max-w-2xl mx-auto mb-12 sm:mb-14">
          <div className="flex justify-center mb-3">
            <LotusFlowerSVG className="h-7 w-12 text-[#B8903D]" />
          </div>
          <p className="text-xs sm:text-sm uppercase tracking-[0.22em] text-[#123D75] font-semibold">
            Ceremonial Schedule
          </p>
          <h2 className="mt-2 font-serif text-3xl sm:text-4xl md:text-5xl font-bold text-[#071B3A]">
            Auspicious Wedding Ceremonies
          </h2>
          <p className="mt-3 text-sm sm:text-base text-[#071B3A]/75">
            Every gathering as recorded in our traditional Patrika, celebrated in peace, dignity, and joy.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 lg:gap-8">
          {WEDDING_EVENTS.map((event, idx) => (
            <motion.article
              key={event.id}
              initial={{ opacity: 0, y: 22 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, margin: '-60px' }}
              transition={{ duration: 0.6, delay: idx * 0.08 }}
              className="group relative flex flex-col justify-between overflow-hidden rounded-2xl border border-[#D4AF65]/50 bg-gradient-to-br from-white via-white to-[#FBF5E9] p-6 shadow-[0_16px_44px_rgba(7,27,58,0.09)] transition-all duration-300 hover:-translate-y-1 hover:border-[#B8903D]/70 hover:shadow-[0_22px_55px_rgba(7,27,58,0.14)] sm:p-8"
            >
              <div className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-[#B8903D]/20 via-[#D4AF65] to-[#B8903D]/20" />
              <div>
                {/* Top Row: Illustration + Marathi Subtitle */}
                <div className="flex items-start justify-between gap-4">
                  <div className="grid h-14 w-14 place-items-center rounded-2xl border border-[#D4AF65]/55 bg-gradient-to-br from-[#123D75] to-[#071B3A] shadow-[0_8px_22px_rgba(7,27,58,0.18)] transition-transform duration-300 group-hover:scale-105">
                    <EventIllustration type={event.iconType} />
                  </div>
                  <span className="text-xs font-medium tracking-wide text-[#A68238]">
                    {event.marathiTitle}
                  </span>
                </div>

                {/* Event Title */}
                <h3 className="mt-5 font-serif text-2xl sm:text-3xl font-bold text-[#123D75]">
                  {event.title}
                </h3>

                {/* Unboxed Date, Day, Time Metadata */}
                <div className="mt-3 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-sm font-medium text-[#071B3A] tabular-nums">
                  <span>{event.day}, {event.date}</span>
                  <span aria-hidden="true" className="text-[#D4AF65]">·</span>
                  <span className="inline-flex items-center gap-1.5 text-[#123D75]">
                    <Clock className="h-3.5 w-3.5 text-[#B8903D]" />
                    {event.time}
                  </span>
                </div>

                <p className="mt-4 text-sm leading-relaxed text-[#071B3A]/80">
                  {event.description}
                </p>
              </div>

              {/* Venue & Actions Footer */}
              <div className="mt-6 pt-5 border-t border-[#D4AF65]/25 space-y-4">
                <div className="flex items-start gap-2.5 text-sm text-[#071B3A]/90">
                  <MapPin className="h-4 w-4 text-[#B8903D] shrink-0 mt-0.5" />
                  <div>
                    <p className="font-semibold text-[#071B3A]">{event.venue}</p>
                    <p className="text-xs text-[#071B3A]/70">{event.address}</p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <a
                    href={event.mapUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-[42px] items-center gap-1.5 rounded-full border border-[#123D75]/30 px-4 py-2 text-xs font-semibold text-[#123D75] hover:bg-[#123D75] hover:text-[#FFF9ED] transition-colors whitespace-nowrap"
                  >
                    <MapPin className="h-3.5 w-3.5" />
                    <span>Open Map</span>
                  </a>
                </div>
              </div>
            </motion.article>
          ))}
        </div>
      </div>
    </section>
  );
};
