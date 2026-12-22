/**
 * Single source of truth for the APEX DROP 3D car-racing emblem geometry.
 * Strict integer 64x64 viewBox grid designed to remain unmistakably a speeding
 * race car even at 16x16 favicon resolution.
 */
import { TOKENS } from '../theme/tokens';

export type BrandMarkVariant = 'badge' | 'inline' | 'monochrome';

export interface LogoSvgOptions {
  /** 'badge' includes the Vermilion enamel container; 'inline' is transparent; 'monochrome' uses single fill. */
  variant?: BrandMarkVariant;
  /** Rounded badge corners (browser favicons / UI) vs full-bleed square (apple-touch / PWA). */
  rounded?: boolean;
  /** Explicit width/height attributes in pixels. Defaults to 64. */
  size?: number;
  /** Fill color when variant === 'monochrome'. Defaults to Deep Graphite Ink. */
  monoColor?: string;
  /** Chassis body color when variant === 'inline'. Defaults to Deep Graphite Ink. */
  inlineBodyColor?: string;
  /** Cutout/cockpit color when variant === 'inline'. Defaults to Warm Ivory. */
  inlineAccentColor?: string;
}

/**
 * Shared raw SVG inner geometry for the chunky top-down GT / Formula race car.
 * Centered near (0,0), tilted 34° up-right inside the 64x64 grid.
 * Minimum feature thickness is >= 4px on the 64x64 grid so nothing muddies at 16x16.
 */
export function buildRaceCarInnerSvg(colors: {
  body: string;
  wheels: string;
  cockpit: string;
  stripe: string;
  trail?: string;
}): string {
  const trailMarkup = colors.trail
    ? `
      <rect x="-16" y="21" width="5" height="6" rx="2" fill="${colors.trail}"/>
      <rect x="11" y="21" width="5" height="6" rx="2" fill="${colors.trail}"/>`
    : '';

  return `<g transform="translate(32 32) rotate(34) scale(0.92)">
      <!-- Twin buttercup speed trails behind rear tires -->${trailMarkup}
      <!-- Subtle mechanical axle links so wheels feel bolted to chassis -->
      <rect x="-12" y="-12" width="24" height="5" rx="2" fill="${colors.wheels}"/>
      <rect x="-13" y="9" width="26" height="6" rx="2" fill="${colors.wheels}"/>
      <!-- Four distinct, chunky protruding wheels (wider rear pair) -->
      <rect x="-18" y="-16" width="7" height="13" rx="2.5" fill="${colors.wheels}"/>
      <rect x="11" y="-16" width="7" height="13" rx="2.5" fill="${colors.wheels}"/>
      <rect x="-19" y="5" width="8" height="14" rx="2.5" fill="${colors.wheels}"/>
      <rect x="11" y="5" width="8" height="14" rx="2.5" fill="${colors.wheels}"/>
      <!-- Wide flared rear spoiler / wing -->
      <rect x="-15" y="14" width="30" height="7" rx="3" fill="${colors.body}"/>
      <!-- Bold aerodynamic GT / Formula chassis: rounded nosecone, narrow waist, sculpted sidepods -->
      <path d="M0 -24 C4.5 -24 7 -20 7 -15 L7 -7 L11 -4 C12.5 -3 13 -1 13 1 L13 10 C13 12.5 11 14.5 8 15.5 L7 18 H-7 L-8 15.5 C-11 14.5 -13 12.5 -13 10 L-13 1 C-13 -1 -12.5 -3 -11 -4 L-7 -7 L-7 -15 C-7 -20 -4.5 -24 0 -24 Z" fill="${colors.body}"/>
      <!-- High-contrast Buttercup center nose racing stripe -->
      <rect x="-2.5" y="-21" width="5" height="11" rx="2" fill="${colors.stripe}"/>
      <!-- Deep Graphite cockpit canopy / windshield visor -->
      <path d="M-5.5 -6 C-5.5 -9.5 5.5 -9.5 5.5 -6 L6.5 3 C6.5 6.5 4 8.5 0 8.5 C-4 8.5 -6.5 6.5 -6.5 3 Z" fill="${colors.cockpit}"/>
    </g>`;
}

/**
 * Generates the complete standalone SVG markup for APEX DROP 3D's car-racing mark.
 */
export function buildLogoSvg(options: LogoSvgOptions = {}): string {
  const {
    variant = 'badge',
    rounded = true,
    size = 64,
    monoColor = TOKENS.ink,
    inlineBodyColor = TOKENS.ink,
    inlineAccentColor = TOKENS.ivory,
  } = options;

  if (variant === 'monochrome') {
    const inner = buildRaceCarInnerSvg({
      body: monoColor,
      wheels: monoColor,
      cockpit: 'transparent',
      stripe: monoColor,
    });
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="${size}" height="${size}" role="img" aria-label="APEX DROP 3D">
  <g>${inner}</g>
</svg>`;
  }

  if (variant === 'inline') {
    const inner = buildRaceCarInnerSvg({
      body: inlineBodyColor,
      wheels: TOKENS.vermilion,
      cockpit: inlineAccentColor,
      stripe: TOKENS.gold,
      trail: TOKENS.gold,
    });
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="${size}" height="${size}" role="img" aria-label="APEX DROP 3D">
  ${inner}
</svg>`;
  }

  // Primary 'badge' variant: Vermilion Lacquer enamel container with subtle top-edge ivory rim
  const inner = buildRaceCarInnerSvg({
    body: TOKENS.ivory,
    wheels: TOKENS.ink,
    cockpit: TOKENS.ink,
    stripe: TOKENS.gold,
    trail: TOKENS.gold,
  });

  if (rounded) {
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="${size}" height="${size}" role="img" aria-label="APEX DROP 3D">
  <rect x="2" y="2" width="60" height="60" rx="14" ry="14" fill="${TOKENS.vermilion}"/>
  <path d="M16 3 H48 C55 3 61 9 61 16 V19 C46 13 18 13 3 19 V16 C3 9 9 3 16 3 Z" fill="${TOKENS.ivory}" fill-opacity="0.14"/>
  <rect x="2.75" y="2.75" width="58.5" height="58.5" rx="13.25" ry="13.25" fill="none" stroke="${TOKENS.ivory}" stroke-opacity="0.22" stroke-width="1.5"/>
  ${inner}
</svg>`;
  }

  // Full-bleed square enamel background for apple-touch-icon.png (180x180) and PWA icons
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="${size}" height="${size}" role="img" aria-label="APEX DROP 3D">
  <defs>
    <linearGradient id="ad-sq-lacquer" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#F14E42"/>
      <stop offset="55%" stop-color="${TOKENS.vermilion}"/>
      <stop offset="100%" stop-color="#C92B21"/>
    </linearGradient>
  </defs>
  <rect x="0" y="0" width="64" height="64" fill="url(#ad-sq-lacquer)"/>
  ${inner}
</svg>`;
}

export const LOGO_BADGE_SVG = buildLogoSvg({ variant: 'badge', rounded: true, size: 64 });
export const LOGO_FULL_BLEED_SVG = buildLogoSvg({ variant: 'badge', rounded: false, size: 512 });
export const LOGO_INLINE_SVG = buildLogoSvg({ variant: 'inline', size: 64 });
