import { useId } from 'react';
import { cn } from '../lib/utils.ts';
import type { BodyType, Car } from '../types/index.ts';

interface VehicleSilhouetteProps {
  car: Pick<Car, 'id' | 'make' | 'model' | 'year' | 'bodyType' | 'color' | 'paintHex'>;
  compact?: boolean;
  className?: string;
}

function SilhouetteSvg({ bodyType, paintHex }: { bodyType: BodyType; paintHex: string }) {
  const gradId = useId().replace(/:/g, '');
  const stroke = 'rgba(255,255,255,0.72)';

  if (bodyType === 'SUV') {
    return (
      <svg viewBox="0 0 360 140" className="w-full h-auto max-w-[82%]" fill="none" aria-hidden="true">
        <defs>
          <linearGradient id={gradId} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor={paintHex} stopOpacity="0.62" />
            <stop offset="100%" stopColor="#161620" stopOpacity="0.94" />
          </linearGradient>
        </defs>
        <path
          d="M28 96 L36 66 L74 58 L112 28 L272 28 L314 54 L334 62 L338 96 L316 98 A24 24 0 0 0 268 98 L130 98 A24 24 0 0 0 82 98 Z"
          fill={`url(#${gradId})`}
          stroke={stroke}
          strokeWidth="1.6"
          strokeLinejoin="round"
        />
        <path
          d="M118 34 L176 34 L176 58 L88 58 Z M184 34 L264 34 L298 58 L184 58 Z"
          fill="rgba(11,11,15,0.72)"
          stroke="rgba(255,255,255,0.28)"
          strokeWidth="1.1"
          strokeLinejoin="round"
        />
        <line x1="36" y1="74" x2="328" y2="74" stroke="rgba(255,255,255,0.18)" strokeWidth="1" />
        <circle cx="106" cy="98" r="19" fill="#0B0B0F" stroke={stroke} strokeWidth="2.2" />
        <circle cx="106" cy="98" r="10" fill="none" stroke="rgba(255,255,255,0.32)" strokeWidth="1.2" />
        <circle cx="292" cy="98" r="19" fill="#0B0B0F" stroke={stroke} strokeWidth="2.2" />
        <circle cx="292" cy="98" r="10" fill="none" stroke="rgba(255,255,255,0.32)" strokeWidth="1.2" />
      </svg>
    );
  }

  if (bodyType === 'Hatchback') {
    return (
      <svg viewBox="0 0 360 140" className="w-full h-auto max-w-[76%]" fill="none" aria-hidden="true">
        <defs>
          <linearGradient id={gradId} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor={paintHex} stopOpacity="0.64" />
            <stop offset="100%" stopColor="#161620" stopOpacity="0.94" />
          </linearGradient>
        </defs>
        <path
          d="M42 98 L48 70 L94 60 L132 32 L254 32 L302 60 L318 76 L318 98 L294 98 A22 22 0 0 0 250 98 L138 98 A22 22 0 0 0 94 98 Z"
          fill={`url(#${gradId})`}
          stroke={stroke}
          strokeWidth="1.6"
          strokeLinejoin="round"
        />
        <path
          d="M138 38 L194 38 L194 60 L108 60 Z M202 38 L248 38 L282 60 L202 60 Z"
          fill="rgba(11,11,15,0.72)"
          stroke="rgba(255,255,255,0.28)"
          strokeWidth="1.1"
          strokeLinejoin="round"
        />
        <circle cx="116" cy="98" r="18" fill="#0B0B0F" stroke={stroke} strokeWidth="2.2" />
        <circle cx="116" cy="98" r="9.5" fill="none" stroke="rgba(255,255,255,0.32)" strokeWidth="1.2" />
        <circle cx="272" cy="98" r="18" fill="#0B0B0F" stroke={stroke} strokeWidth="2.2" />
        <circle cx="272" cy="98" r="9.5" fill="none" stroke="rgba(255,255,255,0.32)" strokeWidth="1.2" />
      </svg>
    );
  }

  if (bodyType === 'Electric') {
    return (
      <svg viewBox="0 0 360 140" className="w-full h-auto max-w-[82%]" fill="none" aria-hidden="true">
        <defs>
          <linearGradient id={gradId} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor={paintHex} stopOpacity="0.62" />
            <stop offset="100%" stopColor="#161620" stopOpacity="0.94" />
          </linearGradient>
        </defs>
        <path
          d="M26 96 L34 74 L82 62 L134 30 L242 30 L312 62 L334 72 L334 96 L306 98 A22 22 0 0 0 262 98 L128 98 A22 22 0 0 0 84 98 Z"
          fill={`url(#${gradId})`}
          stroke={stroke}
          strokeWidth="1.6"
          strokeLinejoin="round"
        />
        <path
          d="M140 36 L190 36 L190 58 L98 58 Z M198 36 L238 36 L290 58 L198 58 Z"
          fill="rgba(11,11,15,0.72)"
          stroke="rgba(255,255,255,0.28)"
          strokeWidth="1.1"
          strokeLinejoin="round"
        />
        <path d="M294 74 L326 70" stroke={paintHex} strokeWidth="2" strokeLinecap="round" />
        <circle cx="106" cy="98" r="18.5" fill="#0B0B0F" stroke={stroke} strokeWidth="2.2" />
        <circle cx="106" cy="98" r="9.5" fill="none" stroke="rgba(255,255,255,0.32)" strokeWidth="1.2" />
        <circle cx="284" cy="98" r="18.5" fill="#0B0B0F" stroke={stroke} strokeWidth="2.2" />
        <circle cx="284" cy="98" r="9.5" fill="none" stroke="rgba(255,255,255,0.32)" strokeWidth="1.2" />
      </svg>
    );
  }

  if (bodyType === 'Coupe') {
    return (
      <svg viewBox="0 0 360 140" className="w-full h-auto max-w-[84%]" fill="none" aria-hidden="true">
        <defs>
          <linearGradient id={gradId} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor={paintHex} stopOpacity="0.65" />
            <stop offset="100%" stopColor="#161620" stopOpacity="0.94" />
          </linearGradient>
        </defs>
        <path
          d="M22 96 L30 74 L84 64 L138 36 L226 36 L286 64 L334 72 L338 96 L308 98 A21 21 0 0 0 266 98 L126 98 A21 21 0 0 0 84 98 Z"
          fill={`url(#${gradId})`}
          stroke={stroke}
          strokeWidth="1.6"
          strokeLinejoin="round"
        />
        <path
          d="M142 42 L218 42 L262 62 L106 62 Z"
          fill="rgba(11,11,15,0.72)"
          stroke="rgba(255,255,255,0.28)"
          strokeWidth="1.1"
          strokeLinejoin="round"
        />
        <circle cx="105" cy="98" r="18" fill="#0B0B0F" stroke={stroke} strokeWidth="2.2" />
        <circle cx="105" cy="98" r="9.5" fill="none" stroke="rgba(255,255,255,0.32)" strokeWidth="1.2" />
        <circle cx="287" cy="98" r="18" fill="#0B0B0F" stroke={stroke} strokeWidth="2.2" />
        <circle cx="287" cy="98" r="9.5" fill="none" stroke="rgba(255,255,255,0.32)" strokeWidth="1.2" />
      </svg>
    );
  }

  if (bodyType === 'Pickup') {
    return (
      <svg viewBox="0 0 360 140" className="w-full h-auto max-w-[85%]" fill="none" aria-hidden="true">
        <defs>
          <linearGradient id={gradId} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor={paintHex} stopOpacity="0.64" />
            <stop offset="100%" stopColor="#161620" stopOpacity="0.94" />
          </linearGradient>
        </defs>
        <path
          d="M18 96 L24 62 L78 58 L112 28 L216 28 L224 58 L334 58 L342 96 L312 98 A24 24 0 0 0 264 98 L122 98 A24 24 0 0 0 74 98 Z"
          fill={`url(#${gradId})`}
          stroke={stroke}
          strokeWidth="1.6"
          strokeLinejoin="round"
        />
        <path
          d="M118 34 L162 34 L162 56 L90 56 Z M170 34 L208 34 L214 56 L170 56 Z"
          fill="rgba(11,11,15,0.72)"
          stroke="rgba(255,255,255,0.28)"
          strokeWidth="1.1"
          strokeLinejoin="round"
        />
        <line x1="224" y1="58" x2="250" y2="42" stroke="rgba(255,255,255,0.32)" strokeWidth="1.4" strokeLinecap="round" />
        <line x1="28" y1="74" x2="334" y2="74" stroke="rgba(255,255,255,0.18)" strokeWidth="1" />
        <circle cx="98" cy="98" r="20" fill="#0B0B0F" stroke={stroke} strokeWidth="2.2" />
        <circle cx="98" cy="98" r="10" fill="none" stroke="rgba(255,255,255,0.32)" strokeWidth="1.2" />
        <circle cx="288" cy="98" r="20" fill="#0B0B0F" stroke={stroke} strokeWidth="2.2" />
        <circle cx="288" cy="98" r="10" fill="none" stroke="rgba(255,255,255,0.32)" strokeWidth="1.2" />
      </svg>
    );
  }

  return (
    <svg viewBox="0 0 360 140" className="w-full h-auto max-w-[82%]" fill="none" aria-hidden="true">
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor={paintHex} stopOpacity="0.62" />
          <stop offset="100%" stopColor="#161620" stopOpacity="0.94" />
        </linearGradient>
      </defs>
      <path
        d="M24 96 L32 72 L86 64 L132 36 L236 36 L284 62 L332 68 L336 96 L306 98 A21 21 0 0 0 264 98 L126 98 A21 21 0 0 0 84 98 Z"
        fill={`url(#${gradId})`}
        stroke={stroke}
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      <path
        d="M138 42 L188 42 L188 62 L100 62 Z M196 42 L232 42 L268 62 L196 62 Z"
        fill="rgba(11,11,15,0.72)"
        stroke="rgba(255,255,255,0.28)"
        strokeWidth="1.1"
        strokeLinejoin="round"
      />
      <line x1="40" y1="78" x2="326" y2="76" stroke="rgba(255,255,255,0.18)" strokeWidth="1" />
      <circle cx="105" cy="98" r="18" fill="#0B0B0F" stroke={stroke} strokeWidth="2.2" />
      <circle cx="105" cy="98" r="9.5" fill="none" stroke="rgba(255,255,255,0.32)" strokeWidth="1.2" />
      <circle cx="285" cy="98" r="18" fill="#0B0B0F" stroke={stroke} strokeWidth="2.2" />
      <circle cx="285" cy="98" r="9.5" fill="none" stroke="rgba(255,255,255,0.32)" strokeWidth="1.2" />
    </svg>
  );
}

export function VehicleSilhouette({ car, compact = false, className }: VehicleSilhouetteProps) {
  const paintHex = car.paintHex || '#71717A';

  return (
    <div
      role="img"
      aria-label={`${car.year} ${car.make} ${car.model} in ${car.color}`}
      className={cn(
        'relative flex flex-col items-center justify-center overflow-hidden bg-[#0E0E14] select-none',
        compact ? 'p-2' : 'p-6',
        className,
      )}
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          background: `radial-gradient(68% 58% at 50% 42%, ${paintHex}2F 0%, rgba(14,14,20,0.45) 55%, rgba(11,11,15,1) 100%)`,
        }}
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute top-0 inset-x-1/4 h-px bg-gradient-to-r from-transparent via-white/35 to-transparent"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute bottom-[24%] inset-x-6 h-px bg-gradient-to-r from-transparent via-white/15 to-transparent"
      />

      <div className="relative z-10 flex w-full flex-col items-center justify-center">
        <SilhouetteSvg bodyType={car.bodyType} paintHex={paintHex} />

        {!compact && (
          <div className="mt-3 text-center max-w-[92%]">
            <p className="text-[11px] font-medium tracking-wide text-zinc-400 tabular-nums">
              {car.id} · {car.year} · {car.make}
            </p>
            <p className="mt-0.5 font-display text-sm sm:text-base font-semibold text-white truncate">
              {car.model}
            </p>
            <p className="mt-1 inline-flex items-center gap-1.5 text-[11px] text-zinc-400">
              <span
                className="h-2.5 w-2.5 rounded-full border border-white/30 shrink-0"
                style={{ backgroundColor: paintHex }}
                aria-hidden="true"
              />
              <span>{car.color}</span>
              <span aria-hidden="true">·</span>
              <span>Photo pending</span>
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
