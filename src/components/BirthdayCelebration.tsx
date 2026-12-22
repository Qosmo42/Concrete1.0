import { useState } from 'react';
import { Flame, RotateCcw, Wind } from 'lucide-react';
import { EDITORIAL_ASSETS } from '../lib/assets';
import { audioEngine } from '../lib/audio';

interface BirthdayCelebrationProps {
  recipientName: string;
  candlesBlown: boolean;
  onAllBlown: () => void;
  onRelight: () => void;
  onTriggerConfetti: (intensity: 'grand') => void;
}

const CANDLE_COUNT = 7;

export function BirthdayCelebration({
  recipientName,
  candlesBlown,
  onAllBlown,
  onRelight,
  onTriggerConfetti,
}: BirthdayCelebrationProps) {
  const [lit, setLit] = useState<boolean[]>(() =>
    Array.from({ length: CANDLE_COUNT }, () => !candlesBlown)
  );
  const [smokeTick, setSmokeTick] = useState<number[]>(() =>
    Array.from({ length: CANDLE_COUNT }, () => 0)
  );
  const [countdown, setCountdown] = useState<number | null>(null);

  const anyLit = lit.some(Boolean);
  const litCount = lit.filter(Boolean).length;

  const extinguishOne = (index: number) => {
    if (!lit[index]) return;
    audioEngine.playSfx('blow');
    const next = [...lit];
    next[index] = false;
    setLit(next);
    setSmokeTick((prev) => prev.map((t, i) => (i === index ? t + 1 : t)));

    if (!next.some(Boolean)) {
      window.setTimeout(() => {
        audioEngine.playSfx('fanfare');
        onTriggerConfetti('grand');
        onAllBlown();
      }, 280);
    }
  };

  const blowOutAll = () => {
    if (!anyLit || countdown !== null) return;
    setCountdown(3);
    audioEngine.playSfx('pop');
    window.setTimeout(() => {
      setCountdown(2);
      audioEngine.playSfx('pop');
    }, 650);
    window.setTimeout(() => {
      setCountdown(1);
      audioEngine.playSfx('pop');
    }, 1300);
    window.setTimeout(() => {
      setCountdown(null);
      audioEngine.playSfx('blow');
      setLit(Array.from({ length: CANDLE_COUNT }, () => false));
      setSmokeTick((prev) => prev.map((t) => t + 1));
      window.setTimeout(() => {
        audioEngine.playSfx('fanfare');
        onTriggerConfetti('grand');
        onAllBlown();
      }, 320);
    }, 1950);
  };

  const handleRelight = () => {
    setLit(Array.from({ length: CANDLE_COUNT }, () => true));
    onRelight();
    audioEngine.playSfx('chime');
  };

  return (
    <section
      id="celebration"
      className="relative py-24 sm:py-32 bg-plum-velvet text-alabaster overflow-hidden border-t border-gold-champagne/20"
    >
      {/* Candlelit backdrop photography */}
      <div className="absolute inset-0">
        <img
          src={EDITORIAL_ASSETS.cakeBackdrop}
          alt="Warm amber candlelit celebration atmosphere with soft bokeh and dark silk drapes"
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          className="w-full h-full object-cover opacity-45"
        />
        <div
          className="absolute inset-0 bg-gradient-to-b from-plum-velvet/95 via-plum-velvet/75 to-plum-velvet/95"
          aria-hidden="true"
        />
      </div>

      <div className="relative z-10 max-w-4xl mx-auto px-5 sm:px-8 text-center space-y-10">
        <div className="space-y-4">
          <div className="text-xs font-mono text-gold-champagne tracking-wide">
            The Birthday Ritual · Make a Wish
          </div>
          <h2
            className="font-serif font-light text-alabaster tracking-tight leading-[1.08]"
            style={{ fontSize: 'clamp(2.1rem, 4.4vw, 3.6rem)' }}
          >
            {anyLit
              ? 'Tap each candle or blow them all out'
              : `Make a wish, ${recipientName}. The world is yours to explore!`}
          </h2>
          <p className="text-base text-alabaster/78 max-w-xl mx-auto leading-relaxed">
            {countdown !== null
              ? `Take a deep breath… ${countdown}`
              : anyLit
              ? `${litCount} candle${litCount === 1 ? '' : 's'} still glowing. Close your eyes, think of something wonderful, and blow them out.`
              : 'May every quiet hope you just wished for unfold beautifully this year.'}
          </p>
        </div>

        {/* Sculptural Layered Birthday Cake */}
        <div className="pt-12 pb-6 flex flex-col items-center select-none">
          {/* Interactive Candles Row */}
          <div className="flex items-end justify-center gap-2 sm:gap-6 relative z-20 -mb-2 px-1 max-w-full">
            {lit.map((isLit, i) => {
              const heightClass = i === 3 ? 'h-16 sm:h-20' : i % 2 === 0 ? 'h-12 sm:h-16' : 'h-14 sm:h-[72px]';
              return (
                <button
                  key={i}
                  type="button"
                  onClick={() => extinguishOne(i)}
                  aria-label={isLit ? `Blow out candle ${i + 1}` : `Candle ${i + 1} blown out`}
                  className="relative flex flex-col items-center focus-visible:outline-gold-champagne px-1 pt-10 group"
                >
                  {/* Flame */}
                  {isLit ? (
                    <span className="absolute top-0 left-1/2 -translate-x-1/2 flex items-center justify-center pointer-events-none">
                      <span className="absolute w-9 h-9 rounded-full bg-amber-300/35 blur-md" />
                      <span className="candle-flame block w-4 h-7 rounded-full bg-gradient-to-t from-tangerine via-amber-300 to-yellow-50 shadow-[0_0_16px_rgba(255,196,60,0.85)]" />
                    </span>
                  ) : (
                    smokeTick[i] > 0 && (
                      <span
                        key={smokeTick[i]}
                        aria-hidden="true"
                        className="candle-smoke absolute top-4 left-1/2 w-3.5 h-3.5 rounded-full bg-alabaster/55 blur-[3px] pointer-events-none"
                      />
                    )
                  )}

                  {/* Wick */}
                  <span className="w-[2px] h-2.5 bg-plum-ink/90 block" aria-hidden="true" />

                  {/* Wax candle body */}
                  <span
                    className={`w-3.5 sm:w-4 ${heightClass} rounded-t-xs block shadow-inner transition-transform group-hover:scale-105 ${
                      i % 3 === 0
                        ? 'bg-gradient-to-b from-gold-soft via-[#e4c47d] to-gold-champagne'
                        : i % 3 === 1
                        ? 'bg-gradient-to-b from-[#fce3ec] via-rose-electric/80 to-[#9f1550]'
                        : 'bg-gradient-to-b from-alabaster via-[#e7dfd7] to-[#cbbcb0]'
                    }`}
                  />
                </button>
              );
            })}
          </div>

          {/* Top cake tier */}
          <div className="relative w-[78%] max-w-[320px] h-14 sm:h-16 bg-gradient-to-b from-[#faf2e8] to-[#ebd9c7] rounded-t-md shadow-xl border-b border-gold-champagne/40 z-10 overflow-hidden">
            {/* Scalloped rose frosting drip */}
            <div className="flex justify-around w-full">
              {Array.from({ length: 8 }).map((_, i) => (
                <span
                  key={i}
                  className="w-7 sm:w-9 h-4 sm:h-5 bg-rose-electric/90 rounded-b-full block -mt-0.5"
                />
              ))}
            </div>
            <div className="absolute inset-x-0 bottom-2 flex justify-center gap-4">
              {Array.from({ length: 5 }).map((_, i) => (
                <span key={i} className="w-1.5 h-1.5 rounded-full bg-gold-champagne" />
              ))}
            </div>
          </div>

          {/* Bottom cake tier */}
          <div className="relative w-[90%] max-w-[416px] h-20 sm:h-24 bg-gradient-to-b from-[#3b1b52] to-[#261036] border-t-2 border-gold-champagne/60 rounded-t-sm shadow-2xl flex items-center justify-center">
            <div className="border-y border-gold-champagne/45 w-full py-2.5 px-2 text-center">
              <span className="font-serif italic text-base sm:text-xl text-gold-soft tracking-wide">
                Happy Birthday, {recipientName}
              </span>
            </div>
          </div>

          {/* Cake stand pedestal */}
          <div className="w-full max-w-[464px] h-4 bg-gradient-to-r from-[#8e6a26] via-gold-soft to-[#8e6a26] rounded-full shadow-2xl" />
          <div className="w-24 sm:w-28 h-5 bg-gradient-to-r from-[#7c5c20] via-gold-champagne to-[#7c5c20] rounded-b-md" />
          <div className="w-36 sm:w-48 h-2.5 bg-gold-champagne/80 rounded-full shadow-md" />
        </div>

        {/* Action controls */}
        <div className="flex flex-wrap items-center justify-center gap-4 pt-2">
          {anyLit ? (
            <button
              type="button"
              onClick={blowOutAll}
              disabled={countdown !== null}
              className="inline-flex items-center gap-2.5 px-7 py-4 text-sm font-medium bg-rose-electric text-alabaster rounded-sm hover:bg-[#b8195b] transition-colors shadow-lg disabled:opacity-75"
            >
              <Wind className="w-4 h-4" />
              <span>{countdown !== null ? `Blowing in ${countdown}…` : 'Blow out the candles'}</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={handleRelight}
              className="inline-flex items-center gap-2.5 px-6 py-3.5 text-sm font-medium bg-alabaster/12 text-alabaster border border-gold-champagne/50 rounded-sm hover:bg-alabaster/20 transition-colors"
            >
              <RotateCcw className="w-4 h-4" />
              <span>Relight candles & wish again</span>
            </button>
          )}
          {!anyLit && (
            <button
              type="button"
              onClick={() => {
                onTriggerConfetti('grand');
                audioEngine.playSfx('sparkle');
              }}
              className="inline-flex items-center gap-2 px-6 py-3.5 text-sm font-medium bg-gold-champagne text-plum-velvet rounded-sm hover:bg-gold-soft transition-colors"
            >
              <Flame className="w-4 h-4" />
              <span>More confetti</span>
            </button>
          )}
        </div>
      </div>
    </section>
  );
}
