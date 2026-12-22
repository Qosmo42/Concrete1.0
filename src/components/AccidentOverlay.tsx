import React, { useEffect, useState } from 'react';

/** One beat of the Genesis accident. `mood` drives the screen treatment. */
interface Beat {
  speaker?: string;
  text: string;
  mood: 'scene' | 'alarm' | 'flash' | 'dark';
  /** seconds before it moves on by itself */
  auto: number;
}

export const ACCIDENT_BEATS: Beat[] = [
  { speaker: 'Dr. Aris Thorne', text: 'Thank you. Set it on the bench… slowly. Don’t shake it.', mood: 'scene', auto: 4.5 },
  { text: 'The parcel is warm in your hands. Too warm. It’s humming.', mood: 'scene', auto: 4 },
  { speaker: 'Lab alarm', text: 'WARNING. Genesis core unstable. Containment failing.', mood: 'alarm', auto: 4 },
  { speaker: 'Dr. Aris Thorne', text: 'No, no, no, that’s not possible! Drop it! Get away from—', mood: 'alarm', auto: 3.5 },
  { text: 'The canister cracks. Blue light pours out of it and wraps around your arms.', mood: 'alarm', auto: 4.5 },
  { text: 'It burns. It’s going into you. You can’t let go.', mood: 'alarm', auto: 4 },
  { text: '', mood: 'flash', auto: 1.6 },
  { text: 'Your heart stops.', mood: 'dark', auto: 3.5 },
  { text: 'In the silence, the light inside you is still moving. Looking for a shape.', mood: 'dark', auto: 5 },
  { text: 'What will it become?', mood: 'dark', auto: 3.5 },
];

interface Props {
  onBeat: (i: number) => void;
  onDone: () => void;
}

/** Letterboxed cutscene for the lab accident. Tap to go faster; Skip jumps to the choice. */
export const AccidentOverlay: React.FC<Props> = ({ onBeat, onDone }) => {
  const [i, setI] = useState(0);
  const beat = ACCIDENT_BEATS[i];

  useEffect(() => {
    onBeat(i);
    const t = window.setTimeout(() => next(), beat.auto * 1000);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [i]);

  const next = () => {
    if (i + 1 >= ACCIDENT_BEATS.length) onDone();
    else setI(i + 1);
  };

  const dark = beat.mood === 'dark';
  return (
    <div className="fixed inset-0 z-50 select-none" onClick={next}>
      {/* red alarm pulse */}
      {beat.mood === 'alarm' && <div className="pointer-events-none absolute inset-0 animate-[alarmPulse_0.9s_ease-in-out_infinite] shadow-[inset_0_0_90px_30px_rgba(220,38,38,0.75)]" />}
      {beat.mood === 'flash' && <div className="genesis-flash pointer-events-none absolute inset-0 bg-white" />}
      {dark && <div className="pointer-events-none absolute inset-0 animate-[fadeIn_1.2s_ease] bg-black" />}

      {/* cinema bars */}
      <div className="pointer-events-none absolute inset-x-0 top-0 h-[9dvh] bg-black" />
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-[9dvh] bg-black" />

      {beat.text && (
        <div
          className={`absolute inset-x-0 flex justify-center px-4 ${dark ? 'top-1/2 -translate-y-1/2' : 'bottom-[11dvh]'}`}
        >
          <div key={i} className={`max-w-xl animate-[fadeIn_0.5s_ease] text-center ${dark ? '' : 'rounded-xl bg-black/65 px-4 py-2.5'}`}>
            {beat.speaker && (
              <div
                className={`mb-1 font-display text-[11px] font-bold uppercase tracking-[0.2em] ${
                  beat.speaker === 'Lab alarm' ? 'text-red-400' : 'text-emerald-300'
                }`}
              >
                {beat.speaker}
              </div>
            )}
            <p className={`font-display leading-snug text-white ${dark ? 'text-xl sm:text-2xl' : 'text-base sm:text-lg'}`}>{beat.text}</p>
          </div>
        </div>
      )}

      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onDone();
        }}
        className="absolute right-3 top-[calc(9dvh+8px)] rounded-lg border border-white/20 bg-black/50 px-3 py-1.5 text-xs font-bold text-white/80"
      >
        Skip
      </button>
    </div>
  );
};
