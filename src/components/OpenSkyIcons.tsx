import { Mic, MicOff } from "lucide-react";

interface OpenSkyMarkProps {
  size?: number;
  className?: string;
}

/**
 * Original geometric Open Sky horizon mark (Apache-2.0).
 */
export function OpenSkyMark({ size = 24, className = "" }: OpenSkyMarkProps) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 64 64"
      width={size}
      height={size}
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="osMarkBg" x1="6" y1="4" x2="58" y2="60" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#0A1628" />
          <stop offset="50%" stopColor="#0C356A" />
          <stop offset="100%" stopColor="#0EA5E9" />
        </linearGradient>
      </defs>
      <rect x="2" y="2" width="60" height="60" rx="15" fill="url(#osMarkBg)" />
      <rect
        x="2.75"
        y="2.75"
        width="58.5"
        height="58.5"
        rx="14.25"
        stroke="#E0F2FE"
        strokeOpacity="0.26"
        strokeWidth="1.5"
      />
      <path d="M32 14 L44 37 L32 31.5 L20 37 Z" fill="#F0F9FF" />
      <path
        d="M13 44 C21 39, 43 39, 51 44"
        stroke="#E0F2FE"
        strokeWidth="2.8"
        strokeLinecap="round"
      />
    </svg>
  );
}

interface HorizonVoiceOrbProps {
  size?: number;
  active: boolean;
  acting: boolean;
  energy: number;
  muted: boolean;
  onClick: () => void;
  title?: string;
}

/**
 * Original Open Sky audio-reactive Horizon Voice Orb.
 */
export function HorizonVoiceOrb({
  size = 64,
  active,
  acting,
  energy,
  muted,
  onClick,
  title,
}: HorizonVoiceOrbProps) {
  const clamped = Math.max(0, Math.min(1, energy));
  const haloScale = 1 + clamped * 0.34;
  const ringOpacity = active ? 0.4 + clamped * 0.45 : 0.25;

  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      aria-label={title || "Toggle microphone mute"}
      style={{ width: size, height: size }}
      className="relative flex items-center justify-center rounded-full border-0 bg-transparent p-0 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
    >
      {/* Expanding acoustic ripple */}
      <span
        className="pointer-events-none absolute inset-0 rounded-full transition-transform duration-75"
        style={{
          transform: `scale(${haloScale})`,
          opacity: ringOpacity,
          background: muted
            ? "radial-gradient(circle, rgba(245,158,11,0.38) 0%, rgba(245,158,11,0) 70%)"
            : acting
              ? "radial-gradient(circle, rgba(52,211,153,0.52) 0%, rgba(14,165,233,0) 72%)"
              : "radial-gradient(circle, rgba(56,189,248,0.52) 0%, rgba(14,165,233,0) 72%)",
        }}
      />

      {/* Core glass orb */}
      <span
        className={`relative flex h-full w-full items-center justify-center rounded-full border shadow-2xl transition-all duration-200 ${
          muted
            ? "border-amber-300/50 bg-gradient-to-br from-amber-500/80 to-amber-700/90 text-amber-50"
            : acting
              ? "border-emerald-300/60 bg-gradient-to-br from-sky-400 via-cyan-400 to-emerald-400 text-slate-950 shadow-[0_0_28px_rgba(16,185,129,0.45)]"
              : "border-sky-300/55 bg-gradient-to-br from-sky-400 via-sky-500 to-blue-600 text-white shadow-[0_0_26px_rgba(56,189,248,0.45)]"
        }`}
      >
        {muted ? <MicOff className="h-6 w-6" /> : <Mic className="h-6 w-6" />}
      </span>
    </button>
  );
}
