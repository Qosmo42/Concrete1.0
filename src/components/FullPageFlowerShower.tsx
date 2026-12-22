import React from 'react';

type BlossomKind = 'lotus' | 'marigold' | 'jasmine' | 'rose' | 'spark';

interface PetalConfig {
  left: string;
  delay: string;
  duration: string;
  size: string;
  variant: 'a' | 'b' | 'c';
  kind: BlossomKind;
  opacity: string;
  blur?: boolean;
  desktopOnly?: boolean;
}

/**
 * Carefully staggered negative delays ensure blossoms are already gracefully
 * mid-flight on the very first frame — no waiting for petals to enter from top.
 */
const FULL_PAGE_PETALS: PetalConfig[] = [
  { left: '3%', delay: '-2s', duration: '15s', size: 'h-5 w-5', variant: 'a', kind: 'lotus', opacity: 'opacity-85' },
  { left: '9%', delay: '-11s', duration: '18s', size: 'h-4 w-4', variant: 'b', kind: 'jasmine', opacity: 'opacity-80', desktopOnly: true },
  { left: '15%', delay: '-6s', duration: '16.5s', size: 'h-4 w-4', variant: 'c', kind: 'marigold', opacity: 'opacity-75' },
  { left: '22%', delay: '-14s', duration: '19s', size: 'h-2 w-2', variant: 'a', kind: 'spark', opacity: 'opacity-70', desktopOnly: true },
  { left: '29%', delay: '-3.5s', duration: '17s', size: 'h-5 w-5', variant: 'b', kind: 'rose', opacity: 'opacity-80' },
  { left: '36%', delay: '-9.5s', duration: '15.5s', size: 'h-4 w-4', variant: 'c', kind: 'lotus', opacity: 'opacity-65', blur: true, desktopOnly: true },
  { left: '44%', delay: '-1.2s', duration: '18.5s', size: 'h-4.5 w-4.5', variant: 'a', kind: 'jasmine', opacity: 'opacity-85' },
  { left: '52%', delay: '-12.5s', duration: '16s', size: 'h-2 w-2', variant: 'b', kind: 'spark', opacity: 'opacity-75' },
  { left: '59%', delay: '-5s', duration: '17.5s', size: 'h-4.5 w-4.5', variant: 'c', kind: 'marigold', opacity: 'opacity-78', desktopOnly: true },
  { left: '66%', delay: '-8.2s', duration: '15s', size: 'h-5 w-5', variant: 'a', kind: 'lotus', opacity: 'opacity-82' },
  { left: '73%', delay: '-13.8s', duration: '19.5s', size: 'h-4 w-4', variant: 'b', kind: 'rose', opacity: 'opacity-68', blur: true, desktopOnly: true },
  { left: '80%', delay: '-4.2s', duration: '16.5s', size: 'h-5 w-5', variant: 'c', kind: 'jasmine', opacity: 'opacity-85' },
  { left: '86%', delay: '-10.4s', duration: '18s', size: 'h-2 w-2', variant: 'a', kind: 'spark', opacity: 'opacity-75', desktopOnly: true },
  { left: '91%', delay: '-2.8s', duration: '15.8s', size: 'h-4.5 w-4.5', variant: 'b', kind: 'marigold', opacity: 'opacity-80' },
  { left: '96%', delay: '-7.5s', duration: '17.2s', size: 'h-4 w-4', variant: 'c', kind: 'lotus', opacity: 'opacity-75' },
];

const PetalGraphic: React.FC<{ kind: BlossomKind; className: string; idSuffix: number }> = ({
  kind,
  className,
  idSuffix,
}) => {
  if (kind === 'lotus') {
    const gid = `fp-lotus-${idSuffix}`;
    return (
      <svg viewBox="0 0 28 32" className={`${className} drop-shadow-[0_2px_4px_rgba(7,27,58,0.18)]`} fill="none" aria-hidden="true">
        <defs>
          <linearGradient id={gid} x1="14" y1="2" x2="14" y2="30" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#FFE1E8" />
            <stop offset="52%" stopColor="#F295AC" />
            <stop offset="100%" stopColor="#C95876" stopOpacity="0.88" />
          </linearGradient>
        </defs>
        <path
          d="M14 2 C7 10 5 21 14 30 C23 21 21 10 14 2 Z"
          fill={`url(#${gid})`}
        />
        <path
          d="M14 6 C13 14 13 21 14 27"
          stroke="#FFF5F7"
          strokeOpacity="0.55"
          strokeWidth="0.7"
          strokeLinecap="round"
        />
      </svg>
    );
  }

  if (kind === 'rose') {
    const gid = `fp-rose-${idSuffix}`;
    return (
      <svg viewBox="0 0 28 28" className={`${className} drop-shadow-[0_2px_4px_rgba(7,27,58,0.2)]`} fill="none" aria-hidden="true">
        <defs>
          <radialGradient id={gid} cx="50%" cy="35%" r="65%">
            <stop offset="0%" stopColor="#FFD6E0" />
            <stop offset="60%" stopColor="#E15B78" />
            <stop offset="100%" stopColor="#A61D3E" stopOpacity="0.88" />
          </radialGradient>
        </defs>
        <path
          d="M14 4 C19 4 24 9 23 16 C22 22 17 25 14 25 C11 25 6 22 5 16 C4 9 9 4 14 4 Z"
          fill={`url(#${gid})`}
        />
      </svg>
    );
  }

  if (kind === 'marigold') {
    const gid = `fp-mari-${idSuffix}`;
    return (
      <svg viewBox="0 0 28 30" className={`${className} drop-shadow-[0_2px_4px_rgba(7,27,58,0.18)]`} fill="none" aria-hidden="true">
        <defs>
          <linearGradient id={gid} x1="14" y1="2" x2="14" y2="28" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#FFF0B8" />
            <stop offset="55%" stopColor="#EAB84F" />
            <stop offset="100%" stopColor="#C1841E" stopOpacity="0.88" />
          </linearGradient>
        </defs>
        <path
          d="M14 3 C7 8 4 18 11 26 C12.5 27.5 15.5 27.5 17 26 C24 18 21 8 14 3 Z"
          fill={`url(#${gid})`}
        />
      </svg>
    );
  }

  if (kind === 'jasmine') {
    return (
      <svg viewBox="0 0 32 32" className={`${className} drop-shadow-[0_2px_5px_rgba(7,27,58,0.22)]`} fill="none" aria-hidden="true">
        <g fill="#FFFDF7" fillOpacity="0.96" stroke="#DFC07A" strokeWidth="0.65">
          <ellipse cx="16" cy="7.5" rx="3.4" ry="5.6" />
          <ellipse cx="16" cy="24.5" rx="3.4" ry="5.6" />
          <ellipse cx="7.5" cy="16" rx="5.6" ry="3.4" />
          <ellipse cx="24.5" cy="16" rx="5.6" ry="3.4" />
          <ellipse cx="10.2" cy="10.2" rx="3" ry="4.7" transform="rotate(-45 10.2 10.2)" />
          <ellipse cx="21.8" cy="21.8" rx="3" ry="4.7" transform="rotate(-45 21.8 21.8)" />
        </g>
        <circle cx="16" cy="16" r="2.8" fill="#E5B24A" />
      </svg>
    );
  }

  return (
    <span
      className={`block rounded-full bg-[#F2D794]/90 shadow-[0_0_12px_rgba(232,201,132,0.95)] ${className}`}
    />
  );
};

export const FullPageFlowerShower: React.FC = () => {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-30 overflow-hidden"
    >
      {FULL_PAGE_PETALS.map((petal, idx) => {
        const animClass =
          petal.variant === 'a'
            ? 'animate-flower-fall-a'
            : petal.variant === 'b'
            ? 'animate-flower-fall-b'
            : 'animate-flower-fall-c';

        return (
          <div
            key={idx}
            style={{
              left: petal.left,
              animationDelay: petal.delay,
              animationDuration: petal.duration,
            }}
            className={`absolute -top-10 ${animClass} ${petal.opacity} ${
              petal.blur ? 'blur-[0.7px]' : ''
            } ${petal.desktopOnly ? 'hidden sm:block' : ''}`}
          >
            <PetalGraphic kind={petal.kind} className={petal.size} idSuffix={idx} />
          </div>
        );
      })}
    </div>
  );
};
