import React from 'react';
import { motion } from 'framer-motion';
import { FAMILY_DIRECTORY } from '../data/weddingData';
import { LotusFlowerSVG } from './BuddhistMotifs';

export const FamilySection: React.FC = () => {
  return (
    <section
      id="family"
      className="relative bg-[#FFF9ED] py-16 sm:py-24 text-[#071B3A]"
    >
      <div className="mx-auto max-w-5xl px-4 sm:px-6">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: '-60px' }}
          transition={{ duration: 0.7 }}
          className="text-center max-w-2xl mx-auto mb-14"
        >
          <div className="flex justify-center mb-3">
            <LotusFlowerSVG className="h-7 w-12 text-[#B8903D]" />
          </div>
          <p className="text-xs sm:text-sm uppercase tracking-[0.22em] text-[#123D75] font-semibold">
            Blessings &amp; Invitation Hosts
          </p>
          <h2 className="mt-2 font-serif text-3xl sm:text-4xl md:text-5xl font-bold text-[#071B3A]">
            Family, Elders &amp; Officiants
          </h2>
        </motion.div>

        {/* Tier 1: Spiritual Officiants */}
        <div className="grid grid-cols-1 gap-5 border-b border-[#D4AF65]/40 pb-10 text-center md:grid-cols-2">
          <div className="relative overflow-hidden rounded-2xl border border-[#D4AF65]/40 bg-gradient-to-b from-white via-[#FFFCF6] to-[#FAF2E3] px-5 py-7 shadow-[0_14px_34px_rgba(7,27,58,0.07)]">
            <div className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-transparent via-[#D4AF65] to-transparent" />
            <p className="text-xs uppercase tracking-[0.18em] text-[#A68238] font-semibold">
              {FAMILY_DIRECTORY.officiant.title}
            </p>
            <div className="mt-3 space-y-1">
              {FAMILY_DIRECTORY.officiant.names.map((name) => (
                <p key={name} className="font-serif text-2xl sm:text-3xl font-semibold text-[#123D75]">
                  {name}
                </p>
              ))}
            </div>
          </div>

          <div className="relative overflow-hidden rounded-2xl border border-[#D4AF65]/40 bg-gradient-to-b from-white via-[#FFFCF6] to-[#FAF2E3] px-5 py-7 shadow-[0_14px_34px_rgba(7,27,58,0.07)]">
            <div className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-transparent via-[#D4AF65] to-transparent" />
            <p className="text-xs uppercase tracking-[0.18em] text-[#A68238] font-semibold">
              {FAMILY_DIRECTORY.bauddhacharya.title}
            </p>
            <div className="mt-3 space-y-1">
              {FAMILY_DIRECTORY.bauddhacharya.names.map((name) => (
                <p key={name} className="font-serif text-xl sm:text-2xl font-semibold text-[#123D75]">
                  {name}
                </p>
              ))}
            </div>
          </div>
        </div>

        {/* Tier 2: Humble Hosts (Aaple Namra) */}
        <div className="py-10 border-b border-[#D4AF65]/40 text-center">
          <p className="text-xs uppercase tracking-[0.2em] text-[#A68238] font-semibold">
            {FAMILY_DIRECTORY.hosts.title}
          </p>
          <h3 className="mt-1 font-serif text-2xl sm:text-3xl font-bold text-[#123D75]">
            {FAMILY_DIRECTORY.hosts.subtitle}
          </h3>

          <div className="mx-auto mt-7 grid max-w-3xl grid-cols-1 gap-3 text-sm font-medium text-[#071B3A]/90 sm:grid-cols-2 sm:text-base">
            {FAMILY_DIRECTORY.hosts.couples.map((couple) => (
              <p key={couple} className="rounded-xl border border-[#D4AF65]/35 bg-gradient-to-r from-white via-[#FFFCF6] to-white px-4 py-3.5 shadow-[0_6px_18px_rgba(7,27,58,0.05)]">
                {couple}
              </p>
            ))}
          </div>
        </div>

        {/* Tier 3: Coordinators (Karyavahak) */}
        <div className="py-10 border-b border-[#D4AF65]/40 text-center">
          <p className="text-xs uppercase tracking-[0.2em] text-[#A68238] font-semibold">
            {FAMILY_DIRECTORY.coordinators.title}
          </p>
          <div className="mx-auto mt-6 grid max-w-4xl grid-cols-1 gap-3 text-sm text-[#071B3A]/85 sm:grid-cols-2 lg:grid-cols-3">
            {FAMILY_DIRECTORY.coordinators.names.map((name) => (
              <p key={name} className="rounded-xl border border-[#D4AF65]/30 bg-white/80 px-4 py-3 text-center shadow-[0_6px_16px_rgba(7,27,58,0.045)]">
                {name}
              </p>
            ))}
          </div>
        </div>

        {/* Tier 4: Distinguished Guests & Kilbil Parivar */}
        <div className="pt-10 grid grid-cols-1 md:grid-cols-2 gap-6 text-center">
          <div className="relative overflow-hidden rounded-2xl border border-[#D4AF65]/40 bg-gradient-to-b from-white via-[#FFFCF6] to-[#FAF2E3] px-5 py-7 shadow-[0_12px_30px_rgba(7,27,58,0.06)]">
            <div className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-transparent via-[#D4AF65] to-transparent" />
            <p className="text-xs uppercase tracking-[0.18em] text-[#A68238] font-semibold">
              {FAMILY_DIRECTORY.chiefGuests.title}
            </p>
            <div className="mt-4 space-y-2.5">
              {FAMILY_DIRECTORY.chiefGuests.guests.map((guest) => (
                <div key={guest.name}>
                  <p className="font-serif text-xl font-semibold text-[#123D75]">
                    {guest.name}
                  </p>
                  <p className="text-xs text-[#071B3A]/70">{guest.affiliation}</p>
                </div>
              ))}
            </div>
          </div>

          <div className="relative overflow-hidden rounded-2xl border border-[#D4AF65]/40 bg-gradient-to-b from-white via-[#FFFCF6] to-[#FAF2E3] px-5 py-7 shadow-[0_12px_30px_rgba(7,27,58,0.06)]">
            <div className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-transparent via-[#D4AF65] to-transparent" />
            <p className="text-xs uppercase tracking-[0.18em] text-[#A68238] font-semibold">
              {FAMILY_DIRECTORY.kilbilParivar.title}
            </p>
            <p className="mt-4 font-serif text-2xl font-semibold text-[#123D75]">
              {FAMILY_DIRECTORY.kilbilParivar.names.join(' · ')}
            </p>
          </div>
        </div>

        {/* Closing Family Signature */}
        <div className="mt-12 pt-8 border-t border-[#D4AF65]/40 text-center">
          <p className="font-serif text-xl sm:text-2xl italic font-semibold text-[#123D75]">
            {FAMILY_DIRECTORY.closingFamilyLine}
          </p>
        </div>
      </div>
    </section>
  );
};
