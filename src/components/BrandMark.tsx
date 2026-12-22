import React from 'react';
import { TOKENS } from '../theme/tokens';
import type { BrandMarkVariant } from '../brand/logo';

interface BrandMarkProps {
  variant?: BrandMarkVariant;
  rounded?: boolean;
  size?: number;
  className?: string;
  monoColor?: string;
  inlineBodyColor?: string;
  inlineAccentColor?: string;
}

/**
 * Reusable APEX DROP 3D car-racing emblem driven by the exact same
 * 64x64 geometry definitions used by public/favicon.svg, PWA icons, and og-image.svg.
 */
export const BrandMark: React.FC<BrandMarkProps> = ({
  variant = 'badge',
  rounded = true,
  size = 40,
  className = '',
  monoColor = TOKENS.ink,
  inlineBodyColor = TOKENS.ink,
  inlineAccentColor = TOKENS.ivory,
}) => {
  const isMono = variant === 'monochrome';
  const isInline = variant === 'inline';

  const body = isMono ? monoColor : isInline ? inlineBodyColor : TOKENS.ivory;
  const wheels = isMono ? monoColor : isInline ? TOKENS.vermilion : TOKENS.ink;
  const cockpit = isMono ? 'none' : isInline ? inlineAccentColor : TOKENS.ink;
  const stripe = isMono ? monoColor : TOKENS.gold;
  const showTrails = !isMono;

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 64 64"
      width={size}
      height={size}
      className={className}
      role="img"
      aria-label="APEX DROP 3D"
    >
      {variant === 'badge' && rounded && (
        <>
          <rect x="2" y="2" width="60" height="60" rx="14" ry="14" fill={TOKENS.vermilion} />
          <path
            d="M16 3 H48 C55 3 61 9 61 16 V19 C46 13 18 13 3 19 V16 C3 9 9 3 16 3 Z"
            fill={TOKENS.ivory}
            fillOpacity={0.14}
          />
          <rect
            x="2.75"
            y="2.75"
            width="58.5"
            height="58.5"
            rx="13.25"
            ry="13.25"
            fill="none"
            stroke={TOKENS.ivory}
            strokeOpacity={0.22}
            strokeWidth={1.5}
          />
        </>
      )}
      {variant === 'badge' && !rounded && (
        <>
          <defs>
            <linearGradient id="ad-bm-sq-lacquer" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#F14E42" />
              <stop offset="55%" stopColor={TOKENS.vermilion} />
              <stop offset="100%" stopColor="#C92B21" />
            </linearGradient>
          </defs>
          <rect x="0" y="0" width="64" height="64" fill="url(#ad-bm-sq-lacquer)" />
        </>
      )}

      <g transform="translate(32 32) rotate(34) scale(0.92)">
        {showTrails && (
          <>
            <rect x="-16" y="21" width="5" height="6" rx="2" fill={TOKENS.gold} />
            <rect x="11" y="21" width="5" height="6" rx="2" fill={TOKENS.gold} />
          </>
        )}
        <rect x="-12" y="-12" width="24" height="5" rx="2" fill={wheels} />
        <rect x="-13" y="9" width="26" height="6" rx="2" fill={wheels} />
        <rect x="-18" y="-16" width="7" height="13" rx="2.5" fill={wheels} />
        <rect x="11" y="-16" width="7" height="13" rx="2.5" fill={wheels} />
        <rect x="-19" y="5" width="8" height="14" rx="2.5" fill={wheels} />
        <rect x="11" y="5" width="8" height="14" rx="2.5" fill={wheels} />
        <rect x="-15" y="14" width="30" height="7" rx="3" fill={body} />
        <path
          d="M0 -24 C4.5 -24 7 -20 7 -15 L7 -7 L11 -4 C12.5 -3 13 -1 13 1 L13 10 C13 12.5 11 14.5 8 15.5 L7 18 H-7 L-8 15.5 C-11 14.5 -13 12.5 -13 10 L-13 1 C-13 -1 -12.5 -3 -11 -4 L-7 -7 L-7 -15 C-7 -20 -4.5 -24 0 -24 Z"
          fill={body}
        />
        {!isMono && <rect x="-2.5" y="-21" width="5" height="11" rx="2" fill={stripe} />}
        {cockpit !== 'none' && (
          <path
            d="M-5.5 -6 C-5.5 -9.5 5.5 -9.5 5.5 -6 L6.5 3 C6.5 6.5 4 8.5 0 8.5 C-4 8.5 -6.5 6.5 -6.5 3 Z"
            fill={cockpit}
          />
        )}
      </g>
    </svg>
  );
};
