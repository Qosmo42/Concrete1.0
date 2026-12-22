import React from 'react';
import { motion } from 'framer-motion';
import { RotateCcw } from 'lucide-react';
import {
  BuddhistFlagRibbon,
  DharmachakraSVG,
  FloatingAmbience,
  LotusFlowerSVG,
  ViharaArchBackdrop,
} from './BuddhistMotifs';

interface ClosingSectionProps {
  onBackToTop: () => void;
}

export const ClosingSection: React.FC<ClosingSectionProps> = ({ onBackToTop }) => {
  return (
    <footer id="closing" className="relative overflow-hidden bg-gradient-to-b from-[#123D75] via-[#0B2752] to-[#071B3A] pt-20 pb-14 text-[#FFF9ED]">
      <ViharaArchBackdrop className="pointer-events-none absolute inset-0 h-full w-full opacity-45" />
      <FloatingAmbience density="subtle" />

      <div className="relative z-10 mx-auto max-w-3xl px-4 sm:px-6 text-center">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: '-60px' }}
          transition={{ duration: 0.8 }}
          className="flex flex-col items-center"
        >
          <div className="relative mb-6">
            <div className="animate-shimmer-gold absolute inset-0 rounded-full bg-[#D4AF65]/25 blur-xl" />
            <DharmachakraSVG className="relative h-20 w-20 sm:h-24 sm:w-24 animate-spin-dharma" />
          </div>

          <BuddhistFlagRibbon className="mb-5" />

          <h2 className="font-serif text-3xl sm:text-4xl md:text-5xl font-semibold text-[#FFF9ED] leading-tight">
            Your Presence Is Our Greatest Blessing
          </h2>

          <p className="mt-4 font-serif text-lg sm:text-2xl italic text-[#E8C984]">
            Join Us as We Begin a Beautiful New Chapter Together.
          </p>

          <div className="my-8 flex items-center justify-center gap-4">
            <span className="h-[1px] w-14 bg-[#D4AF65]/50" />
            <LotusFlowerSVG className="h-6 w-10 text-[#D4AF65]" />
            <span className="h-[1px] w-14 bg-[#D4AF65]/50" />
          </div>

          <p className="font-serif text-3xl sm:text-4xl font-bold tracking-widest text-[#FFF9ED]">
            TUSHAR &amp; SAKSHI
          </p>

          <p className="mt-2 text-sm tracking-[0.2em] uppercase text-[#E8C984]/90">
            With Love and Gratitude
          </p>

          {/* Clickable Closing Couple Photo to Restart UI & Music */}
          <div className="relative mt-10 flex flex-col items-center">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -inset-6 rounded-full bg-[radial-gradient(circle,rgba(212,175,101,0.22)_0%,transparent_70%)] blur-2xl"
            />
            <button
              type="button"
              onClick={onBackToTop}
              aria-label="Replay invitation and music from the start"
              className="group relative w-full max-w-[290px] sm:max-w-[330px] cursor-pointer overflow-hidden rounded-2xl border-2 border-[#D4AF65]/80 bg-[#071B3A] p-1.5 shadow-[0_26px_70px_rgba(0,0,0,0.52)] transition-all duration-300 hover:-translate-y-1 hover:border-[#F2D794] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#E8C984]"
            >
              <div className="relative aspect-[3/4] overflow-hidden rounded-xl border border-[#D4AF65]/35 bg-[#05142C]">
                <img
                  src="/assets/aistudio/tushar1_04a194ea.jpg"
                  alt="Tushar and Sakshi walking together down a tree-lined path"
                  className="h-full w-full object-cover object-center transition-transform duration-700 ease-out group-hover:scale-105"
                />
                <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#071B3A]/85 via-[#071B3A]/10 to-transparent" />
                <div className="absolute inset-x-0 bottom-0 flex flex-col items-center gap-1.5 px-4 pb-5 pt-10">
                  <span className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-[#F2D794]/80 bg-[#071B3A]/75 text-[#E8C984] shadow-lg backdrop-blur-sm transition-transform duration-300 group-hover:scale-110 group-hover:bg-[#123D75]">
                    <RotateCcw className="h-4.5 w-4.5" />
                  </span>
                  <span className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#FFF9ED] drop-shadow-sm">
                    Tap to Replay
                  </span>
                </div>
              </div>
            </button>
          </div>
        </motion.div>

        <div className="mt-14 pt-6 border-t border-[#D4AF65]/20 text-xs text-[#FFF9ED]/60">
          <p>
            Sunday, 14 February 2027 · 6:05 PM · Shri Bapdev Maharaj Lawns, Kiwale, Pune
          </p>
        </div>
      </div>
    </footer>
  );
};
