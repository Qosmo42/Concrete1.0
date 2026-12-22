/**
 * Shared procedural vector brand assets for APEX DROP 3D.
 * Zero external image URLs — consumes src/brand/logo.ts as the single source of
 * truth for favicons, Apple Touch / PWA icons, and the 1200x630 Open Graph card.
 */
import { TOKENS } from '../theme/tokens';
import { buildLogoSvg, buildRaceCarInnerSvg, LOGO_BADGE_SVG, LOGO_FULL_BLEED_SVG } from './logo';

export interface FaviconOptions {
  /** Use rounded enamel badge (browser favicon) vs full-bleed square (apple-touch / PWA). */
  rounded?: boolean;
  /** Output width/height attribute in pixels. Defaults to 64. */
  size?: number;
}

export function buildFaviconSvg(options: FaviconOptions = {}): string {
  const { rounded = true, size = 64 } = options;
  return buildLogoSvg({ variant: 'badge', rounded, size });
}

export function buildOgImageSvg(): string {
  // Exact 1200x630 canvas with safe 60px margin (1080x510 central composition).
  // Deliberately free of eyebrow pills, status dots, or eye icons.
  const embeddedCarBadge = buildRaceCarInnerSvg({
    body: TOKENS.ivory,
    wheels: TOKENS.ink,
    cockpit: TOKENS.ink,
    stripe: TOKENS.gold,
    trail: TOKENS.gold,
  });

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 630" width="1200" height="630" role="img" aria-label="APEX DROP 3D — Stylized Arcade Drift Racer">
  <defs>
    <!-- Studio sunlit Riviera sky gradient -->
    <linearGradient id="og-sky" x1="0" y1="0" x2="0.4" y2="1">
      <stop offset="0%" stop-color="#69B9E8"/>
      <stop offset="56%" stop-color="#A8D6F1"/>
      <stop offset="100%" stop-color="${TOKENS.mist}"/>
    </linearGradient>

    <!-- Sunburst hillside meadow -->
    <linearGradient id="og-meadow" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#7BB97D"/>
      <stop offset="100%" stop-color="#5B9964"/>
    </linearGradient>

    <!-- Slate tarmac road surface -->
    <linearGradient id="og-tarmac" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#3D4452"/>
      <stop offset="100%" stop-color="#272C36"/>
    </linearGradient>

    <!-- Glossy clearcoat Vermilion Lacquer body -->
    <linearGradient id="og-car-body" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#F65448"/>
      <stop offset="45%" stop-color="${TOKENS.vermilion}"/>
      <stop offset="100%" stop-color="#B9241B"/>
    </linearGradient>

    <!-- Windshield sky reflection -->
    <linearGradient id="og-glass" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#263144"/>
      <stop offset="48%" stop-color="#19202D"/>
      <stop offset="52%" stop-color="#7BC8F0" stop-opacity="0.78"/>
      <stop offset="72%" stop-color="#19202D"/>
      <stop offset="100%" stop-color="#101520"/>
    </linearGradient>

    <!-- Boost exhaust flame -->
    <linearGradient id="og-flame" x1="1" y1="0.5" x2="0" y2="0.5">
      <stop offset="0%" stop-color="#FFFBEB"/>
      <stop offset="42%" stop-color="${TOKENS.gold}"/>
      <stop offset="100%" stop-color="${TOKENS.tangerine}" stop-opacity="0"/>
    </linearGradient>

    <!-- Morning sun soft halo -->
    <radialGradient id="og-sun-halo" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="#FFF8DC" stop-opacity="0.95"/>
      <stop offset="42%" stop-color="#FDE696" stop-opacity="0.52"/>
      <stop offset="100%" stop-color="#FDE696" stop-opacity="0"/>
    </radialGradient>

    <!-- Clip inside poster rounded inset card -->
    <clipPath id="og-poster-clip">
      <rect x="24" y="24" width="1152" height="582" rx="34"/>
    </clipPath>

    <!-- Shadow filter for subtle studio elevation -->
    <filter id="og-soft-shadow" x="-15%" y="-15%" width="140%" height="140%">
      <feDropShadow dx="0" dy="14" stdDeviation="16" flood-color="${TOKENS.ink}" flood-opacity="0.16"/>
    </filter>
  </defs>

  <!-- Outer warm ivory die-cast box frame -->
  <rect width="1200" height="630" fill="${TOKENS.ivory}"/>
  <rect x="24" y="24" width="1152" height="582" rx="34" fill="url(#og-sky)" stroke="${TOKENS.ink}" stroke-opacity="0.10" stroke-width="2"/>

  <g clip-path="url(#og-poster-clip)">
    <!-- Morning sun halo & crisp geometric disc -->
    <circle cx="972" cy="148" r="142" fill="url(#og-sun-halo)"/>
    <circle cx="972" cy="148" r="46" fill="#FFF9E3"/>

    <!-- Minimal studio low-poly cloud silhouettes -->
    <g fill="${TOKENS.ivory}" fill-opacity="0.88">
      <path d="M645 124 C661 98 697 92 723 108 C739 84 777 86 793 110 C817 112 831 128 827 144 H637 C633 136 637 128 645 124 Z"/>
      <path d="M1040 212 C1054 192 1082 190 1098 204 C1116 186 1148 192 1158 216 H1032 Z" fill-opacity="0.78"/>
    </g>

    <!-- Distant limestone coastal hills -->
    <path d="M400 350 L570 246 L705 296 L850 202 L995 288 L1200 220 V630 H400 Z" fill="#E6DEC9" fill-opacity="0.92"/>
    <path d="M420 390 C570 285 740 278 910 326 C1038 360 1124 310 1200 290 V630 H420 Z" fill="url(#og-meadow)"/>

    <!-- Tiny stylized cypress/pine triangles on ridge -->
    <g fill="#2F6E4E">
      <polygon points="834,296 844,258 854,296"/>
      <polygon points="854,300 862,270 870,300"/>
      <polygon points="1044,318 1055,276 1066,318"/>
      <polygon points="1068,320 1076,288 1084,320"/>
    </g>

    <!-- Generous warm ivory editorial column on left for clean typography -->
    <path d="M0 0 H656 C606 165 574 345 530 630 H0 Z" fill="${TOKENS.ivory}"/>
    <path d="M656 0 C606 165 574 345 530 630" fill="none" stroke="${TOKENS.ink}" stroke-opacity="0.08" stroke-width="3"/>

    <!-- Outer warm gravel halo -->
    <path d="M510 662 C586 512 674 456 844 428 C980 404 1072 332 1178 218"
          fill="none" stroke="#EDE0C9" stroke-width="238" stroke-linecap="round"/>
    <!-- Main asphalt band -->
    <path d="M520 658 C596 510 682 458 848 430 C982 406 1074 334 1182 220"
          fill="none" stroke="url(#og-tarmac)" stroke-width="176" stroke-linecap="round"/>
    <!-- Warm ivory shoulder lines -->
    <path d="M520 658 C596 510 682 458 848 430 C982 406 1074 334 1182 220"
          fill="none" stroke="${TOKENS.ivory}" stroke-opacity="0.82" stroke-width="152" stroke-linecap="round"/>
    <path d="M520 658 C596 510 682 458 848 430 C982 406 1074 334 1182 220"
          fill="none" stroke="url(#og-tarmac)" stroke-width="142" stroke-linecap="round"/>
    <!-- Dashed racing centerline -->
    <path d="M520 658 C596 510 682 458 848 430 C982 406 1074 334 1182 220"
          fill="none" stroke="${TOKENS.ivory}" stroke-opacity="0.32" stroke-width="5" stroke-dasharray="26 24" stroke-linecap="round"/>

    <!-- Alternating Vermilion / Ivory apex curb along inside bend -->
    <path d="M648 606 C714 522 782 496 882 478 C982 460 1068 410 1138 336"
          fill="none" stroke="${TOKENS.ivory}" stroke-width="18" stroke-linecap="butt"/>
    <path d="M648 606 C714 522 782 496 882 478 C982 460 1068 410 1138 336"
          fill="none" stroke="${TOKENS.vermilion}" stroke-width="18" stroke-dasharray="28 28" stroke-linecap="butt"/>

    <!-- Twin dark rubber skid ribbons curving out from behind the drifting car -->
    <path d="M642 555 C705 496 762 464 832 438" fill="none" stroke="#151821" stroke-opacity="0.45" stroke-width="12" stroke-linecap="round"/>
    <path d="M674 574 C736 516 792 486 862 458" fill="none" stroke="#151821" stroke-opacity="0.45" stroke-width="12" stroke-linecap="round"/>

    <!-- Stylized cel-shaded tire smoke puffs -->
    <g>
      <circle cx="736" cy="494" r="32" fill="#DDE8F2"/>
      <circle cx="730" cy="486" r="28" fill="${TOKENS.ivory}"/>
      <circle cx="774" cy="482" r="25" fill="#DDE8F2"/>
      <circle cx="768" cy="474" r="22" fill="${TOKENS.ivory}"/>
      <circle cx="698" cy="512" r="22" fill="${TOKENS.ivory}" fill-opacity="0.92"/>
      <circle cx="806" cy="466" r="20" fill="${TOKENS.ivory}" fill-opacity="0.94"/>
    </g>

    <!-- Buttercup gold drift spark streaks -->
    <g stroke-linecap="round">
      <line x1="764" y1="454" x2="724" y2="466" stroke="${TOKENS.gold}" stroke-width="4.5"/>
      <line x1="772" y1="440" x2="738" y2="446" stroke="${TOKENS.tangerine}" stroke-width="3.5"/>
      <line x1="752" y1="470" x2="716" y2="492" stroke="#FFF9DB" stroke-width="3"/>
    </g>

    <!-- Hero Glossy Vermilion Die-Cast Rally Car (angled mid-drift at apex) -->
    <g transform="translate(904 394) rotate(-32) scale(1.26)" filter="url(#og-soft-shadow)">
      <!-- Boost flame streaks -->
      <path d="M-92 -19 L-168 -13 L-92 -7 Z" fill="url(#og-flame)"/>
      <path d="M-92 7 L-176 13 L-92 19 Z" fill="url(#og-flame)"/>

      <!-- Angled directional studio contact shadow -->
      <rect x="-86" y="-42" width="176" height="94" rx="22" fill="${TOKENS.ink}" fill-opacity="0.30" transform="translate(8, 12)"/>

      <!-- Four matte-rubber tires (front slightly counter-steered into drift) -->
      <rect x="-66" y="-50" width="38" height="14" rx="4" fill="#1F242D"/>
      <rect x="-66" y="36" width="38" height="14" rx="4" fill="#1F242D"/>
      <g transform="translate(52 -42) rotate(14)">
        <rect x="-19" y="-7" width="38" height="14" rx="4" fill="#1F242D"/>
      </g>
      <g transform="translate(52 42) rotate(14)">
        <rect x="-19" y="-7" width="38" height="14" rx="4" fill="#1F242D"/>
      </g>

      <!-- Sculpted clearcoat chassis -->
      <rect x="-88" y="-44" width="176" height="88" rx="22" fill="url(#og-car-body)"/>
      <rect x="-88" y="-44" width="176" height="88" rx="22" fill="none" stroke="${TOKENS.ink}" stroke-opacity="0.22" stroke-width="2"/>

      <!-- Twin warm-ivory racing stripes -->
      <rect x="-86" y="-12" width="172" height="9" fill="${TOKENS.ivory}"/>
      <rect x="-86" y="3" width="172" height="9" fill="${TOKENS.ivory}"/>

      <!-- Side fenders subtle bevel -->
      <path d="M-40 -44 H42 L58 -36 H-54 Z" fill="#FFFFFF" fill-opacity="0.18"/>

      <!-- Hood racing number roundel (01) -->
      <circle cx="48" cy="0" r="17" fill="${TOKENS.ivory}" stroke="${TOKENS.ink}" stroke-opacity="0.18" stroke-width="1.5"/>
      <text x="48" y="6" text-anchor="middle" font-family="Space Grotesk, sans-serif" font-weight="800" font-size="16" fill="${TOKENS.ink}" transform="rotate(90 48 0)">01</text>

      <!-- Panoramic greenhouse & tinted windshield reflection -->
      <rect x="-50" y="-33" width="76" height="66" rx="14" fill="url(#og-glass)"/>
      <!-- Roof cap -->
      <rect x="-36" y="-27" width="46" height="54" rx="9" fill="url(#og-car-body)"/>
      <rect x="-36" y="-6" width="46" height="5" fill="${TOKENS.ivory}"/>
      <rect x="-36" y="1" width="46" height="5" fill="${TOKENS.ivory}"/>
      <!-- Roof air scoop -->
      <rect x="-4" y="-7" width="14" height="14" rx="4" fill="${TOKENS.ink}"/>

      <!-- Rear dark fascia + full-width LED tail bar -->
      <rect x="-88" y="-32" width="7" height="64" rx="2" fill="#171A21"/>
      <rect x="-87" y="-26" width="4" height="52" rx="2" fill="#FF3B30"/>

      <!-- Bolted low-poly GT rear wing -->
      <rect x="-92" y="-44" width="16" height="88" rx="4" fill="${TOKENS.ink}"/>
      <rect x="-90" y="-41" width="4" height="82" rx="1.5" fill="${TOKENS.gold}"/>

      <!-- Crisp front LED headlights -->
      <rect x="82" y="-32" width="6" height="16" rx="2" fill="#FFFBEB"/>
      <rect x="82" y="16" width="6" height="16" rx="2" fill="#FFFBEB"/>

      <!-- Diagonal glossy clearcoat reflection band -->
      <path d="M-20 -42 H32 L-16 42 H-54 Z" fill="#FFFFFF" fill-opacity="0.16"/>
    </g>

    <!-- LEFT EDITORIAL BRAND LOCKUP (Strict x=64px grid inside 1080x510 safe zone; no pills/dots/eyes) -->
    <g transform="translate(64 0)">
      <!-- A. Compact Brand Header Row (y: 72–124) -->
      <g transform="translate(0 72) scale(0.8125)">
        <rect x="2" y="2" width="60" height="60" rx="14.77" ry="14.77" fill="${TOKENS.vermilion}"/>
        <path d="M16.77 3 H47.23 C54.8 3 61 9.2 61 16.77 V19 C46 13 18 13 3 19 V16.77 C3 9.2 9.2 3 16.77 3 Z" fill="${TOKENS.ivory}" fill-opacity="0.14"/>
        <rect x="2.75" y="2.75" width="58.5" height="58.5" rx="14" ry="14" fill="none" stroke="${TOKENS.ivory}" stroke-opacity="0.22" stroke-width="1.5"/>
        ${embeddedCarBadge}
      </g>
      <line x1="68" y1="83" x2="68" y2="113" stroke="${TOKENS.ink}" stroke-opacity="0.22" stroke-width="1"/>
      <text x="84" y="103" font-family="Space Grotesk, Plus Jakarta Sans, sans-serif" font-weight="700" font-size="14" letter-spacing="2.52" fill="${TOKENS.ink}" fill-opacity="0.72">ARCADE DRIFT RACER</text>

      <!-- B. Dominant Stacked Hero Wordmark (y: 168–358) -->
      <text x="-3" y="248" font-family="Space Grotesk, Plus Jakarta Sans, sans-serif" font-weight="800" font-size="96" letter-spacing="-4.3" fill="${TOKENS.ink}">APEX</text>
      <text x="-3" y="336" font-family="Space Grotesk, Plus Jakarta Sans, sans-serif" font-weight="800" font-size="96" letter-spacing="-4.3" fill="${TOKENS.ink}">DROP</text>

      <!-- Sculpted Rectangular 3D Enamel Stamp Block (rx=6, aligned with DROP cap-height) -->
      <g transform="translate(274 268)">
        <rect x="0" y="0" width="102" height="68" rx="6" ry="6" fill="${TOKENS.vermilion}"/>
        <line x1="6" y1="1.5" x2="96" y2="1.5" stroke="#FFFFFF" stroke-opacity="0.28" stroke-width="1.5" stroke-linecap="round"/>
        <rect x="0.75" y="0.75" width="100.5" height="66.5" rx="5.5" ry="5.5" fill="none" stroke="#9F1E16" stroke-opacity="0.32" stroke-width="1.5"/>
        <text x="51" y="49" text-anchor="middle" font-family="Space Grotesk, Plus Jakarta Sans, sans-serif" font-weight="800" font-size="44" letter-spacing="-1" fill="${TOKENS.ivory}">3D</text>
      </g>

      <!-- Crisp Racing Livery Accent Rule beneath DROP 3D -->
      <rect x="0" y="356" width="72" height="5" fill="${TOKENS.vermilion}"/>
      <rect x="78" y="356" width="22" height="5" fill="${TOKENS.gold}"/>
      <line x1="106" y1="358.5" x2="394" y2="358.5" stroke="${TOKENS.ink}" stroke-opacity="0.16" stroke-width="1"/>

      <!-- C. Clean Two-Line Tagline (y: 388–454) -->
      <text x="0" y="406" font-family="Plus Jakarta Sans, sans-serif" font-weight="500" font-size="23" fill="${TOKENS.ink}" fill-opacity="0.82">Crisp 3D drift physics.</text>
      <text x="0" y="437" font-family="Plus Jakarta Sans, sans-serif" font-weight="500" font-size="23" fill="${TOKENS.ink}" fill-opacity="0.82">Instant play in your browser.</text>

      <!-- D. Structured 3-Column Telemetry Spec Bar (y: 484–554, >= 45px ivory gutter before gravel) -->
      <line x1="0" y1="484" x2="380" y2="484" stroke="${TOKENS.ink}" stroke-opacity="0.15" stroke-width="1"/>

      <g transform="translate(0 502)">
        <text x="0" y="26" font-family="JetBrains Mono, ui-monospace, monospace" font-weight="700" font-size="25" fill="${TOKENS.ink}">03</text>
        <text x="0" y="46" font-family="Plus Jakarta Sans, sans-serif" font-weight="700" font-size="10.5" letter-spacing="1.4" fill="${TOKENS.ink}" fill-opacity="0.58">CIRCUITS</text>
      </g>
      <line x1="96" y1="504" x2="96" y2="549" stroke="${TOKENS.ink}" stroke-opacity="0.14" stroke-width="1"/>

      <g transform="translate(114 502)">
        <text x="0" y="26" font-family="JetBrains Mono, ui-monospace, monospace" font-weight="700" font-size="25" fill="${TOKENS.ink}">60 FPS</text>
        <text x="0" y="46" font-family="Plus Jakarta Sans, sans-serif" font-weight="700" font-size="10.5" letter-spacing="1.4" fill="${TOKENS.ink}" fill-opacity="0.58">PURE WEBGL</text>
      </g>
      <line x1="240" y1="504" x2="240" y2="549" stroke="${TOKENS.ink}" stroke-opacity="0.14" stroke-width="1"/>

      <g transform="translate(258 502)">
        <text x="0" y="26" font-family="JetBrains Mono, ui-monospace, monospace" font-weight="700" font-size="25" fill="${TOKENS.vermilion}">GHOST</text>
        <text x="0" y="46" font-family="Plus Jakarta Sans, sans-serif" font-weight="700" font-size="10.5" letter-spacing="1.4" fill="${TOKENS.ink}" fill-opacity="0.58">TIME TRIAL</text>
      </g>
    </g>
  </g>
</svg>`;
}

export const FAVICON_SVG = LOGO_BADGE_SVG;
export const FAVICON_SQUARE_SVG = LOGO_FULL_BLEED_SVG;
export const OG_IMAGE_SVG = buildOgImageSvg();

/** Wait briefly for web fonts so exported PNGs render exact weights and kerning. */
export async function awaitFontsReady(timeoutMs = 400): Promise<void> {
  if (typeof document === 'undefined' || !document.fonts?.ready) return;
  try {
    await Promise.race([
      document.fonts.ready.then(() => undefined),
      new Promise<void>((resolve) => setTimeout(resolve, timeoutMs)),
    ]);
  } catch {
    // Proceed cleanly with system fallback fonts if FontFaceSet rejects
  }
}

/** Rasterize an SVG string into an HTMLCanvasElement at exact pixel dimensions. */
export async function rasterizeSvgToCanvas(
  svgString: string,
  width: number,
  height: number
): Promise<HTMLCanvasElement> {
  await awaitFontsReady(400);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable');

  const blob = new Blob([svgString], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  try {
    await new Promise<void>((resolve, reject) => {
      const img = new Image();
      img.onload = () => {
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.clearRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);
        resolve();
      };
      img.onerror = () => reject(new Error('Failed to load SVG into Image'));
      img.src = url;
    });
  } finally {
    URL.revokeObjectURL(url);
  }
  return canvas;
}

export function triggerDownload(href: string, filename: string): void {
  const a = document.createElement('a');
  a.href = href;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

export async function downloadSvgAsPng(
  svgString: string,
  width: number,
  height: number,
  filename: string
): Promise<void> {
  const canvas = await rasterizeSvgToCanvas(svgString, width, height);
  await new Promise<void>((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (!blob) {
        reject(new Error('PNG export failed'));
        return;
      }
      const url = URL.createObjectURL(blob);
      triggerDownload(url, filename);
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      resolve();
    }, 'image/png');
  });
}

export function downloadSvgFile(svgString: string, filename: string): void {
  const blob = new Blob([svgString], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  triggerDownload(url, filename);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
