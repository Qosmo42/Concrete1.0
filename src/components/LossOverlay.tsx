import React, { useState } from 'react';

interface LossOverlayProps {
  speaker: string;
  lines: string[];
  onDone: () => void;
}

/** A story fight you were meant to lose: the screen goes dark, the winner talks, you wake up. */
export const LossOverlay: React.FC<LossOverlayProps> = ({ speaker, lines, onDone }) => {
  const [i, setI] = useState(0);
  const last = i >= lines.length;
  const next = () => (last ? onDone() : setI((v) => v + 1));
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/95 p-6" onClick={next}>
      <div className="w-full max-w-md text-center">
        {!last ? (
          <>
            <div className="mb-3 font-display text-xs font-bold uppercase tracking-[0.25em] text-purple-400">{speaker}</div>
            <p key={i} className="animate-[fadeIn_0.5s_ease] font-display text-lg leading-snug text-white sm:text-xl">
              “{lines[i]}”
            </p>
          </>
        ) : (
          <>
            <div className="mb-2 font-display text-2xl font-bold text-white">You blacked out.</div>
            <p className="text-sm text-slate-400">He was too strong. For now.</p>
          </>
        )}
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            next();
          }}
          className="mt-8 rounded-xl border border-white/20 bg-white/10 px-6 py-3 font-display text-sm font-bold text-white active:scale-95"
        >
          {last ? 'Wake up' : 'Continue'}
        </button>
      </div>
    </div>
  );
};
