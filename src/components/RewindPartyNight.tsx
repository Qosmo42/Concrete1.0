import { useState } from 'react';
import { Award, Check, Play, Sparkles } from 'lucide-react';
import { audioEngine } from '../lib/audio';

interface RewindPartyNightProps {
  recipientName: string;
  onTriggerConfetti: (intensity: 'grand' | 'medium') => void;
}

const REWIND_BEATS = [
  {
    step: '01',
    headline: 'One party.',
    detail: 'Just a regular night — until your energy walked into the picture and shifted the whole room.',
  },
  {
    step: '02',
    headline: 'One unforgettable personality.',
    detail: 'Those dance moves? Unforgettable. Open, warm, friendly, and ridiculously easy to talk to.',
  },
  {
    step: '03',
    headline: 'One instant connection.',
    detail: 'No awkward introductions, no forced small talk. We naturally connected and simply vibed.',
  },
  {
    step: '04',
    headline: 'A friendship worth celebrating.',
    detail: 'Sharp wit, playful teasing, cheeky jokes, and genuine affection — still going strong.',
  },
];

function DiscoBallSvg() {
  return (
    <div className="relative flex flex-col items-center select-none" aria-hidden="true">
      {/* Hanging cable */}
      <div className="w-[2px] h-10 bg-gradient-to-b from-gold-champagne/20 to-gold-soft/80" />
      {/* Mirror ball sphere */}
      <div className="relative w-24 h-24 sm:w-28 sm:h-28 rounded-full overflow-hidden shadow-[0_0_55px_rgba(255,212,92,0.32)] border border-white/30">
        <div
          className="absolute inset-0 disco-spin"
          style={{
            background:
              'repeating-conic-gradient(from 0deg, #faf7f2 0deg 15deg, #c7b5d6 15deg 30deg, #e7c677 30deg 45deg, #f48cc0 45deg 60deg)',
          }}
        />
        {/* Horizontal facet lines */}
        <div
          className="absolute inset-0"
          style={{
            backgroundImage:
              'repeating-linear-gradient(to bottom, rgba(25,12,38,0.38) 0px, rgba(25,12,38,0.38) 1px, transparent 1px, transparent 13px)',
          }}
        />
        {/* Spherical glossy highlight & shadow */}
        <div
          className="absolute inset-0 rounded-full"
          style={{
            background:
              'radial-gradient(circle at 32% 28%, rgba(255,255,255,0.68), rgba(255,255,255,0.08) 38%, rgba(18,8,30,0.62) 86%)',
          }}
        />
      </div>
    </div>
  );
}

export function RewindPartyNight({ recipientName, onTriggerConfetti }: RewindPartyNightProps) {
  const [activeBeat, setActiveBeat] = useState(0);
  const [awardClaimed, setAwardClaimed] = useState(false);

  const cycleBeat = () => {
    const next = (activeBeat + 1) % REWIND_BEATS.length;
    setActiveBeat(next);
    audioEngine.playSfx('pop');
  };

  const claimAward = () => {
    setAwardClaimed(true);
    onTriggerConfetti('grand');
    audioEngine.playSfx('fanfare');
  };

  return (
    <section
      id="rewind"
      aria-label="It All Started at a Party — Rewind: The Night We First Vibed"
      className="relative bg-[#130820] text-alabaster py-24 sm:py-32 border-b border-gold-champagne/25 overflow-hidden"
    >
      {/* Sweeping cinematic disco spotlights */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
        <div
          className="beam-left absolute -top-10 left-[22%] w-64 h-[520px] blur-2xl"
          style={{
            background:
              'linear-gradient(to bottom, rgba(212,32,106,0.38), rgba(212,32,106,0.02) 78%, transparent)',
          }}
        />
        <div
          className="beam-right absolute -top-10 right-[22%] w-64 h-[520px] blur-2xl"
          style={{
            background:
              'linear-gradient(to bottom, rgba(198,150,58,0.34), rgba(154,124,184,0.08) 65%, transparent)',
          }}
        />
        <div
          className="absolute inset-0"
          style={{
            background:
              'radial-gradient(circle at 50% 0%, rgba(198,150,58,0.16), transparent 48%)',
          }}
        />
      </div>

      <div className="relative z-10 max-w-6xl mx-auto px-5 sm:px-8">
        {/* Top disco ball centerpiece */}
        <div className="flex flex-col items-center text-center mb-14 space-y-5">
          <DiscoBallSvg />
          <div className="space-y-3 max-w-3xl">
            <div className="text-xs font-mono text-gold-champagne tracking-[0.14em]">
              REWIND · THE NIGHT WE FIRST VIBED
            </div>
            <h2
              className="font-serif font-light text-alabaster tracking-tight leading-[1.06]"
              style={{ fontSize: 'clamp(2.25rem, 5vw, 4rem)' }}
            >
              It All Started at a Party
            </h2>
            <p className="text-base sm:text-lg text-alabaster/78 leading-relaxed max-w-2xl mx-auto">
              What first caught my attention was your wonderful energy. Those dance moves made an instant impression, you were so open, friendly and easy to talk to — and we naturally clicked from the very first meeting.
            </p>
          </div>
        </div>

        {/* Interactive 4-beat cinematic timeline */}
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-10">
          {REWIND_BEATS.map((beat, idx) => {
            const selected = idx === activeBeat;
            return (
              <button
                key={beat.step}
                type="button"
                onClick={() => {
                  setActiveBeat(idx);
                  audioEngine.playSfx('chime');
                }}
                className={`text-left p-6 rounded-sm border transition-all duration-300 flex flex-col justify-between min-h-[168px] ${
                  selected
                    ? 'bg-[#251238] border-gold-champagne shadow-[0_0_28px_rgba(198,150,58,0.22)] -translate-y-1'
                    : 'bg-white/[0.04] border-white/15 hover:border-gold-champagne/50'
                }`}
              >
                <span className="font-mono text-[11px] text-gold-soft">{beat.step}</span>
                <h3 className="font-serif text-xl sm:text-2xl text-alabaster leading-snug pt-3">
                  {beat.headline}
                </h3>
              </button>
            );
          })}
        </div>

        {/* Active Spotlight Beat Stage + Playful Dance-Floor Energy Award */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
          <div className="lg:col-span-7 bg-[#1d0e2c]/90 border border-gold-champagne/30 p-7 sm:p-9 rounded-sm flex flex-col justify-between gap-6">
            <div key={activeBeat} className="space-y-3 card-reveal">
              <div className="text-xs font-mono text-rose-soft">
                Spotlight {REWIND_BEATS[activeBeat].step} of 04
              </div>
              <h3 className="font-serif italic text-3xl sm:text-4xl text-gold-soft leading-tight">
                {REWIND_BEATS[activeBeat].headline}
              </h3>
              <p className="text-base sm:text-lg text-alabaster/85 leading-relaxed">
                {REWIND_BEATS[activeBeat].detail}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={cycleBeat}
                className="inline-flex items-center gap-2.5 min-h-[44px] px-5 py-3 text-xs sm:text-sm font-medium bg-white/10 text-alabaster border border-gold-champagne/40 rounded-sm hover:bg-gold-champagne hover:text-plum-velvet transition-colors"
              >
                <Play className="w-3.5 h-3.5" />
                <span>Next rewind moment</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setActiveBeat(0);
                  audioEngine.playSfx('chime');
                }}
                className="min-h-[44px] px-4 py-3 text-xs sm:text-sm text-alabaster/75 hover:text-gold-soft underline underline-offset-4 transition-colors"
              >
                Replay the Beginning
              </button>
            </div>
          </div>

          {/* Best Dance-Floor Energy Award */}
          <div className="lg:col-span-5 bg-gradient-to-br from-[#2a1236] to-[#1a0b24] border border-rose-electric/45 p-7 sm:p-9 rounded-sm flex flex-col justify-between gap-6">
            <div className="space-y-3">
              <div className="flex items-center justify-between text-xs font-mono text-gold-soft">
                <span>Official Party Trophy</span>
                <Award className="w-5 h-5 text-gold-champagne" />
              </div>
              <h3 className="font-serif text-2xl sm:text-3xl text-alabaster leading-snug">
                &ldquo;Best Dance-Floor Energy&rdquo;
              </h3>
              <p className="text-sm text-alabaster/78 leading-relaxed">
                Unanimously awarded to <span className="text-gold-soft font-medium">{recipientName}</span> for making an unforgettable first impression — encore politely requested.
              </p>
            </div>

            {awardClaimed ? (
              <div className="inline-flex items-center gap-2 text-xs font-mono text-gold-soft pt-2 card-reveal">
                <Check className="w-4 h-4" />
                <span>Trophy claimed with standing ovation!</span>
              </div>
            ) : (
              <button
                type="button"
                onClick={claimAward}
                className="inline-flex items-center justify-center gap-2 px-5 py-3 text-xs sm:text-sm font-medium bg-rose-electric text-alabaster rounded-sm hover:bg-gold-champagne hover:text-plum-velvet transition-colors"
              >
                <Sparkles className="w-4 h-4" />
                <span>Claim your trophy</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
