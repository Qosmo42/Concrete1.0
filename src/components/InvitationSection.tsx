import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  CornerOrnamentSVG,
  LotusFlowerSVG,
} from './BuddhistMotifs';
import { COUPLE_DATA, COUPLE_PHOTOS } from '../data/weddingData';

export const InvitationSection: React.FC = () => {
  const [activePhotoIndex, setActivePhotoIndex] = useState(0);
  const activePhoto = COUPLE_PHOTOS[activePhotoIndex];

  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const timer = window.setInterval(() => {
      setActivePhotoIndex((index) => (index + 1) % COUPLE_PHOTOS.length);
    }, 3800);
    return () => window.clearInterval(timer);
  }, []);

  return (
    <section
      id="invitation"
      className="relative bg-gradient-to-b from-[#F4EAD8] via-[#FFF9ED] to-[#F7EFDF] py-16 sm:py-24 text-[#071B3A]"
    >
      <div className="mx-auto max-w-4xl px-4 sm:px-6">
        <motion.div
          initial={{ opacity: 0, y: 24 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: '-80px' }}
          transition={{ duration: 0.75, ease: [0.16, 1, 0.3, 1] }}
          className="relative rounded-[1.75rem] border border-[#C7A45C]/65 bg-gradient-to-br from-white via-[#FFFCF6] to-[#F9F0DF] px-5 py-10 shadow-[0_24px_70px_rgba(7,27,58,0.14)] sm:px-12 sm:py-14"
        >
          {/* Inner hairline border */}
          <div
            className="pointer-events-none absolute inset-2.5 rounded-[1.35rem] border border-[#D4AF65]/35 sm:inset-4"
            aria-hidden="true"
          />

          {/* Four ornamental corners */}
          <div className="pointer-events-none text-[#B8903D]/70" aria-hidden="true">
            <CornerOrnamentSVG className="absolute top-3 left-3 w-10 h-10 sm:w-14 sm:h-14" />
            <CornerOrnamentSVG className="absolute top-3 right-3 w-10 h-10 sm:w-14 sm:h-14 rotate-90" />
            <CornerOrnamentSVG className="absolute bottom-3 right-3 w-10 h-10 sm:w-14 sm:h-14 rotate-180" />
            <CornerOrnamentSVG className="absolute bottom-3 left-3 w-10 h-10 sm:w-14 sm:h-14 -rotate-90" />
          </div>

          <div className="relative z-10 text-center">
            <div className="mx-auto mt-2 max-w-xl overflow-hidden rounded-2xl border border-[#D4AF65]/45 bg-gradient-to-br from-[#123D75] to-[#071B3A] p-3 text-left shadow-[0_18px_45px_rgba(7,27,58,0.2)] sm:p-4">
              <div className="mb-3 text-center">
                <p className="text-[10px] font-semibold uppercase tracking-[0.22em] text-[#E8C984]">
                  Captured Moments
                </p>
                <h3 className="mt-1 font-serif text-xl font-semibold text-[#FFF9ED] sm:text-2xl">
                  Our Journey Together
                </h3>
              </div>
              <div className="relative aspect-[3/4] overflow-hidden rounded-xl border border-[#D4AF65]/35 bg-[#071B3A]">
                <AnimatePresence mode="wait" initial={false}>
                  <motion.img
                    key={activePhoto.id}
                    src={activePhoto.src}
                    alt={activePhoto.alt}
                    referrerPolicy="no-referrer"
                    style={{ objectPosition: activePhoto.objectPosition || '50% 20%' }}
                    initial={{ opacity: 0, scale: 1.035, filter: 'blur(6px)' }}
                    animate={{ opacity: 1, scale: 1, filter: 'blur(0px)' }}
                    exit={{ opacity: 0, scale: 0.99, filter: 'blur(3px)' }}
                    transition={{ duration: 0.85, ease: [0.16, 1, 0.3, 1] }}
                    className="absolute inset-0 h-full w-full object-cover"
                  />
                </AnimatePresence>
                <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#071B3A]/90 via-transparent to-transparent" />
                <div className="absolute inset-x-4 bottom-4 text-center">
                  <p className="font-serif text-lg font-semibold text-[#FFF9ED] sm:text-xl">
                    {activePhoto.caption}
                  </p>
                  <p className="mt-1 text-xs text-[#E8C984] sm:text-sm">
                    {activePhoto.subtitle}
                  </p>
                </div>
              </div>
            </div>
            <div className="my-8 flex items-center justify-center gap-4 sm:my-10">
              <span className="h-[1px] w-14 sm:w-24 bg-[#D4AF65]/55" />
              <LotusFlowerSVG className="h-6 w-10 text-[#B8903D]" />
              <span className="h-[1px] w-14 sm:w-24 bg-[#D4AF65]/55" />
            </div>
            <p className="mx-auto max-w-2xl text-sm sm:text-base leading-relaxed text-[#071B3A]/85">
              {COUPLE_DATA.invitationBody}
            </p>

            {/* Groom & Bride Details */}
            <div className="mt-10 grid grid-cols-1 gap-5 md:grid-cols-2 md:gap-6 items-stretch">
              {/* Groom */}
              <div className="relative overflow-hidden space-y-2.5 rounded-2xl border border-[#D4AF65]/40 bg-gradient-to-b from-white via-[#FFFCF6] to-[#FAF2E3] px-5 py-7 shadow-[0_14px_34px_rgba(7,27,58,0.08)] transition-all duration-300 hover:-translate-y-0.5 hover:shadow-[0_18px_40px_rgba(7,27,58,0.12)] sm:px-7">
                <div className="pointer-events-none absolute inset-x-0 top-0 h-[2.5px] bg-gradient-to-r from-transparent via-[#D4AF65] to-transparent" />
                <p className="text-xs uppercase tracking-[0.2em] text-[#A68238] font-semibold">
                  The Groom
                </p>
                <h2 className="font-serif text-3xl sm:text-4xl font-bold text-[#123D75]">
                  {COUPLE_DATA.groom.honorific} {COUPLE_DATA.groom.name}
                </h2>
                <p className="text-sm font-semibold text-[#071B3A]/80 tracking-wide">
                  ({COUPLE_DATA.groom.qualification})
                </p>
                <div className="mx-auto h-[1px] w-16 bg-[#D4AF65]/60 my-3" />
                <p className="text-sm leading-relaxed text-[#071B3A]/85">
                  {COUPLE_DATA.groom.grandparents}
                </p>
                <p className="text-sm font-medium leading-relaxed text-[#071B3A]">
                  {COUPLE_DATA.groom.parents}
                </p>
                <p className="text-xs sm:text-sm text-[#123D75]/80 leading-relaxed pt-1">
                  Residing at: {COUPLE_DATA.groom.address}
                </p>
              </div>

              {/* Bride */}
              <div className="relative overflow-hidden space-y-2.5 rounded-2xl border border-[#D4AF65]/40 bg-gradient-to-b from-white via-[#FFFCF6] to-[#FAF2E3] px-5 py-7 shadow-[0_14px_34px_rgba(7,27,58,0.08)] transition-all duration-300 hover:-translate-y-0.5 hover:shadow-[0_18px_40px_rgba(7,27,58,0.12)] sm:px-7">
                <div className="pointer-events-none absolute inset-x-0 top-0 h-[2.5px] bg-gradient-to-r from-transparent via-[#D4AF65] to-transparent" />
                <p className="text-xs uppercase tracking-[0.2em] text-[#A68238] font-semibold">
                  The Bride
                </p>
                <h2 className="font-serif text-3xl sm:text-4xl font-bold text-[#123D75]">
                  {COUPLE_DATA.bride.honorific} {COUPLE_DATA.bride.name}
                </h2>
                <p className="text-sm font-semibold text-[#071B3A]/80 tracking-wide">
                  ({COUPLE_DATA.bride.qualification})
                </p>
                <div className="mx-auto h-[1px] w-16 bg-[#D4AF65]/60 my-3" />
                <p className="text-sm leading-relaxed text-[#071B3A]/85">
                  {COUPLE_DATA.bride.grandparents}
                </p>
                <p className="text-sm font-medium leading-relaxed text-[#071B3A]">
                  {COUPLE_DATA.bride.parents}
                </p>
                <p className="text-xs sm:text-sm text-[#123D75]/80 leading-relaxed pt-1">
                  Residing at: {COUPLE_DATA.bride.address}
                </p>
              </div>
            </div>

            {/* Sacred Witness Divider */}
            <div className="my-10 flex items-center justify-center gap-4">
              <span className="h-[1px] w-16 sm:w-28 bg-[#D4AF65]/55" />
              <LotusFlowerSVG className="h-7 w-12 text-[#B8903D]" />
              <span className="h-[1px] w-16 sm:w-28 bg-[#D4AF65]/55" />
            </div>

            <h3 className="font-serif text-2xl sm:text-3xl font-semibold text-[#123D75]">
              Their Auspicious Wedding (Mangal Parinay)
            </h3>

            <p className="mx-auto mt-4 max-w-2xl text-sm sm:text-base leading-relaxed text-[#071B3A]/90">
              {COUPLE_DATA.witnessStatement}
            </p>
            <p className="mx-auto mt-3 max-w-xl text-sm sm:text-base italic font-serif text-[#123D75]">
              {COUPLE_DATA.invitationClosing}
            </p>

          </div>
        </motion.div>
      </div>
    </section>
  );
};
