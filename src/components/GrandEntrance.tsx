import { useState } from 'react';
import { ArrowRight, Sparkles } from 'lucide-react';
import { EDITORIAL_ASSETS } from '../lib/assets';

interface GrandEntranceProps {
  recipientName: string;
  editionLabel: string;
  onEnter: (withCelebration: boolean) => void;
}

export function GrandEntrance({ recipientName, editionLabel, onEnter }: GrandEntranceProps) {
  const [exiting, setExiting] = useState(false);

  const handleBegin = (withCelebration: boolean) => {
    setExiting(true);
    window.setTimeout(() => {
      onEnter(withCelebration);
    }, 520);
  };

  return (
    <section
      aria-label="Birthday introduction"
      className={`fixed inset-0 z-50 flex flex-col justify-between overflow-hidden bg-plum-velvet text-alabaster transition-all duration-500 ease-out ${
        exiting ? 'opacity-0 scale-[1.03] pointer-events-none' : 'opacity-100 scale-100'
      }`}
    >
      {/* Editorial background photography with measured scrim */}
      <div className="absolute inset-0">
        <img
          src={EDITORIAL_ASSETS.entranceArt}
          alt="Flowing silk ribbons in electric pink, deep plum, warm orange, and gold foil"
          referrerPolicy="no-referrer"
          className="w-full h-full object-cover object-center sm:object-right opacity-90"
        />
        <div
          className="absolute inset-0 bg-gradient-to-r from-plum-velvet/95 via-plum-velvet/75 to-plum-velvet/25"
          aria-hidden="true"
        />
        <div
          className="absolute inset-0 bg-gradient-to-t from-plum-velvet/90 via-transparent to-plum-velvet/50"
          aria-hidden="true"
        />
      </div>

      {/* Subtle golden hairline frame */}
      <div
        className="pointer-events-none absolute inset-4 sm:inset-7 border border-gold-champagne/25"
        aria-hidden="true"
      />

      {/* Top quiet header */}
      <div className="relative z-10 flex items-center justify-between px-5 sm:px-14 pt-6 sm:pt-12 gap-3">
        <div className="flex items-center gap-2 text-[11px] sm:text-xs tracking-wide text-gold-soft/90 font-mono truncate">
          <span>{editionLabel}</span>
          <span aria-hidden="true">·</span>
          <span>For {recipientName}</span>
        </div>
        <button
          type="button"
          onClick={() => handleBegin(false)}
          className="min-h-[40px] px-2 text-xs font-medium text-alabaster/80 hover:text-alabaster underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
        >
          Skip intro
        </button>
      </div>

      {/* Center hero typography */}
      <div className="relative z-10 flex-1 flex items-center px-5 sm:px-14 lg:px-20">
        <div className="max-w-2xl space-y-5 sm:space-y-6 fade-up-settle">
          <div className="flex items-center gap-2.5 text-xs sm:text-sm font-medium text-gold-champagne">
            <Sparkles className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>A birthday celebration made just for you</span>
          </div>

          <h1
            className="font-serif font-light text-alabaster tracking-tight leading-[1.08]"
            style={{ fontSize: 'clamp(2rem, 5.2vw, 4.4rem)' }}
          >
            Hey, <span className="italic text-gold-soft">{recipientName}!</span> This one is all about you.
          </h1>

          <p className="text-base sm:text-lg leading-relaxed text-alabaster/85 max-w-xl">
            Someone very special deserves something a little different today. So I created a little world just for you. Ready to explore?
          </p>

          <div className="pt-2 flex flex-wrap items-center gap-4">
            <button
              type="button"
              onClick={() => handleBegin(true)}
              className="group inline-flex items-center justify-center gap-3 min-h-[52px] px-7 py-4 text-sm sm:text-base font-medium bg-rose-electric text-alabaster rounded-sm hover:bg-[#b8195b] transition-all duration-200 shadow-lg shadow-rose-electric/25 whitespace-nowrap"
            >
              <span>Start the Experience</span>
              <ArrowRight className="w-4 h-4 transition-transform duration-200 group-hover:translate-x-1" />
            </button>
          </div>
        </div>
      </div>

      {/* Bottom editorial caption */}
      <div className="relative z-10 px-8 sm:px-14 pb-8 sm:pb-12 flex flex-wrap items-center justify-between gap-4 text-xs text-alabaster/65">
        <span>Six interactive chapters · Memories, notes, arcade, vault & finale</span>
        <span className="font-mono">Optional audio available inside</span>
      </div>
    </section>
  );
}
