import { useEffect, useState } from 'react';

interface PreloaderCurtainProps {
  onComplete: () => void;
}

export function PreloaderCurtain({ onComplete }: PreloaderCurtainProps) {
  const [phase, setPhase] = useState<'drawing' | 'revealing' | 'done'>('drawing');

  useEffect(() => {
    const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) {
      setPhase('done');
      onComplete();
      return;
    }

    const t1 = setTimeout(() => setPhase('revealing'), 1250);
    const t2 = setTimeout(() => {
      setPhase('done');
      onComplete();
    }, 2050);

    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, [onComplete]);

  if (phase === 'done') return null;

  return (
    <div
      className={`fixed inset-0 z-[110] flex flex-col items-center justify-center bg-[#0b0a0c] transition-all duration-[800ms] ease-[cubic-bezier(0.76,0,0.24,1)] ${
        phase === 'revealing'
          ? 'pointer-events-none -translate-y-full opacity-95'
          : 'translate-y-0 opacity-100'
      }`}
    >
      {/* Subtle radial plum-gold glow */}
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(circle at 50% 48%, rgba(66,22,43,0.32) 0%, rgba(11,10,12,0.95) 62%)',
        }}
      />

      <div className="relative z-10 flex flex-col items-center text-center">
        {/* Octagonal Place Vendôme Crest */}
        <svg
          width="52"
          height="52"
          viewBox="0 0 64 64"
          fill="none"
          className="mb-6 text-[#c9a76d]"
        >
          <polygon
            points="22,4 42,4 60,22 60,42 42,60 22,60 4,42 4,22"
            stroke="currentColor"
            strokeWidth="1"
            strokeDasharray="220"
            strokeDashoffset="220"
            className="animate-[dashDraw_1.1s_cubic-bezier(0.22,1,0.36,1)_forwards]"
          />
          <circle
            cx="32"
            cy="32"
            r="16"
            stroke="rgba(230,207,162,0.38)"
            strokeWidth="0.75"
          />
          <path
            d="M36 22c-5 0-8 3-8 6.5 0 4.5 9 4.2 9 8.8 0 3.2-3 5.2-7.5 5.2-2.6 0-4.8-.8-6-2"
            stroke="#e6cfa2"
            strokeWidth="1.2"
            strokeLinecap="round"
          />
        </svg>

        <p className="font-sans-ui mb-2 text-[10px] tracking-[0.42em] text-[#c9a76d] uppercase">
          Place Vendôme · Paris
        </p>

        <h2 className="font-serif-editorial text-4xl font-light tracking-[0.22em] text-[#f6f1e7] uppercase sm:text-5xl">
          Maison Sélène
        </h2>

        {/* Animated Champagne Hairline */}
        <div className="mt-6 h-[1px] w-40 overflow-hidden bg-[#c9a76d]/20">
          <div className="h-full w-full origin-left animate-[scaleLine_1.15s_cubic-bezier(0.22,1,0.36,1)_forwards] bg-gradient-to-r from-[#c9a76d] via-[#e6cfa2] to-[#cfa093]" />
        </div>

        <p className="font-serif-editorial mt-4 text-sm italic tracking-wider text-[#b9ad96]">
          Haute Joaillerie · Edition MMXXVI
        </p>
      </div>

      <button
        type="button"
        onClick={() => {
          setPhase('revealing');
          setTimeout(() => {
            setPhase('done');
            onComplete();
          }, 500);
        }}
        className="font-sans-ui absolute bottom-10 text-[10px] tracking-[0.32em] text-[#a79ba4] uppercase transition-colors hover:text-[#e6cfa2]"
      >
        Skip Curtain →
      </button>

      <style>{`
        @keyframes dashDraw {
          to { stroke-dashoffset: 0; }
        }
        @keyframes scaleLine {
          from { transform: scaleX(0); }
          to { transform: scaleX(1); }
        }
      `}</style>
    </div>
  );
}
